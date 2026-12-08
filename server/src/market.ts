/**
 * 서버가 직접 받는 시세. 클라이언트가 보낸 가격은 절대 쓰지 않는다.
 * 같은 isolate 안에서는 짧게 캐시해 여러 유저가 같은 요청을 반복하지 않게 한다.
 */
import { REST, fetchAggTrades, fetchPriceAt, fetchRange } from '../../src/market/api';
import { GameError } from '../../src/engine/game';

const SYMBOL_RE = /^[A-Z0-9]{1,20}USDT$/;
export function checkSymbol(v: unknown): string {
  if (typeof v !== 'string' || !SYMBOL_RE.test(v)) throw new GameError('종목을 확인해 주세요.');
  return v;
}

const cache = new Map<string, { at: number; p: Promise<number> }>();
function cached(key: string, ttl: number, load: () => Promise<number>): Promise<number> {
  const now = Date.now();
  const c = cache.get(key);
  if (c && now - c.at < ttl) return c.p;
  const p = load();
  cache.set(key, { at: now, p });
  p.catch(() => cache.delete(key));
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return p;
}

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(REST + path);
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
}

export interface Market {
  /** 최우선 호가 중간값 (시장가 체결 · 바이너리 행사가) */
  price(symbol: string): Promise<number>;
  /** 마크 가격 (청산 판정) */
  mark(symbol: string): Promise<number>;
  priceAt(symbol: string, t: number): Promise<number | null>;
  range: typeof fetchRange;
  trades: typeof fetchAggTrades;
}

export const market: Market = {
  price: (symbol) =>
    cached('p:' + symbol, 400, async () => {
      const d = await getJson<{ bidPrice: string; askPrice: string }>(`/fapi/v1/ticker/bookTicker?symbol=${checkSymbol(symbol)}`);
      const dec = (d.bidPrice.split('.')[1] ?? '').replace(/0+$/, '').length;
      const mid = +((+d.bidPrice + +d.askPrice) / 2).toFixed(Math.min(12, dec + 1));
      if (!(mid > 0)) throw new GameError('가격 정보를 받지 못했어요.');
      return mid;
    }),
  mark: (symbol) =>
    cached('m:' + symbol, 1000, async () => {
      const d = await getJson<{ markPrice: string }>(`/fapi/v1/premiumIndex?symbol=${checkSymbol(symbol)}`);
      const m = +d.markPrice;
      if (!(m > 0)) throw new GameError('가격 정보를 받지 못했어요.');
      return m;
    }),
  priceAt: fetchPriceAt,
  range: fetchRange,
  trades: fetchAggTrades,
};
