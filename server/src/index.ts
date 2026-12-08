/**
 * MuffinX API (Cloudflare Worker)
 *  POST /api/signup   {username, password}            → {token, username, prefs}
 *  POST /api/login    {username, password}            → {token, username, prefs}
 *  POST /api/logout   (Authorization: Bearer token)
 *  POST /api/password {old, new} (Bearer)
 *  POST /api/delete   {password} (Bearer)             → 계정과 모든 데이터 삭제
 *  POST /api/wipe     {password} (Bearer)             → 사용 기록만 삭제
 *  GET  /api/ws?token=…                                → 실시간 연결 (게임 요청·상태 동기화)
 *  GET  /api/session (Bearer)                         → 토큰 확인
 *  GET  /api/health
 */
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME_RE } from '../../src/net/protocol';
import { parseToken } from './auth';
import type { Env } from './user';

export { UserDO, LimiterDO } from './user';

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
          const c = credentials(await body(req));
          if ('error' in c) return err(400, c.error!);
          if (await limited(env, req, 'signup', 5, 3600_000)) return err(429, '가입 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.');
          const r = await userStub(env, c.username).signup(c.username, c.password, ua(req));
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
