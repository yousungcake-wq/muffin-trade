/**
 * Bluesky 로그인
 *  - 기본: 공식 OAuth (비밀번호는 앱이 받지 않는다)
 *      웹  client_id = https://muffin.tarte.eat/oauth/web.json      → https://muffin.tarte.eat/ 로 돌아옴
 *      앱  client_id = https://muffin.tarte.eat/oauth/android.json  → eat.tarte.muffin:/oauth 로 돌아옴 (Custom Tab)
 *      로컬 개발(127.0.0.1)은 loopback 클라이언트
 *  - 보조: 앱 비밀번호 (bsky.social 계정)
 * 로그인되면 계정 설정의 성인 콘텐츠·라벨을 모두 '표시'로 맞춘다 (prefs.ts, 조용히).
 */
import { Agent, CredentialSession, XRPCError, type AtpSessionData } from '@atproto/api';
import { BrowserOAuthClient, type OAuthSession } from '@atproto/oauth-client-browser';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { createStore } from '../lib/store';
import { CB_EVENT, CB_KEY } from './boot';
import { openAllLabels, loadModeration } from './prefs';
import { logAct } from '../records/activity';

const SITE = 'https://muffin.tarte.eat';
const native = Capacitor.isNativePlatform();
const SCOPE = 'atproto transition:generic transition:chat.bsky';
const SUB_KEY = 'mx-bsky:sub';
const PW_KEY = 'mx-bsky:pw';
const ENTRYWAY = 'https://bsky.social';

export interface Me {
  did: string;
  handle: string;
  displayName?: string;
  avatar?: string;
}
export interface AuthState {
  phase: 'boot' | 'out' | 'in';
  me: Me | null;
  busy: boolean;
  error: string;
  /** 앱 비밀번호 로그인에서 이메일 인증 코드가 필요할 때 */
  needCode: boolean;
}

export const auth = createStore<AuthState>({ phase: 'boot', me: null, busy: false, error: '', needCode: false });

let agent: Agent | null = null;
let oauthSession: OAuthSession | null = null;
let pwSession: CredentialSession | null = null;

/** 로그인된 에이전트 (로그인 화면 뒤에서만 쓴다) */
export function bsky(): Agent {
  if (!agent) throw new Error('not signed in');
  return agent;
}
export function myDid() {
  return auth.get().me?.did ?? '';
}

const isLoopback = !native && /^(127\.0\.0\.1|\[::1\]|localhost)$/.test(location.hostname);

let clientP: Promise<BrowserOAuthClient> | null = null;
function client() {
  return (clientP ??= (async () => {
    const base = { handleResolver: ENTRYWAY, responseMode: 'query' as const };
    if (isLoopback) {
      // 개발용: http://127.0.0.1:포트/ 로 돌아오는 loopback 클라이언트
      const redirect = `http://127.0.0.1${location.port ? ':' + location.port : ''}/`;
      return new BrowserOAuthClient({
        ...base,
        clientMetadata: {
          client_id: `http://localhost?redirect_uri=${encodeURIComponent(redirect)}&scope=${encodeURIComponent(SCOPE)}`,
          redirect_uris: [redirect as `http://127.0.0.1/${string}`],
          scope: SCOPE,
          response_types: ['code'],
          grant_types: ['authorization_code', 'refresh_token'],
          token_endpoint_auth_method: 'none',
          application_type: 'native',
          dpop_bound_access_tokens: true,
        },
      });
    }
    const common = {
      client_name: 'MuffinX',
      client_uri: SITE,
      scope: SCOPE,
      response_types: ['code'] as ['code'],
      grant_types: ['authorization_code', 'refresh_token'] as ['authorization_code', 'refresh_token'],
      token_endpoint_auth_method: 'none' as const,
      dpop_bound_access_tokens: true,
    };
    return new BrowserOAuthClient({
      ...base,
      clientMetadata: native
        ? { ...common, client_id: `${SITE}/oauth/android.json`, application_type: 'native', redirect_uris: ['eat.tarte.muffin:/oauth'] }
        : { ...common, client_id: `${SITE}/oauth/web.json`, application_type: 'web', redirect_uris: [`${SITE}/`] },
    });
  })());
}

function message(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e);
  if (/access_denied|cancel/i.test(s)) return '로그인을 취소했어요.';
  if (/resolve|handle|identity|not found/i.test(s)) return '계정을 찾지 못했어요. 핸들을 확인해 주세요.';
  if (/Invalid identifier or password|AuthenticationRequired/i.test(s)) return '아이디 또는 앱 비밀번호가 맞지 않아요.';
  if (/rate|429/i.test(s)) return '잠시 후 다시 시도해 주세요.';
  if (/fetch|network|Failed/i.test(s)) return '네트워크 연결을 확인해 주세요.';
  return s.slice(0, 120);
}

const out = (error = '') => auth.set({ phase: 'out', me: null, busy: false, error, needCode: false });

/** 세션이 준비되면: 프로필 · 라벨 설정 · 검열 기준 */
async function ready(a: Agent, did: string) {
  agent = a;
  const me: Me = { did, handle: '' };
  try {
    const p = await a.getProfile({ actor: did });
    Object.assign(me, { handle: p.data.handle, displayName: p.data.displayName, avatar: p.data.avatar });
  } catch {
    /* 프로필은 나중에 다시 */
  }
  try {
    await openAllLabels(a);
  } catch (e) {
    console.warn('[bsky] labels', e);
  }
  await loadModeration(a, did).catch((e) => console.warn('[bsky] moderation', e));
  auth.set({ phase: 'in', me, busy: false, error: '', needCode: false });
  localStorage.setItem('mx-bsky:me', JSON.stringify({ did, handle: me.handle }));
  logAct('bsky-login', { did, handle: me.handle });
}

async function finishCallback() {
  const q = sessionStorage.getItem(CB_KEY);
  if (!q) return false;
  sessionStorage.removeItem(CB_KEY);
  if (native) Browser.close().catch(() => {});
  auth.set((s) => ({ ...s, busy: true, error: '' }));
  const c = await client();
  const { session } = await c.callback(new URLSearchParams(q));
  oauthSession = session;
  localStorage.setItem(SUB_KEY, session.sub);
  localStorage.removeItem(PW_KEY);
  await ready(new Agent(session), session.sub);
  return true;
}

let started = false;
/** 피드를 처음 열 때: 돌아온 로그인 처리 → 저장된 세션 복원 → 없으면 로그인 화면 */
export async function initAuth() {
  if (started) return;
  started = true;
  window.addEventListener(CB_EVENT, () => {
    if (auth.get().phase !== 'in') finishCallback().catch((e) => out(message(e)));
  });
  // 개발 서버 미리보기: ?bskydemo — 로그인 없이 공개 API 로 화면만 (팔로잉·좋아요 등은 동작 안 함)
  if (import.meta.env.DEV && location.search.includes('bskydemo')) {
    agent = new Agent({ service: 'https://public.api.bsky.app' });
    auth.set({ phase: 'in', me: { did: 'did:plc:z72i7hdynmk6r22z27h6tvur', handle: 'bsky.app', displayName: '미리보기' }, busy: false, error: '', needCode: false });
    return;
  }
  try {
    if (await finishCallback()) return;
    const sub = localStorage.getItem(SUB_KEY);
    if (sub) {
      const c = await client();
      const session = await c.restore(sub);
      oauthSession = session;
      return await ready(new Agent(session), session.sub);
    }
    const saved = localStorage.getItem(PW_KEY);
    if (saved) {
      const cs = passwordSession();
      await cs.resumeSession(JSON.parse(saved) as AtpSessionData);
      pwSession = cs;
      return await ready(new Agent(cs), cs.did!);
    }
    out();
  } catch (e) {
    console.warn('[bsky] init', e);
    localStorage.removeItem(SUB_KEY);
    out(navigator.onLine ? '' : message(e));
  }
}

function normalize(handle: string) {
  let h = handle.trim().replace(/^@/, '').toLowerCase();
  if (h && !h.includes('.') && !h.startsWith('did:')) h += '.bsky.social';
  return h;
}

async function go(url: URL) {
  if (native) await Browser.open({ url: url.href, presentationStyle: 'fullscreen' });
  else location.assign(url.href);
}

/** OAuth 로그인 (핸들이 비면 bsky.social 에서 계정 선택) */
export async function signIn(handle: string) {
  auth.set((s) => ({ ...s, busy: true, error: '' }));
  try {
    const c = await client();
    const h = normalize(handle);
    await go(await c.authorize(h || ENTRYWAY, { scope: SCOPE }));
    if (native) auth.set((s) => ({ ...s, busy: false }));
  } catch (e) {
    auth.set((s) => ({ ...s, busy: false, error: message(e) }));
  }
}

/** 새 계정 만들기: bsky.social 가입 화면으로 갔다가 로그인된 채로 돌아온다 */
export async function signUp() {
  auth.set((s) => ({ ...s, busy: true, error: '' }));
  try {
    const c = await client();
    await go(await c.authorize(ENTRYWAY, { scope: SCOPE, prompt: 'create' }));
    if (native) auth.set((s) => ({ ...s, busy: false }));
  } catch (e) {
    auth.set((s) => ({ ...s, busy: false, error: message(e) }));
  }
}

function passwordSession() {
  return new CredentialSession(new URL(ENTRYWAY), undefined, (evt, data) => {
    if (data && (evt === 'create' || evt === 'update')) localStorage.setItem(PW_KEY, JSON.stringify(data));
    if (evt === 'expired' || evt === 'create-failed') localStorage.removeItem(PW_KEY);
  });
}

/** 앱 비밀번호 로그인 (2단계 인증 계정은 이메일 코드를 한 번 더) */
export async function passwordLogin(identifier: string, password: string, code?: string) {
  auth.set((s) => ({ ...s, busy: true, error: '' }));
  try {
    const cs = passwordSession();
    await cs.login({ identifier: normalize(identifier), password: password.trim(), authFactorToken: code?.trim() || undefined });
    pwSession = cs;
    localStorage.removeItem(SUB_KEY);
    await ready(new Agent(cs), cs.did!);
  } catch (e) {
    if (e instanceof XRPCError && e.error === 'AuthFactorTokenRequired') {
      auth.set((s) => ({ ...s, busy: false, needCode: true, error: '이메일로 받은 인증 코드를 입력해 주세요.' }));
      return;
    }
    auth.set((s) => ({ ...s, busy: false, error: message(e) }));
  }
}

export async function signOut() {
  try {
    if (oauthSession) await oauthSession.signOut();
    if (pwSession) await pwSession.logout();
  } catch {
    /* 서버 쪽 정리는 실패해도 이 기기에서는 나간다 */
  }
  oauthSession = null;
  pwSession = null;
  agent = null;
  localStorage.removeItem(SUB_KEY);
  localStorage.removeItem(PW_KEY);
  localStorage.removeItem('mx-bsky:me');
  out();
}
