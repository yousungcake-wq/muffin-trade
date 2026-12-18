/**
 * 유저 한 명의 모든 것을 가진 Durable Object (아이디 → idFromName).
 * 보관: 계정(비밀번호 해시) · 세션 · 화면 설정 · 게임 상태 전체(선물/카지노/바이너리/상자/머니박스/농장/기록/통계)
 *
 * 요청은 한 줄로 세워(run) 하나씩 처리한다 → nonce 경합·이중 지급이 생기지 않는다.
 */
import { DurableObject } from 'cloudflare:workers';
import { GameError, newGame, settleCents } from '../../src/engine/game';
import { newFair } from '../../src/casino/fair';
import type { GameEvent, GameState } from '../../src/engine/types';
import { PREFS_MAX_BYTES, isPrefKey, makePatch, type ReqMsg, type ServerMsg, type Sync } from '../../src/net/protocol';
import { hashPassword, newToken, sha256, verifyPassword, type PasswordHash } from './auth';
import { market } from './market';
import { FUTURES_OPS, getOp, NEW_ROUND_OPS, refreshSeed, staleSeed } from './ops';
import * as G from '../../src/engine/game';
import { advanceBinary, advanceFutures, advanceSync, crashWake, hasFutures } from './tick';
import { viewState } from './view';
import { RELIC_PRICE } from '../../src/relic/catalog';
import { boostsOf } from '../../src/relic/trait';
import { INVITE_REWARD, INVITE_REWARD_ATTEND } from '../../src/engine/config';

export interface Env {
  USER: DurableObjectNamespace<UserDO>;
  LIMIT: DurableObjectNamespace<LimiterDO>;
  INVITE: DurableObjectNamespace<import('./invite').InviteDO>;
  RELIC: DurableObjectNamespace<import('./relic').RelicDO>;
  /** 초대키 관리자 아이디 (쉼표로 여러 개) */
  ADMIN_USERS?: string;
  /** 토큰 서명 키 (wrangler secret, 배포 워크플로가 없으면 한 번 만든다) */
  TOKEN_KEY?: string;
}

interface Auth {
  username: string;
  pw: PasswordHash;
  createdAt: number;
  fails: number;
  lockUntil: number;
  /** 관리자가 정지한 계정: 로그인 · 세션 사용 불가 */
  suspended?: boolean;
}
interface Session {
  created: number;
  used: number;
  ua?: string;
}

export type AuthResult = { ok: true; token: string; username: string; prefs: Record<string, string> } | { ok: false; status: number; error: string };
export type Simple = { ok: true } | { ok: false; status: number; error: string };

const MAX_SESSIONS = 20;
const MAX_SOCKETS = 6;
const LOCK_AFTER = 10;
const LOCK_MS = 10 * 60_000;
/**
 * 접속 중일 때 게임 상태는 바로 저장하지 않고 이 간격으로 모아서 쓴다.
 * (Plinko 연타처럼 요청마다 저장하면 무료 한도인 '하루 10만 행 쓰기'를 금방 쓴다.
 *  모아 쓰면 계속 연타해도 5초에 몇 행.) 대신 서버가 재시작되면 마지막 몇 초가 사라질 수 있다.
 */
const FLUSH_MS = 5000;
/** 초당 요청 한도 (토큰 버킷) */
const RATE = 25;
const BURST = 60;
const STATE_KEYS = ['core', 'bets', 'trades', 'ledger', 'farm'] as const;
const fail = (status: number, error: string) => ({ ok: false as const, status, error });

/** 올라온 기록 파일 하나 */
export interface LogEntry {
  id: string;
  at: number;
  /** 출석일 (22:00 KST 기준) */
  day: string;
  /** 글자 수 (봉인된 base64) */
  size: number;
  /** 조각 수 */
  n: number;
}
/** 기록 파일 하나 최대 크기 · 저장 조각 크기 · 보관 개수 · 출석일당 업로드 수 */
export const LOG_MAX = 24 * 1024 * 1024;
const LOG_CHUNK = 1_000_000;
const LOG_KEEP = 14;
const LOG_PER_DAY = 3;

export class UserDO extends DurableObject<Env> {
  private auth: Auth | null = null;
  private sessions: Record<string, Session> = {};
  private prefs: Record<string, string> = {};
  private state: GameState | null = null;
  /** 저장소에 마지막으로 쓴 값 (바뀐 부분만 다시 쓴다) */
  private saved = new Map<string, string>();
  private seenSavedAt = 0;
  /** 접속 중인 화면들이 가진 상태 사본 (변경분 계산 기준) */
  private lastView: GameState | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private bucket = { tokens: BURST, at: Date.now() };
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  /** 접속 중 크래시 판이 끝나는 순간만 메모리 타이머로 처리 (그 밖엔 타이머 없음 → 쉬는 동안 과금 없음) */
  private watchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(() => this.load());
  }

  // ── 저장 ──────────────────────────────────────────────────────
  private async load() {
    const m = await this.ctx.storage.get<unknown>(['auth', 'sessions', 'prefs', ...STATE_KEYS]);
    for (const [k, v] of m) this.saved.set(k, JSON.stringify(v));
    this.auth = (m.get('auth') as Auth) ?? null;
    this.sessions = (m.get('sessions') as Record<string, Session>) ?? {};
    this.prefs = (m.get('prefs') as Record<string, string>) ?? {};
    const core = m.get('core') as Omit<GameState, 'bets' | 'trades' | 'ledger' | 'farm'> | undefined;
    if (core) {
      const s = { ...core, bets: m.get('bets') ?? [], trades: m.get('trades') ?? [], ledger: m.get('ledger') ?? [] } as GameState;
      const farm = m.get('farm');
      if (farm) s.farm = farm as GameState['farm'];
      this.state = s;
    }
    this.seenSavedAt = Date.now();
  }

  private async persist() {
    const out: Record<string, unknown> = {};
    const put = (k: string, v: unknown, cmp = JSON.stringify(v)) => {
      if (this.saved.get(k) === cmp) return;
      out[k] = v ?? null;
      this.saved.set(k, cmp);
    };
    put('auth', this.auth);
    put('sessions', this.sessions);
    put('prefs', this.prefs);
    if (this.state) {
      const { bets, trades, ledger, farm, ...core } = this.state;
      // lastSeen(가격 확인 시각)만 바뀐 경우는 1분에 한 번만 쓴다
      const now = Date.now();
      const coreCmp = JSON.stringify({ ...core, lastSeen: 0 });
      if (this.saved.get('core:cmp') !== coreCmp || now - this.seenSavedAt > 60_000) {
        out.core = core;
        this.saved.set('core:cmp', coreCmp);
        this.seenSavedAt = now;
      }
      put('bets', bets);
      put('trades', trades);
      put('ledger', ledger);
      put('farm', farm ?? null);
    }
    if (Object.keys(out).length) await this.ctx.storage.put(out);
  }

  /** 게임 상태 저장: 접속 중이면 모아서, 아무도 없으면(알람 등) 바로 */
  private async persistSoon() {
    if (this.ctx.getWebSockets().length === 0) return this.flush();
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.run(() => this.persist()).catch((e) => console.error('flush failed', e));
    }, FLUSH_MS);
  }

  private async flush() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    await this.persist();
  }

  private run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn);
    this.queue = p.catch(() => undefined);
    return p;
  }

  // ── 계정 (Worker 가 RPC 로 호출) ──────────────────────────────
  private async session(ua?: string) {
    const { token, secret } = await newToken(this.auth!.username, this.env.TOKEN_KEY);
    const now = Date.now();
    this.sessions[await sha256(secret)] = { created: now, used: now, ua: ua?.slice(0, 120) };
    const keys = Object.keys(this.sessions).sort((a, b) => this.sessions[b].used - this.sessions[a].used);
    for (const k of keys.slice(MAX_SESSIONS)) delete this.sessions[k];
    return token;
  }

  /** 이 아이디로 가입된 계정이 있는지 */
  exists(): boolean {
    return !!this.auth;
  }

  /** 초대키 조건 확인용: 토큰이 맞으면 아이디 · 출석 횟수 · 가입 시각 */
  inviteStats(secret: string): Promise<{ username: string; attendCount: number; createdAt: number } | null> {
    return this.run(async () => {
      if (!(await this.check(secret)) || !this.state) return null;
      return { username: this.auth!.username, attendCount: G.attendCount(this.state), createdAt: this.auth!.createdAt };
    });
  }

  signup(username: string, password: string, ua?: string): Promise<AuthResult> {
    return this.run(async () => {
      if (this.auth) return fail(409, '이미 사용 중인 아이디예요.');
      const now = Date.now();
      this.auth = { username, pw: await hashPassword(password), createdAt: now, fails: 0, lockUntil: 0 };
      this.state = newGame(now, await newFair());
      this.prefs = {};
      const token = await this.session(ua);
      await this.persist();
      return { ok: true as const, token, username, prefs: {} };
    });
  }

  login(password: string, ua?: string): Promise<AuthResult> {
    return this.run(async () => {
      const now = Date.now();
      const a = this.auth;
      if (!a) return fail(401, '아이디 또는 비밀번호가 맞지 않아요.');
      if (a.suspended) return fail(403, '이용이 정지된 계정이에요.');
      if (a.lockUntil > now) return fail(429, `로그인 시도가 너무 많아요. ${Math.ceil((a.lockUntil - now) / 60_000)}분 뒤에 다시 시도해 주세요.`);
      if (!(await verifyPassword(password, a.pw))) {
        a.fails++;
        if (a.fails >= LOCK_AFTER) {
          a.fails = 0;
          a.lockUntil = now + LOCK_MS;
        }
        await this.persist();
        return fail(401, '아이디 또는 비밀번호가 맞지 않아요.');
      }
      a.fails = 0;
      a.lockUntil = 0;
      if (!this.state) this.state = newGame(now, await newFair());
      const token = await this.session(ua);
      await this.persist();
      return { ok: true as const, token, username: a.username, prefs: this.prefs };
    });
  }

  private async check(secret: string): Promise<string | null> {
    if (!this.auth || this.auth.suspended) return null;
    const h = await sha256(secret);
    const s = this.sessions[h];
    if (!s) return null;
    // 사용 시각은 하루에 한 번만 갱신 (불필요한 쓰기 방지)
    if (Date.now() - s.used > 86_400_000) {
      s.used = Date.now();
      await this.persist();
    }
    return h;
  }

  private closeSessions(hashes: string[], reason: string) {
    for (const h of hashes)
      for (const ws of this.ctx.getWebSockets(h)) {
        try {
          ws.send(JSON.stringify({ t: 'bye', reason } satisfies ServerMsg));
          ws.close(4001, reason);
        } catch {
          /* ignore */
        }
      }
  }

  async hasSession(secret: string): Promise<boolean> {
    return !!(await this.check(secret));
  }

  logout(secret: string): Promise<Simple> {
    return this.run(async () => {
      const h = await this.check(secret);
      if (!h) return { ok: true as const };
      delete this.sessions[h];
      await this.persist();
      this.closeSessions([h], 'logout');
      return { ok: true as const };
    });
  }

  changePassword(secret: string, oldPw: string, newPw: string): Promise<Simple> {
    return this.run(async () => {
      const h = await this.check(secret);
      if (!h) return fail(401, '다시 로그인해 주세요.');
      if (!(await verifyPassword(oldPw, this.auth!.pw))) return fail(403, '현재 비밀번호가 맞지 않아요.');
      this.auth!.pw = await hashPassword(newPw);
      const others = Object.keys(this.sessions).filter((k) => k !== h);
      for (const k of others) delete this.sessions[k];
      await this.persist();
      this.closeSessions(others, 'password');
      return { ok: true as const };
    });
  }

  /** 사용 기록(베팅·거래·입출금 내역) 삭제. 잔고·자산은 그대로 */
  wipeHistory(secret: string, password: string): Promise<Simple> {
    return this.run(async () => {
      const h = await this.check(secret);
      if (!h) return fail(401, '다시 로그인해 주세요.');
      if (!(await verifyPassword(password, this.auth!.pw))) return fail(403, '비밀번호가 맞지 않아요.');
      if (!this.state) return fail(404, '계정을 찾을 수 없어요.');
      await this.commit(async (d) => {
        d.bets = [];
        d.trades = [];
        d.ledger = [];
      });
      return { ok: true as const };
    });
  }

  /**
   * 기록 업로드 (출석할 때 앱이 보냄). 내용은 앱에서 관리자 공개키로 봉인된 상태라 서버도 읽지 못한다.
   * 1MB 조각으로 나눠 저장하고 최근 LOG_KEEP 개만 남긴다. 같은 출석일에는 LOG_PER_DAY 번까지.
   */
  uploadLog(secret: string, text: string): Promise<Simple> {
    return this.run(async () => {
      if (!(await this.check(secret))) return fail(401, '다시 로그인해 주세요.');
      if (!text || text.length > LOG_MAX || !/^[A-Za-z0-9+/=\n]+$/.test(text)) return fail(400, '기록 파일 형식이 올바르지 않아요.');
      const now = Date.now();
      const day = G.attendKey(now);
      const index = (await this.ctx.storage.get<LogEntry[]>('logs')) ?? [];
      if (index.filter((e) => e.day === day).length >= LOG_PER_DAY) return fail(429, '오늘은 기록을 충분히 올렸어요.');
      const id = now.toString(36);
      const n = Math.ceil(text.length / LOG_CHUNK);
      const put: Record<string, string> = {};
      for (let i = 0; i < n; i++) put[`log:${id}:${i}`] = text.slice(i * LOG_CHUNK, (i + 1) * LOG_CHUNK);
      await this.ctx.storage.put(put);
      index.push({ id, at: now, day, size: text.length, n });
      const drop = index.splice(0, Math.max(0, index.length - LOG_KEEP));
      const dead = drop.flatMap((e) => Array.from({ length: e.n }, (_, i) => `log:${e.id}:${i}`));
      for (let i = 0; i < dead.length; i += 100) await this.ctx.storage.delete(dead.slice(i, i + 100));
      await this.ctx.storage.put('logs', index);
      return { ok: true as const };
    });
  }

  /** 관리자: 올라온 기록 목록 (최근 것부터) */
  async adminLogs(): Promise<LogEntry[]> {
    return ((await this.ctx.storage.get<LogEntry[]>('logs')) ?? []).slice().reverse();
  }

  /** 관리자: 기록 파일 하나 (봉인된 그대로) */
  async adminLog(id: string): Promise<string | null> {
    const e = ((await this.ctx.storage.get<LogEntry[]>('logs')) ?? []).find((x) => x.id === id);
    if (!e) return null;
    const keys = Array.from({ length: e.n }, (_, i) => `log:${e.id}:${i}`);
    const m = await this.ctx.storage.get<string>(keys);
    return keys.map((k) => m.get(k) ?? '').join('');
  }

  deleteAccount(secret: string, password: string): Promise<Simple> {
    return this.run(async () => {
      const h = await this.check(secret);
      if (!h) return fail(401, '다시 로그인해 주세요.');
      if (!(await verifyPassword(password, this.auth!.pw))) return fail(403, '비밀번호가 맞지 않아요.');
      this.closeSessions(Object.keys(this.sessions), 'deleted');
      if (this.flushTimer) clearTimeout(this.flushTimer);
      if (this.watchTimer) clearTimeout(this.watchTimer);
      this.flushTimer = this.watchTimer = null;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      this.auth = null;
      this.sessions = {};
      this.prefs = {};
      this.state = null;
      this.lastView = null;
      this.saved.clear();
      return { ok: true as const };
    });
  }

  // ── 관리자 (Worker 가 관리자 확인 뒤 호출) ─────────────────────
  /** 정지 / 해제. 정지하면 모든 세션을 끊고 지운다. 계정이 없으면 아무것도 쓰지 않는다 */
  adminSuspend(on: boolean): Promise<boolean> {
    return this.run(async () => {
      if (!this.auth) return false;
      this.auth.suspended = on || undefined;
      if (on) {
        const all = Object.keys(this.sessions);
        this.sessions = {};
        this.closeSessions(all, 'suspended');
      }
      await this.flush();
      return true;
    });
  }

  /** 자금 · 계정 요약 */
  adminView() {
    return this.run(async () => {
      if (!this.auth || !this.state) return null;
      const s = this.state;
      const posMargin = Object.values(s.positions).reduce((x, p) => x + p.margin, 0);
      return {
        username: this.auth.username,
        createdAt: this.auth.createdAt,
        suspended: !!this.auth.suspended,
        sessions: Object.keys(this.sessions).length,
        online: this.ctx.getWebSockets().length,
        balance: s.balance,
        posMargin,
        positions: Object.keys(s.positions).length,
        orderMargin: G.lockedInOrders(s),
        orders: s.orders.length,
        inPlay: G.inPlay(s),
        attend: G.attendCount(s),
        ledger: s.ledger.slice(0, 15),
      };
    });
  }

  /** 잔고 조정 (+ 지급 / − 회수). 기록에 '관리자 조정' 으로 남는다 */
  adminAdjust(delta: number, note: string): Promise<{ ok: true; amount: number; balance: number } | { ok: false; error: string }> {
    return this.run(async () => {
      if (!this.auth || !this.state) return { ok: false as const, error: '계정을 찾을 수 없어요.' };
      let amount = 0;
      try {
        await this.commit(async (d, now) => {
          amount = G.adminAdjust(d, delta, note, now);
        });
      } catch (e) {
        if (e instanceof GameError) return { ok: false as const, error: e.message };
        throw e;
      }
      await this.flush();
      return { ok: true as const, amount, balance: this.state.balance };
    });
  }

  // ── 실시간 연결 ───────────────────────────────────────────────
  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const h = await this.check(req.headers.get('x-secret') ?? '');
    if (!h || !this.state) return new Response('unauthorized', { status: 401 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [h]);
    const all = this.ctx.getWebSockets();
    for (const old of all.slice(0, Math.max(0, all.length - MAX_SOCKETS))) old.close(4002, 'too many connections');
    this.run(async () => {
      await this.commit(async (d, now, ev) => {
        advanceSync(d, now, ev);
        const nb = G.nightBonus(d, now);
        if (nb) ev.push(nb);
        // 접속하지 않은 동안의 일을 따라잡는다
        await advanceBinary(d, now, market, ev);
        if (hasFutures(d)) await advanceFutures(d, now, market, ev);
        else d.lastSeen = now;
      }, server);
      const view = viewState(this.state!);
      if (!this.lastView) this.lastView = view;
      server.send(JSON.stringify({ t: 'hello', now: Date.now(), username: this.auth!.username, state: this.lastView, prefs: this.prefs } satisfies ServerMsg));
      await this.schedule();
      await this.relicCollect().catch((e) => console.error('relic collect', e));
      await this.inviteQualify().catch((e) => console.error('invite qualify', e));
      await this.inviteCollect().catch((e) => console.error('invite collect', e));
    }).catch((e) => console.error('hello failed', e));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== 'string' || data.length > 16_384) return;
    let msg: ReqMsg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg?.t !== 'req' || typeof msg.id !== 'number' || typeof msg.op !== 'string') return;
    const tag = this.ctx.getTags(ws)[0];
    if (!this.sessions[tag]) {
      ws.close(4001, 'session');
      return;
    }
    const reply = (o: Record<string, unknown>) => {
      try {
        ws.send(JSON.stringify({ t: 'res', id: msg.id, now: Date.now(), ...o }));
      } catch {
        /* 끊김 */
      }
    };
    if (!this.take()) return reply({ ok: false, error: '요청이 너무 빨라요. 잠시 후 다시 시도해 주세요.' });
    await this.run(() => this.handle(ws, msg, reply));
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      /* 이미 닫힘 */
    }
    // 화면이 닫히면 모아 둔 것을 바로 저장하고, 타이머를 정리한다
    await this.run(async () => {
      if (!this.state) return;
      await this.flush();
      await this.schedule();
    });
  }

  async webSocketError() {
    /* 닫힘 처리에서 정리 */
  }

  private take() {
    const now = Date.now();
    const b = this.bucket;
    b.tokens = Math.min(BURST, b.tokens + ((now - b.at) / 1000) * RATE);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens--;
    return true;
  }

  private async handle(ws: WebSocket, msg: ReqMsg, reply: (o: Record<string, unknown>) => void) {
    if (msg.op === 'prefs') return this.setPrefs(ws, msg.args, reply);
    if (!this.state) return reply({ ok: false, error: '계정을 찾을 수 없어요.' });
    if (msg.op.startsWith('relic.')) return this.relicOp(ws, msg, reply);
    let result: unknown;
    try {
      // 선물 요청은 먼저 그동안의 청산·체결·TP/SL 을 따로 반영해 둔다.
      // (한 번에 하면, 따라잡다가 청산된 포지션을 닫으려는 요청이 실패할 때 그 청산까지 함께 취소되어
      //  '포지션이 없어요' 만 뜨고 화면엔 포지션이 계속 남았다)
      if (FUTURES_OPS.has(msg.op) && hasFutures(this.state)) {
        await this.commit(async (d, now, ev) => {
          advanceSync(d, now, ev);
          await advanceFutures(d, now, market, ev);
        });
      }
      const sync = await this.commit(async (d, now, ev) => {
        advanceSync(d, now, ev);
        const nb = G.nightBonus(d, now);
        if (nb) ev.push(nb);
        if (msg.op === 'tick') await advanceBinary(d, now, market, ev);
        // 포지션·주문이 없던 동안의 가격은 재생할 필요가 없다. 여기서 맞춰 두지 않으면
        // 새로 연 포지션이 '진입 전' 가격으로 청산될 수 있다 (진입 37분 · 청산 36분 버그)
        if (FUTURES_OPS.has(msg.op) && !hasFutures(d)) d.lastSeen = now;
        const op = getOp(msg.op);
        if (!op) throw new GameError('알 수 없는 요청이에요.');
        // 유출됐을 수 있는 시드는 새 판을 시작하기 전에 갈아 끼운다
        await refreshSeed(d);
        // 진행 중인 판 때문에 아직 시드를 못 갈았으면, 그 판을 끝낼 때까지 옛 시드로 새 판(즉석 게임 포함)을 열지 않는다
        if (staleSeed(d) && NEW_ROUND_OPS.has(msg.op)) throw new GameError('보안을 위해 시드를 새로 바꿔야 해요. 진행 중인 게임을 먼저 끝내 주세요.');
        // 예전에 무제한으로 쌓였을 수 있는 레버리지 설정 정리
        G.pruneLeverage(d);
        result = await op(d, msg.args, { now, mk: market });
        // 응답에 현재 서버 시드가 섞여 나가지 않도록 마지막으로 확인
        if (result === d || (result !== undefined && d.fair.serverSeed.length > 0 && JSON.stringify(result).includes(d.fair.serverSeed))) {
          console.error('blocked seed leak', msg.op);
          throw new GameError('알 수 없는 요청이에요.');
        }
      }, ws);
      reply({ ok: true, result, ...sync });
      if (msg.op === 'claimAttendance') await this.inviteQualify().catch((e) => console.error('invite qualify', e));
    } catch (e) {
      if (!(e instanceof GameError)) console.error(msg.op, e);
      reply({ ok: false, error: e instanceof GameError ? e.message : '서버에서 문제가 생겼어요. 잠시 후 다시 시도해 주세요.' });
    }
    await this.schedule();
  }

  /**
   * 복제본에 fn 을 적용해 성공하면 반영 · 저장하고, 다른 화면에 변경분을 보낸다.
   * 요청한 화면(origin)에는 변경분을 돌려줘 응답에 실어 보내게 한다.
   */
  private async commit(fn: (draft: GameState, now: number, events: GameEvent[]) => Promise<void>, origin?: WebSocket): Promise<Sync> {
    const draft = structuredClone(this.state!);
    const events: GameEvent[] = [];
    const now = Date.now();
    await fn(draft, now, events);
    const mb = settleCents(draft, now);
    if (mb) events.push(mb);
    this.state = draft;
    await this.persistSoon();
    const sync: Sync = {};
    const view = viewState(draft);
    if (!this.lastView) sync.state = view;
    else {
      const patch = makePatch(this.lastView as unknown as Record<string, unknown>, view as unknown as Record<string, unknown>);
      if (patch) sync.patch = patch;
    }
    this.lastView = view;
    if (events.length) sync.events = events;
    if (sync.patch || sync.state || sync.events) {
      const msg = JSON.stringify({ t: 'sync', now: Date.now(), ...sync } satisfies ServerMsg);
      for (const ws of this.ctx.getWebSockets()) {
        if (ws === origin) continue;
        try {
          ws.send(msg);
        } catch {
          /* ignore */
        }
      }
    }
    return sync;
  }

  // ── 유물: 장부는 RelicDO, 돈은 여기 ───────────────────────────
  private relic() {
    return this.env.RELIC.get(this.env.RELIC.idFromName('global'));
  }

  private async relicOp(ws: WebSocket, msg: ReqMsg, reply: (o: Record<string, unknown>) => void) {
    const me = this.auth!.username;
    const R = this.relic();
    const a = (msg.args && typeof msg.args === 'object' ? msg.args : {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 40) : '');
    const user = (v: unknown) => str(v).toLowerCase();
    const done = (r: { ok: true; v: unknown } | { ok: false; error: string }) => reply(r.ok ? { ok: true, result: r.v } : { ok: false, error: r.error });
    try {
      switch (msg.op) {
        case 'relic.status':
          await this.relicCollect();
          return done(await R.status(me));
        case 'relic.market':
          return done(await R.market({ type: typeof a.type === 'number' ? a.type : undefined, sort: str(a.sort) as never, seller: user(a.seller) || undefined, offset: Number(a.offset) || 0 }));
        case 'relic.profile':
          return done(await R.profile(me, user(a.user) || me));
        case 'relic.search': {
          // 빈 검색어나 한 글자로 명단을 통째로 훑지 못하게 두 글자부터
          const q = user(a.q);
          return done(q.length >= 2 ? await R.search(q) : { ok: true as const, v: [] as string[] });
        }
        case 'relic.list':
          return done(await R.list(me, str(a.id), Number(a.price)));
        case 'relic.unlist':
          return done(await R.unlist(me, str(a.id)));
        case 'relic.avatar':
          return done(await R.avatar(me, a.id ? str(a.id) : null));
        case 'relic.showcase':
        case 'relic.grind':
        case 'relic.hide': {
          // 진열장이 바뀔 수 있는 요청: 끝나면 특성 보너스를 다시 계산
          const r =
            msg.op === 'relic.showcase'
              ? await R.showcase(me, Array.isArray(a.ids) ? a.ids.map((x) => (typeof x === 'string' ? x.slice(0, 40) : null)) : [])
              : msg.op === 'relic.grind'
                ? await R.grind(me, Array.isArray(a.ids) ? a.ids.slice(0, 10).map((x) => str(x)) : [])
                : await R.hide(me, str(a.id), !!a.hidden);
          if (r.ok) await this.relicCollect();
          return done(r);
        }
        case 'relic.draw':
        case 'relic.buy': {
          // 잔고를 먼저 빼 보고(부족하면 여기서 끝), 장부가 승인하면 확정·즉시 저장
          let res: unknown;
          const sync = await this.commit(async (d, now) => {
            const draw = msg.op === 'relic.draw';
            const price = draw ? RELIC_PRICE : Number(a.price);
            G.relicPay(d, now, price, draw ? '유물 뽑기' : '유물 구매');
            const r = draw ? await R.draw(me) : await R.buy(me, str(a.id), price);
            if (!r.ok) throw new GameError(r.error);
            res = r.v;
          }, ws);
          await this.flush();
          return reply({ ok: true, result: res, ...sync });
        }
      }
      reply({ ok: false, error: '알 수 없는 요청이에요.' });
    } catch (e) {
      if (!(e instanceof GameError)) console.error(msg.op, e);
      reply({ ok: false, error: e instanceof GameError ? e.message : '서버에서 문제가 생겼어요. 잠시 후 다시 시도해 주세요.' });
    }
  }

  /** 쌓인 판매 대금을 받아 잔고에 넣고 장부에서 지운다 (같은 id 는 한 번만) */
  private async relicCollect() {
    if (!this.state || !this.auth) return;
    const R = this.relic();
    const [p, sh] = await Promise.all([R.pending(this.auth.username), R.shown(this.auth.username)]);
    // 진열장 유물 특성 → 게임별 추가 XP
    const boost = sh.ok ? boostsOf(sh.v) : this.state.xpBoost ?? {};
    const boostChanged = JSON.stringify(boost) !== JSON.stringify(this.state.xpBoost ?? {});
    const credits = p.ok ? p.v : [];
    if (!credits.length && !boostChanged) return;
    await this.commit(async (d, now, ev) => {
      d.xpBoost = boost;
      for (const c of credits) if (G.relicCredit(d, now, c)) ev.push({ kind: 'success', text: `${c.note} · +${c.amount.toLocaleString()} USDT` });
    });
    await this.flush();
    if (credits.length) await R.ack(this.auth.username, credits.map((c) => c.id));
  }

  // ── 초대 보상 ─────────────────────────────────────────────
  private invite() {
    return this.env.INVITE.get(this.env.INVITE.idFromName('global'));
  }

  /** 출석 조건을 채웠으면 한 번만 초대 장부에 알리고, 초대자에게 받을 보상이 생겼다고 알린다 */
  private async inviteQualify() {
    if (!this.state || !this.auth || this.state.inviteQ || G.attendCount(this.state) < INVITE_REWARD_ATTEND) return;
    const to = await this.invite().qualify(this.auth.username);
    await this.commit(async (d) => {
      d.inviteQ = true;
    });
    await this.flush();
    if (to) {
      const stub = this.env.USER.get(this.env.USER.idFromName('u:' + to));
      this.ctx.waitUntil(stub.inviteNotify().catch((e: unknown) => console.error('invite notify', e)));
    }
  }

  /** 쌓인 초대 보상을 받는다 (같은 사람 몫은 한 번만) */
  private async inviteCollect() {
    if (!this.state || !this.auth) return;
    const inv = this.invite();
    const list = await inv.rewards(this.auth.username);
    if (!list.length) return;
    await this.commit(async (d, now, ev) => {
      for (const r of list) if (G.inviteCredit(d, now, r.from)) ev.push({ kind: 'success', text: `${r.from} 님이 출석 ${INVITE_REWARD_ATTEND}번을 채웠어요 · 초대 보상 ${INVITE_REWARD} USDT + 상자 1개` });
    });
    await this.flush();
    await inv.ackRewards(this.auth.username, list.map((r) => r.from));
  }

  /** 초대받은 사람의 UserDO 가 부른다 */
  inviteNotify(): Promise<void> {
    return this.run(() => this.inviteCollect());
  }

  /** RelicDO 가 판매 직후 부른다 */
  relicNotify(): Promise<void> {
    return this.run(() => this.relicCollect());
  }

  private async setPrefs(ws: WebSocket, args: unknown, reply: (o: Record<string, unknown>) => void) {
    if (!args || typeof args !== 'object') return reply({ ok: false, error: '설정 형식이 올바르지 않아요.' });
    const next = { ...this.prefs };
    for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
      if (!isPrefKey(k) || k.length > 80) continue;
      if (v === null) delete next[k];
      else if (typeof v === 'string' && v.length <= 8192) next[k] = v;
    }
    if (JSON.stringify(next).length > PREFS_MAX_BYTES) return reply({ ok: false, error: '설정이 너무 커요.' });
    this.prefs = next;
    await this.persist();
    reply({ ok: true, result: true });
    const msg = JSON.stringify({ t: 'prefs', prefs: this.prefs } satisfies ServerMsg);
    for (const other of this.ctx.getWebSockets()) if (other !== ws) other.send(msg);
  }

  // ── 알람: 예전 버전이 걸어 둔 알람이 울리면 한 번 따라잡고 끝 (새로 걸지 않는다) ──
  async alarm() {
    await this.run(() => this.tick());
  }

  private async tick() {
    if (!this.state) return;
    try {
      await this.commit(async (d, now, ev) => {
        advanceSync(d, now, ev);
        await advanceBinary(d, now, market, ev);
        if (hasFutures(d)) await advanceFutures(d, now, market, ev);
        else d.lastSeen = now;
      });
    } catch (e) {
      console.error('tick failed', e);
    }
    await this.schedule();
  }

  /**
   * 무료 한도 절약: DO 는 타이머·알람이 없어야 쉬는 동안 과금되지 않는다.
   * 바이너리 만기·선물 체결·상자 충전은 접속/요청/클라이언트 tick 때 따라잡으므로
   * 여기서는 접속 중인 크래시 판만 메모리 타이머로 처리한다.
   */
  private async schedule() {
    if (!this.state) return;
    const now = Date.now();
    if (this.watchTimer) clearTimeout(this.watchTimer);
    this.watchTimer = null;
    if (this.ctx.getWebSockets().length > 0) {
      const w = crashWake(this.state, now);
      if (w !== null)
        this.watchTimer = setTimeout(() => {
          this.watchTimer = null;
          this.run(() => this.tick()).catch((e) => console.error('watch failed', e));
        }, w - now);
    }
  }
}

/** IP 단위 시도 횟수 제한 (메모리만 사용) */
export class LimiterDO extends DurableObject<Env> {
  private hits: number[] = [];
  hit(limit: number, windowMs: number): boolean {
    const now = Date.now();
    this.hits = this.hits.filter((t) => now - t < windowMs);
    if (this.hits.length >= limit) return false;
    this.hits.push(now);
    return true;
  }
}
