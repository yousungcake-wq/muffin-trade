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

async function enter(path: string, username: string, password: string, extra: Record<string, string> = {}) {
  const d = await post(path, { username, password, ...extra });
  replacePrefs(d.prefs ?? {});
  localStorage.setItem(TOKEN_KEY, d.token);
  localStorage.setItem(USER_KEY, d.username);
  // 설정은 각 화면이 처음 불러올 때 읽으므로 새로 시작
  location.reload();
}

export const signup = (u: string, p: string, invite: string) => enter('/api/signup', u, p, { invite });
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

// ── 초대키 ──
export interface InviteKey {
  code: string;
  type: 'special' | 'normal';
  by: string;
  at: number;
  note?: string;
  usedBy?: string;
  usedAt?: number;
  revoked?: boolean;
}
export interface InviteAcct {
  u: string;
  via: string | null;
  type: 'special' | 'normal' | 'legacy';
  at: number;
  quota: number;
  made: string[];
  blocked: boolean;
}
export interface InviteMine {
  admin: boolean;
  acct: InviteAcct;
  keys: InviteKey[];
  elig: { canCreate: boolean; left: number; reason: string | null; attend: number; needAttend: number; readyAt: number };
}
export const invitesMine = () => post('/api/invites', {}, getToken()) as Promise<InviteMine>;
export const inviteCreate = () => post('/api/invites/create', {}, getToken()) as Promise<{ key: InviteKey }>;
export type AdminAcct = InviteAcct & { banned: boolean };
export type AdminNode = InviteKey & { acct?: AdminAcct };
export interface AdminUser {
  acct: AdminAcct | null;
  ban: { at: number; root?: string } | null;
  via: InviteKey | null;
  admin: boolean;
  user: {
    username: string;
    createdAt: number;
    suspended: boolean;
    sessions: number;
    online: number;
    balance: number;
    posMargin: number;
    positions: number;
    orderMargin: number;
    orders: number;
    inPlay: number;
    attend: number;
    ledger: { id: string; time: number; kind: string; amount: number; note: string }[];
  } | null;
}
export const adminNode = (u: string, offset = 0) => post('/api/admin/node', { u, offset }, getToken()) as Promise<{ nodes: AdminNode[]; total: number; offset: number }>;
export const adminFind = (q: string, after?: string) => post('/api/admin/find', { q, after }, getToken()) as Promise<{ accts: AdminAcct[]; key: InviteKey | null; next: string | null }>;
export const adminUser = (u: string) => post('/api/admin/user', { u }, getToken()) as Promise<AdminUser>;
export const adminSuspend = (u: string, on: boolean, subtree: boolean) => post('/api/admin/suspend', { u, on, subtree }, getToken()) as Promise<{ users: string[]; revoked: number; capped: boolean }>;
export const adminAdjust = (u: string, delta: number, note: string) => post('/api/admin/adjust', { u, delta, note }, getToken()) as Promise<{ amount: number; balance: number }>;
export const adminCreate = (type: 'special' | 'normal', count: number, note: string) => post('/api/admin/create', { type, count, note }, getToken()) as Promise<{ keys: InviteKey[] }>;
export const adminAcct = (u: string, patch: { blocked?: boolean; quota?: number }) => post('/api/admin/acct', { u, ...patch }, getToken()) as Promise<{ acct: InviteAcct }>;
export const adminNote = (code: string, note: string) => post('/api/admin/note', { code, note }, getToken()) as Promise<{ key: InviteKey }>;
export const adminRevoke = (code: string) => post('/api/admin/revoke', { code }, getToken());
export const adminRelicSeed = (count: number) => post('/api/admin/relic-seed', { count }, getToken()) as Promise<{ minted: number }>;

export interface AdminLog {
  id: string;
  at: number;
  day: string;
  size: number;
  n: number;
}
export const adminLogs = (u: string) => post('/api/admin/logs', { u }, getToken()) as Promise<{ logs: AdminLog[] }>;
/** 봉인된 기록 파일 본문 (해독은 decoder.html 에서 개인키로) */
export async function adminLogFile(u: string, id: string): Promise<string> {
  let r: Response;
  try {
    r = await fetch(API_URL + '/api/admin/log', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + getToken() },
      body: JSON.stringify({ u, id }),
    });
  } catch {
    throw new Error('서버에 연결할 수 없어요. 네트워크를 확인해 주세요.');
  }
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error(d.error || `요청에 실패했어요 (${r.status})`);
  }
  return r.text();
}

/** 출석할 때 올리는 암호화 기록 (봉인된 base64 텍스트) */
export async function uploadLogText(text: string) {
  const r = await fetch(API_URL + '/api/logs', {
    method: 'POST',
    headers: { 'content-type': 'text/plain', authorization: 'Bearer ' + getToken() },
    body: text,
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error(d.error || `요청에 실패했어요 (${r.status})`);
  }
}
