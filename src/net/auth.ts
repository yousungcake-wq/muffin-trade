/** 계정: 가입 · 로그인 · 로그아웃 · 비밀번호 변경 · 탈퇴 (HTTP) */
import { PREF_EXCLUDE, PREF_PREFIX } from './protocol';

const TOKEN_KEY = 'muffin-trade:token';
const USER_KEY = 'muffin-trade:user';

/** 배포 시 VITE_API_URL(https://… 전체 주소)로 지정. 로컬 개발은 wrangler dev(8787) */
const envUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/$/, '');
export const API_URL: string =
  // 개발 서버에서만 로컬 API (안드로이드 앱의 웹뷰 주소도 https://localhost 라서 DEV 로 구분)
  import.meta.env.DEV && typeof location !== 'undefined' && /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname)
    ? `http://${location.hostname}:8787`
    : envUrl && /^https?:\/\/.+/.test(envUrl)
      ? envUrl
      : 'https://muffin-api.yousungcake.workers.dev';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const getUsername = () => localStorage.getItem(USER_KEY);

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
}

async function post(path: string, body: unknown, token?: string | null) {
  let r: Response;
  try {
    r = await fetch(API_URL + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new Error('서버에 연결할 수 없어요. 네트워크를 확인해 주세요.');
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || `요청에 실패했어요 (${r.status})`);
  return d;
}

/** 이 기기의 화면 설정을 지우고(다른 계정 것과 섞이지 않게) 서버에 저장된 설정으로 바꾼다 */
export function replacePrefs(prefs: Record<string, string>) {
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREF_PREFIX) && !PREF_EXCLUDE.has(k)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(prefs)) if (k.startsWith(PREF_PREFIX) && !PREF_EXCLUDE.has(k)) localStorage.setItem(k, v);
}

async function enter(path: string, username: string, password: string) {
  const d = await post(path, { username, password });
  replacePrefs(d.prefs ?? {});
  localStorage.setItem(TOKEN_KEY, d.token);
  localStorage.setItem(USER_KEY, d.username);
  // 설정은 각 화면이 처음 불러올 때 읽으므로 새로 시작
  location.reload();
}

export const signup = (u: string, p: string) => enter('/api/signup', u, p);
export const login = (u: string, p: string) => enter('/api/login', u, p);

export async function logout() {
  const t = getToken();
  try {
    if (t) await post('/api/logout', {}, t);
  } catch {
    /* 서버에서 실패해도 이 기기에서는 로그아웃 */
  }
  clearSession();
  replacePrefs({});
  location.reload();
}

export const changePassword = (old: string, next: string) => post('/api/password', { old, new: next }, getToken());

export async function deleteAccount(password: string) {
  await post('/api/delete', { password }, getToken());
  clearSession();
  localStorage.removeItem(USER_KEY);
  replacePrefs({});
  location.reload();
}

/** 서버에 남은 사용 기록(베팅·거래·입출금 내역) 삭제. 비밀번호 확인 */
export const wipeHistory = (password: string) => post('/api/wipe', { password }, getToken());
