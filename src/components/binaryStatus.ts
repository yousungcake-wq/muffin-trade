import { getFast, market } from '../market/feed';
import type { BinaryPosition } from '../engine/types';

/** 바이너리 현재가: 최우선 호가 중간값, 없으면 최종 체결가 */
export function currentPrice(symbol: string): number | undefined {
  return getFast(symbol) ?? market.get().tickers[symbol]?.last;
}

export type BinaryStatus = 'win' | 'lose' | 'tie' | null;

export function binaryStatus(b: BinaryPosition, price = currentPrice(b.symbol)): BinaryStatus {
  if (price === undefined) return null;
  if (price === b.strike) return 'tie';
  return (b.direction === 'up' ? price > b.strike : price < b.strike) ? 'win' : 'lose';
}

/** 남은 시간 0:42 / 12:03 / 1:02:03 */
export function fmtLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
