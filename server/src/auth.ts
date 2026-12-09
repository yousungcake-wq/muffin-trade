/** 비밀번호 해시 (PBKDF2-SHA256) · 세션 토큰 */
const enc = new TextEncoder();

export const toHex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));

export function randomHex(bytes: number) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return toHex(a);
}

export async function sha256(text: string) {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

/** Workers 의 PBKDF2 반복 횟수 상한이 100,000 */
export const PBKDF2_ITER = 100_000;

export interface PasswordHash {
  salt: string;
  hash: string;
  iter: number;
}

async function derive(password: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<PasswordHash> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return { salt: toHex(salt), hash: toHex(await derive(password, salt, PBKDF2_ITER)), iter: PBKDF2_ITER };
}

export async function verifyPassword(password: string, h: PasswordHash): Promise<boolean> {
  const got = await derive(password, fromHex(h.salt), h.iter);
  const want = fromHex(h.hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

/**
 * 토큰 = "아이디.비밀값". 비밀값(48자) = 무작위 24자 + 서명 24자 (HMAC-SHA256(TOKEN_KEY, 아이디.무작위) 앞 12바이트).
 * Worker 가 서명만 보고 위조 토큰을 거른다 → 아무 아이디로나 Durable Object 를 깨우는 요청을 막는다.
 * 서버(UserDO)에는 비밀값의 해시만 저장.
 */
export function parseToken(token: string | null | undefined): { username: string; secret: string } | null {
  if (!token) return null;
  const m = /^([a-z0-9_]{3,16})\.([0-9a-f]{48})$/.exec(token);
  return m ? { username: m[1], secret: m[2] } : null;
}

const DEV_KEY = 'dev-only-token-key';
let warned = false;
const keyCache = new Map<string, Promise<CryptoKey>>();
function hmacKey(secret: string | undefined) {
  if (!secret) {
    if (!warned) console.warn('TOKEN_KEY 가 없어 개발용 키로 서명합니다');
    warned = true;
  }
  const k = secret || DEV_KEY;
  let p = keyCache.get(k);
  if (!p) keyCache.set(k, (p = crypto.subtle.importKey('raw', enc.encode(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])));
  return p;
}
async function sig(key: string | undefined, username: string, rnd: string) {
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(key), enc.encode(`${username}.${rnd}`));
  return toHex(new Uint8Array(mac).slice(0, 12));
}

export async function newToken(username: string, key: string | undefined) {
  const rnd = randomHex(12);
  const secret = rnd + (await sig(key, username, rnd));
  return { token: `${username}.${secret}`, secret };
}

/** 형식 + 서명까지 맞는 토큰만 */
export async function verifyToken(token: string | null | undefined, key: string | undefined) {
  const t = parseToken(token);
  if (!t) return null;
  const want = await sig(key, t.username, t.secret.slice(0, 24));
  const got = t.secret.slice(24);
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0 ? t : null;
}
