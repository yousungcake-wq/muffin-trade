import { createStore } from '../lib/store';
import { GameError, newGame, processPrices, processSymbol, processTime, settleCents } from './game';
import type { FairState, GameEvent, GameState } from './types';
import { migrate } from './migrate';
import { getPrices, market, onPrices, priceAtFromTicks } from '../market/feed';
import { fetchPriceAt, fetchRange } from '../market/api';
import { randomHex, sha256 } from '../casino/fair';
import { resolveCrash, settleBinary } from '../casino/engine';
import { fmtUsd } from '../lib/format';

const KEY = 'muffin-trade:v1';
const SEEN_KEY = 'muffin-trade:lastSeen';

/** 해시는 비동기로 채운다 (ensureFair) */
function draftFair(): FairState {
  return { serverSeed: randomHex(32), serverSeedHash: '', clientSeed: randomHex(8), nonce: 0 };
}

function load(): GameState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw), Date.now(), draftFair());
  } catch {
    /* ignore */
  }
  return newGame(Date.now(), draftFair());
}

export const game = createStore<GameState>(load());

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(game.get()));
  } catch {
    /* ignore */
  }
}
save();

/** 서버 시드 해시가 비어 있으면 계산해 채운다 */
export async function ensureFair() {
  const f = game.get().fair;
  if (f.serverSeedHash) return;
  const h = await sha256(f.serverSeed);
  game.set((s) => (s.fair.serverSeed === f.serverSeed ? { ...s, fair: { ...s.fair, serverSeedHash: h } } : s));
  save();
}
ensureFair();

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
 * 규칙 위반은 토스트로 표시하고 undefined 를 돌려줍니다.
 */
export function act<R>(fn: (draft: GameState, now: number) => R, quiet = false): R | undefined {
  const draft = structuredClone(game.get());
  try {
    const r = fn(draft, Date.now());
    const mb = settleCents(draft, Date.now());
    game.set(draft);
    save();
    if (r && typeof r === 'object' && 'kind' in (r as object) && 'text' in (r as object)) toast(r as unknown as GameEvent);
    if (mb) toast(mb);
    return r;
  } catch (e) {
    if (quiet) return undefined;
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
const pendingBinary = new Set<string>();

/** 크래시 진행 상황은 화면이 열려 있지 않아도 시간 기준으로 확정 */
function tickCasino(draft: GameState, now: number, events: GameEvent[]) {
  const done = resolveCrash(draft, now);
  if (done && done.payout > 0) events.push({ kind: 'success', text: `크래시 자동 캐시아웃 ${done.multiplier.toFixed(2)}x · +${fmtUsd(done.payout)}` });
  const prices = getPrices();
  for (const b of [...draft.binary]) {
    if (now < b.expiresAt) continue;
    // 만기 직전 최우선 호가 중간값 → 없으면 (만기 3초 이내라면) 최종 체결가 → 그래도 없으면 체결 기록 조회
    const px = priceAtFromTicks(b.symbol, b.expiresAt) ?? (now - b.expiresAt <= 3000 ? prices[b.symbol]?.last : undefined);
    if (px) {
      const rec = settleBinary(draft, b.id, px, now);
      events.push(binaryEvent(rec.payout, rec.amount, rec.detail));
    } else if (!pendingBinary.has(b.id)) settleLate(b.id, b.symbol, b.expiresAt);
  }
}

function binaryEvent(payout: number, amount: number, detail: string): GameEvent {
  if (payout > amount) return { kind: 'success', text: `바이너리 적중 +${fmtUsd(payout)} · ${detail}` };
  if (payout === amount) return { kind: 'info', text: `바이너리 무승부 · ${detail}` };
  return { kind: 'warn', text: `바이너리 실패 · ${detail}` };
}

/** 만기 시점에 앱이 꺼져 있었다면 체결 기록으로 만기 가격을 찾아 정산 */
async function settleLate(id: string, symbol: string, at: number) {
  pendingBinary.add(id);
  try {
    const price = await fetchPriceAt(symbol, at);
    if (price) {
      const rec = act((s) => settleBinary(s, id, price, Date.now()), true);
      if (rec) toast(binaryEvent(rec.payout, rec.amount, rec.detail));
    }
  } catch (e) {
    console.warn('binary settle failed', e);
  } finally {
    setTimeout(() => pendingBinary.delete(id), 10_000);
  }
}

function tick() {
  const s = game.get();
  const now = Date.now();
  const hasTrading = Object.keys(s.positions).length || s.orders.length || s.nextBoxAt !== null;
  const hasCasino = !!s.active.crash || s.binary.length > 0;
  if (!catchingUp) localStorage.setItem(SEEN_KEY, String(now));
  if (!hasTrading && !hasCasino) return;
  const draft = structuredClone(s);
  const events: GameEvent[] = [];
  if (!catchingUp && hasTrading) {
    events.push(...processPrices(draft, getPrices(), now));
    processTime(draft, now);
  }
  if (hasCasino) tickCasino(draft, now, events);
  const mb = settleCents(draft, now);
  if (mb) events.push(mb);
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
    const mb = settleCents(draft, Date.now());
    if (mb) events.push(mb);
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
  setInterval(tick, 250);
}

export async function resetGame() {
  game.set(newGame(Date.now(), draftFair()));
  save();
  await ensureFair();
}

export function exportSave(): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(game.get()))));
}
