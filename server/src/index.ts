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
 *  POST /api/invites (Bearer)                         → 내 초대키 · 생성 조건
 *  POST /api/invites/create (Bearer)                  → 초대키 하나 생성
 *  POST /api/admin/{tree,create,acct,revoke} (Bearer, 관리자)
 *  GET  /api/health
 */
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME_RE } from '../../src/net/protocol';
import { parseToken } from './auth';
import type { Env } from './user';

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

async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 4096) throw new Error('too large');
  const v = JSON.parse(text || '{}');
  return v && typeof v === 'object' ? v : {};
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

const bearer = (req: Request) => parseToken(req.headers.get('authorization')?.replace(/^Bearer\s+/i, ''));
const ua = (req: Request) => req.headers.get('user-agent') ?? undefined;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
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
          if (await user.exists()) return err(409, '이미 사용 중인 아이디예요.');
          const inv = inviteStub(env);
          if (!bootstrap) {
            const cl = await inv.claim(invite, c.username);
            if (!cl.ok) return err(403, cl.error);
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
          const t = bearer(req);
          const ok = !!t && (await userStub(env, t.username).hasSession(t.secret));
          return ok ? json({ ok: true, username: t!.username }) : err(401, '다시 로그인해 주세요.');
        }

        case '/api/logout': {
          const t = bearer(req);
          if (t) await userStub(env, t.username).logout(t.secret);
          return json({ ok: true });
        }

        case '/api/password': {
          const t = bearer(req);
          if (!t) return err(401, '다시 로그인해 주세요.');
          const b = await body(req);
          const next = typeof b.new === 'string' ? b.new : '';
          if (next.length < PASSWORD_MIN || next.length > PASSWORD_MAX) return err(400, `비밀번호는 ${PASSWORD_MIN}자 이상이어야 해요.`);
          const r = await userStub(env, t.username).changePassword(t.secret, String(b.old ?? ''), next);
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/delete': {
          const t = bearer(req);
          if (!t) return err(401, '다시 로그인해 주세요.');
          const b = await body(req);
          const r = await userStub(env, t.username).deleteAccount(t.secret, String(b.password ?? ''));
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/wipe': {
          const t = bearer(req);
          if (!t) return err(401, '다시 로그인해 주세요.');
          const b = await body(req);
          const r = await userStub(env, t.username).wipeHistory(t.secret, String(b.password ?? ''));
          return r.ok ? json(r) : err(r.status, r.error);
        }

        case '/api/invites':
        case '/api/invites/create':
        case '/api/admin/tree':
        case '/api/admin/create':
        case '/api/admin/acct':
        case '/api/admin/relic-seed':
        case '/api/admin/revoke': {
          if (req.method !== 'POST') break;
          const t = bearer(req);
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
          if (p === '/api/admin/tree') return json({ ok: true, ...(await inv.tree()) });
          if (p === '/api/admin/create') {
            const type: KeyType = b.type === 'normal' ? 'normal' : 'special';
            const count = Math.max(1, Math.min(50, Math.floor(Number(b.count) || 1)));
            const note = typeof b.note === 'string' ? b.note.slice(0, 60) : undefined;
            return json({ ok: true, keys: await inv.adminCreate(type, count, note) });
          }
          if (p === '/api/admin/acct') {
            const u = String(b.u ?? '').toLowerCase();
            if (!USERNAME_RE.test(u)) return err(400, '아이디를 확인해 주세요.');
            const patch: { blocked?: boolean; quota?: number } = {};
            if (typeof b.blocked === 'boolean') patch.blocked = b.blocked;
            if (typeof b.quota === 'number') patch.quota = b.quota;
            return json({ ok: true, acct: await inv.setAcct(u, patch) });
          }
          if (p === '/api/admin/relic-seed') {
            const stub = env.RELIC.get(env.RELIC.idFromName('global'));
            const count = Math.max(1, Math.min(100, Math.floor(Number(b.count) || 20)));
            const rr = await stub.seed(count);
            return rr.ok ? json({ ok: true, minted: rr.v }) : err(500, rr.error);
          }
          const r = await inv.revoke(String(b.code ?? ''));
          return r.ok ? json(r) : err(400, r.error);
        }

        case '/api/ws': {
          if (req.headers.get('Upgrade') !== 'websocket') return err(426, 'websocket only');
          const t = parseToken(url.searchParams.get('token'));
          if (!t) return new Response('unauthorized', { status: 401 });
          const h = new Headers(req.headers);
          h.set('x-secret', t.secret);
          return userStub(env, t.username).fetch(new Request('https://user/ws', { headers: h }));
        }
      }
      return err(404, 'not found');
    } catch (e) {
      console.error(e);
      return err(500, '서버에서 문제가 생겼어요.');
    }
  },
} satisfies ExportedHandler<Env>;
