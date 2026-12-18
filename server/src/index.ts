/**
 * MuffinX API (Cloudflare Worker)
 *  POST /api/signup   {username, password, invite}    → {token, username, prefs}  (초대키 필수)
 *  POST /api/login    {username, password}            → {token, username, prefs}
 *  POST /api/logout   (Authorization: Bearer token)
 *  POST /api/password {old, new} (Bearer)
 *  POST /api/delete   {password} (Bearer)             → 계정과 모든 데이터 삭제
 *  POST /api/wipe     {password} (Bearer)             → 사용 기록만 삭제
 *  GET  /api/ws?token=…                                → 실시간 연결 (게임 요청·상태 동기화)
 *  GET  /api/session (Bearer)                         → 토큰 확인
 *  POST /api/logs (Bearer, text/plain 봉인된 기록)      → 출석 때 앱이 올리는 암호화 기록 (관리자만 받음)
 *  POST /api/invites (Bearer)                         → 내 초대키 · 생성 조건
 *  POST /api/invites/create (Bearer)                  → 초대키 하나 생성
 *  POST /api/admin/{node,find,user,suspend,adjust,create,acct,note,revoke,relic-seed,logs,log} (Bearer, 관리자)
 *
 * 토큰은 서명을 먼저 확인한다 (verifyToken). 위조 토큰으로는 UserDO 를 깨우지 않는다.
 * 본문은 Content-Length 를 먼저 보고, 읽는 중에도 4KB 를 넘으면 413 으로 끊는다.
 *  GET  /api/health
 */
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME_RE } from '../../src/net/protocol';
import { verifyToken } from './auth';
import { LOG_MAX, type Env } from './user';

export { UserDO, LimiterDO } from './user';
export { InviteDO } from './invite';
export { RelicDO } from './relic';
import { normCode, type KeyType } from './invite';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, authorization',
  'Access-Control-Max-Age': '86400',
};

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...CORS } });
const err = (status: number, error: string) => json({ ok: false, error }, status);

const BODY_MAX = 4096;
class TooLarge extends Error {}
class BadBody extends Error {}

/** JSON 본문: 크기를 먼저 보고(Content-Length), 읽는 동안에도 상한을 넘으면 바로 멈춘다 */
async function body(req: Request): Promise<Record<string, unknown>> {
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > BODY_MAX) throw new TooLarge();
  if (!req.body) return {};
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_MAX) {
      await reader.cancel().catch(() => {});
      throw new TooLarge();
    }
    parts.push(value);
  }
  const buf = new Uint8Array(size);
  let o = 0;
  for (const p of parts) buf.set(p, (o += p.byteLength) - p.byteLength);
  let v: unknown;
  try {
    v = JSON.parse(new TextDecoder().decode(buf) || '{}');
  } catch {
    throw new BadBody();
  }
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** 기록 파일 본문 (text/plain, 상한 LOG_MAX) */
async function bodyText(req: Request, max: number): Promise<string> {
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > max) throw new TooLarge();
  if (!req.body) return '';
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      throw new TooLarge();
    }
    parts.push(value);
  }
  const buf = new Uint8Array(size);
  let o = 0;
  for (const p of parts) buf.set(p, (o += p.byteLength) - p.byteLength);
  return new TextDecoder().decode(buf);
}

const userStub = (env: Env, username: string) => env.USER.get(env.USER.idFromName('u:' + username));

async function limited(env: Env, req: Request, kind: string, limit: number, windowMs: number) {
  const ip = req.headers.get('cf-connecting-ip') ?? 'local';
  const stub = env.LIMIT.get(env.LIMIT.idFromName(`${kind}:${ip}`));
  return !(await stub.hit(limit, windowMs));
}

function credentials(b: Record<string, unknown>) {
  const username = typeof b.username === 'string' ? b.username.trim().toLowerCase() : '';
  const password = typeof b.password === 'string' ? b.password : '';
  if (!USERNAME_RE.test(username)) return { error: '아이디는 영문 소문자·숫자·밑줄(_) 3~16자예요.' };
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) return { error: `비밀번호는 ${PASSWORD_MIN}자 이상이어야 해요.` };
  return { username, password };
}

const inviteStub = (env: Env) => env.INVITE.get(env.INVITE.idFromName('global'));
const isAdmin = (env: Env, u: string) =>
  (env.ADMIN_USERS ?? '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .includes(u);

const bearer = (req: Request, env: Env) => verifyToken(req.headers.get('authorization')?.replace(/^Bearer\s+/i, ''), env.TOKEN_KEY);
const ua = (req: Request) => req.headers.get('user-agent') ?? undefined;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
    // 토큰 서명 키가 빠진 채로 배포되면 아무것도 받지 않는다 (공개된 개발용 키로 조용히 서명하지 않게)
    if (!env.TOKEN_KEY && url.pathname !== '/api/health') return err(503, '서버 설정이 끝나지 않았어요. 잠시 후 다시 시도해 주세요.');
    try {
      switch (url.pathname) {
        case '/api/health':
          return json({ ok: true, now: Date.now() });

        case '/api/signup': {
          if (req.method !== 'POST') break;
          const b = await body(req);
          const c = credentials(b);
          if ('error' in c) return err(400, c.error!);
          const invite = normCode(b.invite);
          // 관리자 계정만 초대키 없이 처음 한 번 가입할 수 있다 (키를 만들 사람이 있어야 하니까)
          const bootstrap = !invite && isAdmin(env, c.username);
          if (!bootstrap && !/^MX-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(invite)) return err(400, '초대키를 입력해 주세요.');
          if (await limited(env, req, 'signup', 10, 3600_000)) return err(429, '가입 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.');
          const user = userStub(env, c.username);
          const inv = inviteStub(env);
          // 초대키부터 확인한다: 키가 없으면 아이디가 있는지 없는지도 알려 주지 않는다
          if (!bootstrap) {
            const cl = await inv.claim(invite, c.username);
            if (!cl.ok) return err(403, cl.error);
          }
          if (await user.exists()) {
            if (!bootstrap) await inv.release(invite, c.username);
            return err(409, '이미 사용 중인 아이디예요.');
          }
          const r = await user.signup(c.username, c.password, ua(req));
          if (!r.ok && !bootstrap) await inv.release(invite, c.username);
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/login': {
          if (req.method !== 'POST') break;
          const c = credentials(await body(req));
          if ('error' in c) return err(401, '아이디 또는 비밀번호가 맞지 않아요.');
          if (await limited(env, req, 'login', 30, 600_000)) return err(429, '로그인 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.');
          const r = await userStub(env, c.username).login(c.password, ua(req));
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/session': {
          const t = await bearer(req, env);
          const ok = !!t && (await userStub(env, t.username).hasSession(t.secret));
          return ok ? json({ ok: true, username: t!.username }) : err(401, '다시 로그인해 주세요.');
        }

        case '/api/logout': {
          const t = await bearer(req, env);
          if (t) await userStub(env, t.username).logout(t.secret);
          return json({ ok: true });
        }

        case '/api/password': {
          const t = await bearer(req, env);
          if (!t) return err(401, '다시 로그인해 주세요.');
          const b = await body(req);
          const next = typeof b.new === 'string' ? b.new : '';
          if (next.length < PASSWORD_MIN || next.length > PASSWORD_MAX) return err(400, `비밀번호는 ${PASSWORD_MIN}자 이상이어야 해요.`);
          const r = await userStub(env, t.username).changePassword(t.secret, String(b.old ?? ''), next);
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/delete': {
          const t = await bearer(req, env);
          if (!t) return err(401, '다시 로그인해 주세요.');
          const b = await body(req);
          // 관리자 계정이 사라지면 그 아이디로 초대키 없이 다시 가입할 수 있게 되므로 지울 수 없다
          if (isAdmin(env, t.username)) return err(403, '관리자 계정은 삭제할 수 없어요.');
          const r = await userStub(env, t.username).deleteAccount(t.secret, String(b.password ?? ''));
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/wipe': {
          const t = await bearer(req, env);
          if (!t) return err(401, '다시 로그인해 주세요.');
          const b = await body(req);
          const r = await userStub(env, t.username).wipeHistory(t.secret, String(b.password ?? ''));
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/logs': {
          if (req.method !== 'POST') break;
          const t = await bearer(req, env);
          if (!t) return err(401, '다시 로그인해 주세요.');
          const r = await userStub(env, t.username).uploadLog(t.secret, await bodyText(req, LOG_MAX));
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/invites':
        case '/api/invites/create':
        case '/api/admin/node':
        case '/api/admin/find':
        case '/api/admin/user':
        case '/api/admin/suspend':
        case '/api/admin/adjust':
        case '/api/admin/create':
        case '/api/admin/acct':
        case '/api/admin/relic-seed':
        case '/api/admin/note':
        case '/api/admin/logs':
        case '/api/admin/log':
        case '/api/admin/revoke': {
          if (req.method !== 'POST') break;
          const t = await bearer(req, env);
          if (!t) return err(401, '다시 로그인해 주세요.');
          const st = await userStub(env, t.username).inviteStats(t.secret);
          if (!st) return err(401, '다시 로그인해 주세요.');
          const inv = inviteStub(env);
          const admin = isAdmin(env, st.username);
          const p = url.pathname;
          if (p === '/api/invites') return json({ ok: true, admin, ...(await inv.mine(st.username, st)) });
          if (p === '/api/invites/create') {
            const r = await inv.create(st.username, st);
            return r.ok ? json(r) : err(403, r.error);
          }
          if (!admin) return err(403, '관리자만 할 수 있어요.');
          const b = await body(req);
          const who = () => {
            const u = String(b.u ?? '').toLowerCase();
            return USERNAME_RE.test(u) ? u : null;
          };
          if (p === '/api/admin/node') {
            const u = b.u === '@admin' ? '@admin' : who();
            if (!u) return err(400, '아이디를 확인해 주세요.');
            return json({ ok: true, ...(await inv.node(u, Math.max(0, Math.floor(Number(b.offset) || 0)))) });
          }
          if (p === '/api/admin/find') {
            const q = String(b.q ?? '').slice(0, 20);
            const after = typeof b.after === 'string' && USERNAME_RE.test(b.after) ? b.after : undefined;
            return json({ ok: true, ...(await inv.find(q, after)) });
          }
          if (p === '/api/admin/create') {
            const type: KeyType = b.type === 'normal' ? 'normal' : 'special';
            const count = Math.max(1, Math.min(50, Math.floor(Number(b.count) || 1)));
            const note = typeof b.note === 'string' ? b.note.slice(0, 60) : undefined;
            return json({ ok: true, keys: await inv.adminCreate(type, count, note) });
          }
          if (p === '/api/admin/relic-seed') {
            const stub = env.RELIC.get(env.RELIC.idFromName('global'));
            const count = Math.max(1, Math.min(100, Math.floor(Number(b.count) || 20)));
            const rr = await stub.seed(count);
            return rr.ok ? json({ ok: true, minted: rr.v }) : err(500, rr.error);
          }
          if (p === '/api/admin/note') {
            const r = await inv.setNote(String(b.code ?? ''), typeof b.note === 'string' ? b.note : '');
            return r.ok ? json(r) : err(400, r.error);
          }
          if (p === '/api/admin/revoke') {
            const r = await inv.revoke(String(b.code ?? ''));
            return r.ok ? json(r) : err(400, r.error);
          }
          const u = who();
          if (!u) return err(400, '아이디를 확인해 주세요.');
          if (p === '/api/admin/logs') return json({ ok: true, logs: await userStub(env, u).adminLogs() });
          if (p === '/api/admin/log') {
            const id = String(b.id ?? '');
            if (!/^[a-z0-9]{1,16}$/.test(id)) return err(400, '파일을 확인해 주세요.');
            const text = await userStub(env, u).adminLog(id);
            if (text === null) return err(404, '파일이 없어요.');
            return new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } });
          }
          if (p === '/api/admin/user') {
            const [d, user] = await Promise.all([inv.detail(u), userStub(env, u).adminView()]);
            return json({ ok: true, ...d, user, admin: isAdmin(env, u) });
          }
          if (p === '/api/admin/acct') {
            const patch: { blocked?: boolean; quota?: number } = {};
            if (typeof b.blocked === 'boolean') patch.blocked = b.blocked;
            if (typeof b.quota === 'number') patch.quota = b.quota;
            return json({ ok: true, acct: await inv.setAcct(u, patch) });
          }
          if (p === '/api/admin/suspend') {
            const on = b.on === true;
            if (on && isAdmin(env, u)) return err(400, '관리자 계정은 정지할 수 없어요.');
            const r = await inv.setBan(u, on, b.subtree === true);
            // 관리자는 하위 트리에 섞여 있어도 정지하지 않는다
            const users = on ? r.users.filter((x) => !isAdmin(env, x)) : r.users;
            if (on) for (const x of r.users.filter((x) => isAdmin(env, x))) await inv.setBan(x, false, false);
            for (let i = 0; i < users.length; i += 20) await Promise.all(users.slice(i, i + 20).map((x) => userStub(env, x).adminSuspend(on)));
            return json({ ok: true, users, revoked: r.revoked, capped: r.capped });
          }
          // /api/admin/adjust
          const delta = Number(b.delta);
          if (!Number.isFinite(delta) || Math.abs(delta) > 1e9) return err(400, '금액을 확인해 주세요.');
          const note = typeof b.note === 'string' ? b.note.trim().slice(0, 60) : '';
          const r = await userStub(env, u).adminAdjust(delta, note);
          return r.ok ? json(r) : err(400, r.error);
        }

        case '/api/ws': {
          if (req.headers.get('Upgrade') !== 'websocket') return err(426, 'websocket only');
          const t = await verifyToken(url.searchParams.get('token'), env.TOKEN_KEY);
          if (!t) return new Response('unauthorized', { status: 401 });
          const h = new Headers(req.headers);
          h.set('x-secret', t.secret);
          return userStub(env, t.username).fetch(new Request('https://user/ws', { headers: h }));
        }
      }
      return err(404, 'not found');
    } catch (e) {
      if (e instanceof TooLarge) return err(413, '요청이 너무 커요.');
      if (e instanceof BadBody) return err(400, '요청 형식이 올바르지 않아요.');
      console.error(e);
      return err(500, '서버에서 문제가 생겼어요.');
    }
  },
} satisfies ExportedHandler<Env>;
