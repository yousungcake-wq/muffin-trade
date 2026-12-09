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

const DOWN = '시세를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';

/** 거래소 호출. 한 번 다시 시도하고, 그래도 안 되면 사용자에게 보여 줄 오류로 바꾼다 (500 대신) */
async function getJson<T>(path: string): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(REST + path);
      if (r.ok) return (await r.json()) as T;
      // 4xx 는 다시 해도 같다 (없는 종목 등)
      if (r.status >= 400 && r.status < 500) throw new GameError('거래할 수 없는 종목이에요.');
      throw new Error(`${r.status} ${path}`);
    } catch (e) {
      if (e instanceof GameError) throw e;
      if (i >= 1) {
        console.error('market', path, e);
        throw new GameError(DOWN);
      }
    }
  }
}

/** 상장(거래 중) 종목 목록. isolate 안에서 10분 캐시, 실패하면 이전 목록을 쓴다 */
let listedAt = 0;
let listedSet: Set<string> | null = null;
let listedLoad: Promise<Set<string>> | null = null;
async function listedSymbols(): Promise<Set<string>> {
  const now = Date.now();
  if (listedSet && now - listedAt < 10 * 60_000) return listedSet;
  listedLoad ??= getJson<{ symbols: { symbol: string; status: string; contractType: string; quoteAsset: string }[] }>('/fapi/v1/exchangeInfo')
    .then((d) => {
      listedSet = new Set(d.symbols.filter((s) => s.status === 'TRADING' && s.contractType === 'PERPETUAL' && s.quoteAsset === 'USDT').map((s) => s.symbol));
      listedAt = Date.now();
      return listedSet;
    })
    .catch((e) => {
      if (listedSet) return listedSet;
      throw e;
    })
    .finally(() => (listedLoad = null));
  return listedLoad;
}

export interface Market {
  /** 최우선 호가 중간값 (시장가 체결 · 바이너리 행사가) */
  price(symbol: string): Promise<number>;
  /** 마크 가격 (청산 판정) */
  mark(symbol: string): Promise<number>;
  priceAt(symbol: string, t: number): Promise<number | null>;
  /** 지금 거래 중인 종목인지 */
  listed(symbol: string): Promise<boolean>;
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
  listed: async (symbol) => (await listedSymbols()).has(symbol),
  range: fetchRange,
  trades: fetchAggTrades,
};
