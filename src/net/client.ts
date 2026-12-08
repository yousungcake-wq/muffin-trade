/**
 * 서버 연결 (WebSocket). 게임 상태의 원본은 서버이고, 여기서는 받은 사본을 game 스토어에 반영한다.
 *  - call(op, args): 서버에 요청 → 결과 (응답에 실린 변경분을 같은 순간 반영)
 *  - local 을 주면 결과를 기다리지 않고 화면에 먼저 반영(낙관적 업데이트)하고, 서버 응답으로 확정/되돌림
 */
import { createStore } from '../lib/store';
import type { GameEvent, GameState } from '../engine/types';
import { applyPatch, type ReqMsg, type ServerMsg, type Sync } from './protocol';
import { API_URL, clearSession, getToken } from './auth';

export type Phase = 'auth' | 'loading' | 'ready';
export interface NetState {
  phase: Phase;
  online: boolean;
  username: string | null;
  /** 연결 문제 안내 */
  error: string | null;
}
export const net = createStore<NetState>({ phase: getToken() ? 'loading' : 'auth', online: false, username: null, error: null });

export class ServerError extends Error {}

type Local = (draft: GameState, now: number) => unknown;
interface Pending {
  id: number;
  op: string;
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  local?: Local;
  timer: ReturnType<typeof setTimeout>;
  sent: boolean;
  sentAt: number;
  msg: string;
}

let ws: WebSocket | null = null;
let seq = 0;
let server: GameState | null = null;
const pending = new Map<number, Pending>();
let retry = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;

// ── 서버 시각 ─────────────────────────────────────────────────
let offset = 0;
let bestRtt = Infinity;
/** 서버 기준 현재 시각 (크래시·바이너리처럼 서버 시각으로 정해진 일정을 그릴 때) */
export const serverNow = () => Date.now() + offset;
function syncClock(serverTime: number, rtt?: number) {
  if (rtt !== undefined && rtt <= bestRtt * 1.5) {
    bestRtt = Math.min(bestRtt, rtt);
    offset = serverTime + rtt / 2 - Date.now();
  } else if (bestRtt === Infinity) offset = serverTime - Date.now();
}

// ── 화면 상태 = 서버 사본 + 아직 확정 안 된 낙관적 변경 ─────────────
let setGame: ((s: GameState) => void) | null = null;
let onEvents: ((ev: GameEvent[]) => void) | null = null;
let onReady: (() => void) | null = null;
let readyFired = false;

export function bindGame(set: (s: GameState) => void, events: (ev: GameEvent[]) => void, ready: () => void) {
  setGame = set;
  onEvents = events;
  onReady = ready;
}

function display(): GameState | null {
  if (!server) return null;
  let s = server;
  const locals = [...pending.values()].filter((p) => p.local);
  if (!locals.length) return s;
  s = structuredClone(s);
  for (const p of locals) {
    try {
      p.local!(s, Date.now());
    } catch {
      /* 서버가 판단 */
    }
  }
  return s;
}

function render() {
  const d = display();
  if (d) setGame?.(d);
}

function applySync(sync: Sync) {
  if (sync.state) server = sync.state;
  else if (sync.patch && server) server = applyPatch(server, sync.patch);
}

// ── 연결 ──────────────────────────────────────────────────────
export function connect() {
  const token = getToken();
  if (!token) {
    net.set((n) => ({ ...n, phase: 'auth', online: false }));
    return;
  }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  const sock = new WebSocket(API_URL.replace(/^http/, 'ws') + '/api/ws?token=' + encodeURIComponent(token));
  ws = sock;
  let hello = false;
  const opened = Date.now();
  sock.onmessage = (e) => {
    if (e.data === 'pong') return;
    let m: ServerMsg;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    handle(m, opened);
    if (m.t === 'hello') hello = true;
  };
  sock.onclose = (e) => {
    if (ws !== sock) return;
    ws = null;
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = null;
    net.set((n) => ({ ...n, online: false }));
    // 보낸 요청은 처리됐는지 알 수 없으므로 실패로 돌린다 (중복 실행 방지: 다시 보내지 않음)
    for (const p of [...pending.values()]) if (p.sent) finish(p.id, new ServerError('연결이 끊겨 결과를 확인하지 못했어요. 잔고와 기록을 확인해 주세요.'));
    render();
    if (e.code === 4001) return; // 로그아웃·비밀번호 변경 등 (bye 에서 처리)
    if (!hello) return void checkSession();
    scheduleReconnect();
  };
}

/** 연결이 열리기도 전에 닫히면 토큰이 유효한지 확인 */
async function checkSession() {
  const token = getToken();
  if (!token) return;
  try {
    const r = await fetch(API_URL + '/api/session', { headers: { authorization: 'Bearer ' + token } });
    if (r.status === 401) {
      clearSession();
      net.set((n) => ({ ...n, phase: 'auth', online: false, error: '로그인이 만료됐어요. 다시 로그인해 주세요.' }));
      return;
    }
  } catch {
    /* 네트워크 문제 */
  }
  net.set((n) => ({ ...n, error: '서버에 연결할 수 없어요. 다시 시도하는 중…' }));
  scheduleReconnect();
}

function scheduleReconnect() {
  if (reconnectTimer || !getToken()) return;
  const delay = Math.min(15_000, 500 * 2 ** retry++) * (0.7 + Math.random() * 0.6);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
}

export function disconnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  const s = ws;
  ws = null;
  s?.close(1000, 'bye');
  for (const p of [...pending.values()]) finish(p.id, new ServerError('로그아웃했어요.'));
  server = null;
}

if (typeof window !== 'undefined') {
  // 앱으로 돌아오면 즉시 재연결
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !ws && getToken()) {
      retry = 0;
      connect();
    }
  });
  window.addEventListener('online', () => {
    retry = 0;
    if (!ws) connect();
  });
}

function handle(m: ServerMsg, opened: number) {
  switch (m.t) {
    case 'hello': {
      syncClock(m.now, Date.now() - opened);
      server = m.state;
      retry = 0;
      net.set((n) => ({ ...n, phase: 'ready', online: true, username: m.username, error: null }));
      for (const p of pending.values()) if (!p.sent) send(p);
      render();
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('ping'), 25_000);
      if (!readyFired) {
        readyFired = true;
        onReady?.();
      }
      onPrefs?.(m.prefs, true);
      return;
    }
    case 'res': {
      const p = pending.get(m.id);
      if (p) syncClock(m.now, Date.now() - p.sentAt);
      applySync(m);
      if (m.events?.length) onEvents?.(m.events);
      if (m.ok) finish(m.id, undefined, m.result);
      else finish(m.id, new ServerError(m.error));
      return;
    }
    case 'sync':
      applySync(m);
      render();
      if (m.events?.length) onEvents?.(m.events);
      return;
    case 'prefs':
      onPrefs?.(m.prefs, false);
      return;
    case 'bye':
      clearSession();
      disconnect();
      net.set((n) => ({
        ...n,
        phase: 'auth',
        online: false,
        username: null,
        error: m.reason === 'password' ? '비밀번호가 바뀌어 다시 로그인해야 해요.' : m.reason === 'deleted' ? '계정이 삭제됐어요.' : null,
      }));
      return;
  }
}

let onPrefs: ((prefs: Record<string, string>, initial: boolean) => void) | null = null;
export function bindPrefs(fn: (prefs: Record<string, string>, initial: boolean) => void) {
  onPrefs = fn;
}

/**
 * 결과를 받으면 promise 를 먼저 풀고, 화면 반영은 한 박자 뒤에 한다.
 * → 호출한 쪽이 결과 연출(잔고 숨기기 등)을 먼저 걸 수 있다. (예전 동기 act 와 같은 순서)
 */
function finish(id: number, err?: Error, result?: unknown) {
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  clearTimeout(p.timer);
  if (err) p.reject(err);
  else p.resolve(result);
  if (p.local) render();
  else setTimeout(render, 0);
}

function send(p: Pending) {
  if (ws?.readyState !== WebSocket.OPEN || !server) return;
  ws.send(p.msg);
  p.sent = true;
  p.sentAt = Date.now();
}

export function call<R = unknown>(op: string, args?: unknown, local?: Local): Promise<R> {
  return new Promise<R>((resolve, reject) => {
    const id = ++seq;
    const p: Pending = {
      id,
      op,
      resolve: resolve as (v: unknown) => void,
      reject,
      local,
      sent: false,
      sentAt: 0,
      msg: JSON.stringify({ t: 'req', id, op, args } satisfies ReqMsg),
      timer: setTimeout(() => finish(id, new ServerError('서버 응답이 늦어요. 잠시 후 다시 확인해 주세요.')), 15_000),
    };
    pending.set(id, p);
    send(p);
    if (!p.sent && !ws) connect();
    if (local) render();
  });
}

/** 테스트·디버그용 */
export const _debug = { get server() { return server; }, pending };
