/**
 * 시간이 흐르며 서버가 스스로 처리하는 일. 유저가 접속해 있지 않아도 알람으로 실행된다.
 * - 상자 충전 · 크래시 자동 캐시아웃/폭발 · 바이너리 만기 정산
 * - 선물: 지정가 체결 · TP/SL · 청산 (마지막 확인 이후의 체결 기록/1분봉을 재생)
 */
import * as G from '../../src/engine/game';
import { resolveCrash, settleBinary } from '../../src/casino/engine';
import { crashTimeFor } from '../../src/casino/games';
import type { GameEvent, GameState } from '../../src/engine/types';
import type { Market } from './market';

const fmt = (n: number) => (Math.floor(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 접속 중일 때 선물 가격 확인 주기 / 접속 안 할 때 */
export const WATCH_ONLINE = 2_000;
export const WATCH_OFFLINE = 30_000;
/** 바이너리 만기 후 체결 기록이 거래소에 쌓일 여유 */
const BINARY_GRACE = 800;

/** 동기 처리만 (가격 필요 없음) */
export function advanceSync(s: GameState, now: number, events: GameEvent[]) {
  G.processTime(s, now);
  const done = resolveCrash(s, now);
  if (done && done.payout > 0) events.push({ kind: 'success', text: `크래시 자동 캐시아웃 ${done.multiplier.toFixed(2)}x · +${fmt(done.payout)}` });
}

function binaryEvent(payout: number, amount: number, detail: string): GameEvent {
  if (payout > amount) return { kind: 'success', text: `바이너리 적중 +${fmt(payout)} · ${detail}` };
  if (payout === amount) return { kind: 'info', text: `바이너리 무승부 · ${detail}` };
  return { kind: 'warn', text: `바이너리 실패 · ${detail}` };
}

export async function advanceBinary(s: GameState, now: number, mk: Market, events: GameEvent[]) {
  const due = s.binary.filter((b) => now >= b.expiresAt + BINARY_GRACE);
  await Promise.all(
    due.map(async (b) => {
      try {
        const px = await mk.priceAt(b.symbol, b.expiresAt);
        if (!px) return;
        const rec = settleBinary(s, b.id, px, now);
        events.push(binaryEvent(rec.payout, rec.amount, rec.detail));
      } catch (e) {
        console.warn('binary settle failed', b.symbol, e);
      }
    }),
  );
}

/** 선물: lastSeen 이후 가격 구간을 처리 */
export async function advanceFutures(s: GameState, now: number, mk: Market, events: GameEvent[]) {
  const symbols = [...new Set([...Object.keys(s.positions), ...s.orders.map((o) => o.symbol)])];
  const since = Math.max(s.lastSeen || now, now - 6 * 3600_000);
  if (!symbols.length) {
    s.lastSeen = now;
    return;
  }
  let ok = true;
  for (const sym of symbols) {
    try {
      if (now - since <= 60_000) {
        // 짧은 구간: 실제 체결 기록으로 고/저를 구하고, 마크 가격은 현재 베이시스로 보정
        const [trades, mark, last] = await Promise.all([mk.trades(sym, since, now), mk.mark(sym), mk.price(sym)]);
        if (trades.length >= 1000) throw new Error('too many trades');
        let hi = last;
        let lo = last;
        for (const t of trades) {
          if (t.p > hi) hi = t.p;
          if (t.p < lo) lo = t.p;
        }
        const basis = mark - last;
        G.processSymbol(s, sym, { last, lastHigh: hi, lastLow: lo, markHigh: Math.max(mark, hi + basis), markLow: Math.min(mark, lo + basis) }, now, events);
        continue;
      }
      await replay(s, sym, since, now, mk, events);
    } catch {
      try {
        await replay(s, sym, since, now, mk, events);
      } catch (e) {
        console.warn('futures watch failed', sym, e);
        ok = false;
      }
    }
  }
  if (ok) s.lastSeen = now;
}

/** 1분봉 재생 (오래 비웠을 때) */
async function replay(s: GameState, sym: string, since: number, now: number, mk: Market, events: GameEvent[]) {
  const from = Math.floor(since / 60_000) * 60_000;
  const [last, mark] = await Promise.all([mk.range(sym, from, false), mk.range(sym, from, true)]);
  const markByT = new Map(mark.map((c) => [c.time, c]));
  for (const c of last) {
    const m = markByT.get(c.time);
    G.processSymbol(s, sym, { last: c.close, lastHigh: c.high, lastLow: c.low, markHigh: m?.high ?? c.high, markLow: m?.low ?? c.low }, Math.min(now, c.time * 1000 + 59_999), events);
  }
}

export const hasFutures = (s: GameState) => Object.keys(s.positions).length > 0 || s.orders.length > 0;

/** 다음에 깨어나야 할 시각 */
export function nextWake(s: GameState, now: number, online: boolean): number | null {
  let t = Infinity;
  const g = s.active.crash;
  if (g) {
    const target = g.autoCashout && g.autoCashout <= g.crashPoint ? g.autoCashout : g.crashPoint;
    t = Math.min(t, g.startAt + crashTimeFor(target) + 15);
  }
  for (const b of s.binary) t = Math.min(t, b.expiresAt + BINARY_GRACE);
  if (hasFutures(s)) t = Math.min(t, now + (online ? WATCH_ONLINE : WATCH_OFFLINE));
  if (online && s.nextBoxAt !== null) t = Math.min(t, s.nextBoxAt + 50);
  return Number.isFinite(t) ? Math.max(t, now + 20) : null;
}
