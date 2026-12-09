/**
 * 시간이 흐르며 처리할 일. 무료 한도(DO 실행 시간)를 아끼려고 서버는 혼자 깨어 있지 않는다:
 * 접속할 때·요청이 올 때·클라이언트가 'tick' 을 보낼 때 그동안의 일을 한꺼번에 따라잡는다.
 * - 상자 충전 · 크래시 자동 캐시아웃/폭발 · 바이너리 만기 정산
 * - 선물: 지정가 체결 · TP/SL · 청산 (마지막 확인 이후의 체결 기록/캔들 고·저를 재생 — 결과는 계속 지켜본 것과 같다)
 * 서버 타이머는 진행 중인 크래시 판(길어야 몇 분)에만 쓴다.
 */
import * as G from '../../src/engine/game';
import { resolveCrash, settleBinary } from '../../src/casino/engine';
import { crashTimeFor } from '../../src/casino/games';
import type { GameEvent, GameState } from '../../src/engine/types';
import type { Market } from './market';

const fmt = (n: number) => (Math.floor(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
  // 오래 비웠어도 전부 따라잡는다 (최대 60일)
  const since = Math.max(s.lastSeen || now, now - 60 * 86_400_000);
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
        G.processSymbol(s, sym, { last, lastHigh: hi, lastLow: lo, markHigh: Math.max(mark, hi + basis), markLow: Math.min(mark, lo + basis) }, now, events, since);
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

/** 캔들 재생 (오래 비웠을 때). 구간이 길면 큰 캔들로 — 고·저로 판정하니 체결 여부는 같고 시각만 거칠어진다 */
async function replay(s: GameState, sym: string, since: number, now: number, mk: Market, events: GameEvent[]) {
  const gap = now - since;
  const interval = gap <= 6 * 86_400_000 ? '1m' : gap <= 60 * 86_400_000 ? '1h' : '4h';
  const step = { '1m': 60_000, '1h': 3_600_000, '4h': 14_400_000 }[interval];
  const from = Math.floor(since / step) * step;
  const [last, mark] = await Promise.all([mk.range(sym, from, false, interval), mk.range(sym, from, true, interval)]);
  const markByT = new Map(mark.map((c) => [c.time, c]));
  for (const c of last) {
    const m = markByT.get(c.time);
    G.processSymbol(s, sym, { last: c.close, lastHigh: c.high, lastLow: c.low, markHigh: m?.high ?? c.high, markLow: m?.low ?? c.low }, Math.min(now, c.time * 1000 + step - 1), events, c.time * 1000);
  }
}

export const hasFutures = (s: GameState) => Object.keys(s.positions).length > 0 || s.orders.length > 0;

/** 서버 타이머가 필요한 때: 접속 중에 크래시 판이 끝나는 시각만 (나머지는 클라이언트가 tick 을 보낸다) */
export function crashWake(s: GameState, now: number): number | null {
  const g = s.active.crash;
  if (!g) return null;
  const target = g.autoCashout && g.autoCashout <= g.crashPoint ? g.autoCashout : g.crashPoint;
  return Math.max(g.startAt + crashTimeFor(target) + 15, now + 20);
}
