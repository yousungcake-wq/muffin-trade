import { createStore } from '../lib/store';
import { GameError, newGame, processPrices, processSymbol, processTime } from './game';
import type { GameEvent, GameState } from './types';
import { getPrices, market, onPrices } from '../market/feed';
import { fetchRange } from '../market/api';

const KEY = 'muffin-trade:v1';
const SEEN_KEY = 'muffin-trade:lastSeen';

function load(): GameState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as GameState;
      if (s.version === 1) return { ...newGame(Date.now()), ...s };
    }
  } catch {
    /* ignore */
  }
  return newGame(Date.now());
}

export const game = createStore<GameState>(load());

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(game.get()));
  } catch {
    /* ignore */
  }
}

// 다른 탭에서 바뀐 상태 반영 (이중 지급 방지)
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && e.newValue) {
      try {
        game.set(JSON.parse(e.newValue));
      } catch {
        /* ignore */
      }
    }
  });
}

// ── 토스트 ──────────────────────────────────────────────────────
export interface Toast extends GameEvent {
  id: number;
}
export const toasts = createStore<Toast[]>([]);
let toastId = 0;
export function toast(ev: GameEvent) {
  const id = ++toastId;
  toasts.set((t) => [...t.slice(-4), { ...ev, id }]);
  setTimeout(() => toasts.set((t) => t.filter((x) => x.id !== id)), ev.kind === 'danger' ? 7000 : 3500);
}

/**
 * 상태 변경 액션. 복제본에 fn 을 실행하고 성공하면 반영·저장합니다.
 * 규칙 위반은 토스트로 표시하고 false 를 돌려줍니다.
 */
export function act<R>(fn: (draft: GameState, now: number) => R): R | undefined {
  const draft = structuredClone(game.get());
  try {
    const r = fn(draft, Date.now());
    game.set(draft);
    save();
    if (r && typeof r === 'object' && 'kind' in (r as object) && 'text' in (r as object)) toast(r as unknown as GameEvent);
    return r;
  } catch (e) {
    if (e instanceof GameError) toast({ kind: 'danger', text: e.message });
    else {
      console.error(e);
      toast({ kind: 'danger', text: '알 수 없는 오류가 발생했어요.' });
    }
    return undefined;
  }
}

// ── 틱 루프 ──────────────────────────────────────────────────────

let catchingUp = true;

function tick() {
  if (catchingUp) return;
  const s = game.get();
  const now = Date.now();
  const hasWork = Object.keys(s.positions).length || s.orders.length || s.assets.some((a) => a.loan) || s.nextBoxAt !== null;
  localStorage.setItem(SEEN_KEY, String(now));
  if (!hasWork) return;
  const draft = structuredClone(s);
  const prices = getPrices();
  const events = [...processPrices(draft, prices, now), ...processTime(draft, prices, now)];
  if (JSON.stringify(draft) !== JSON.stringify(s)) {
    game.set(draft);
    save();
  }
  events.forEach(toast);
}

/** 앱을 닫아 둔 동안의 가격 움직임을 1분봉으로 재생해 청산·지정가·TP/SL 을 처리 */
async function catchUp() {
  const s = game.get();
  const since = Number(localStorage.getItem(SEEN_KEY) || s.lastSeen || Date.now());
  const symbols = [...new Set([...Object.keys(s.positions), ...s.orders.map((o) => o.symbol)])];
  if (!symbols.length || Date.now() - since < 90_000) return;
  const draft = structuredClone(s);
  const events: GameEvent[] = [];
  for (const sym of symbols) {
    try {
      const [last, mark] = await Promise.all([fetchRange(sym, since, false), fetchRange(sym, since, true)]);
      const markByT = new Map(mark.map((c) => [c.time, c]));
      for (const c of last) {
        const m = markByT.get(c.time);
        processSymbol(
          draft,
          sym,
          { last: c.close, lastHigh: c.high, lastLow: c.low, markHigh: m?.high ?? c.high, markLow: m?.low ?? c.low },
          c.time * 1000 + 59_999,
          events,
        );
      }
    } catch (e) {
      console.warn('catch-up failed', sym, e);
    }
  }
  if (events.length) {
    game.set(draft);
    save();
    toast({ kind: 'info', text: `자리를 비운 동안 ${events.length}건의 체결/청산이 처리됐어요.` });
    events.slice(0, 4).forEach(toast);
  }
}

let started = false;
export function startEngine() {
  if (started) return;
  started = true;
  const unsub = market.subscribe(async () => {
    if (!market.get().ready || !catchingUp) return;
    unsub();
    await catchUp();
    catchingUp = false;
    tick();
  });
  onPrices(tick);
  setInterval(tick, 1000);
}

export function resetGame() {
  game.set(newGame(Date.now()));
  save();
}

export function exportSave(): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(game.get()))));
}
