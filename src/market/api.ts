// Aster 공개 시장 데이터 (API 키 불필요, CORS 허용)
export const REST = 'https://fapi.asterdex.com';
export const WS = 'wss://fstream.asterdex.com';

export interface SymbolInfo {
  symbol: string;
  base: string;
  quote: string;
  tickSize: number;
  pricePrecision: number;
}

export interface Ticker {
  symbol: string;
  last: number;
  open: number;
  high: number;
  low: number;
  changePct: number;
  quoteVolume: number;
}

export interface Candle {
  time: number; // seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(REST + path);
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
}

function decimals(step: string): number {
  const n = parseFloat(step);
  if (!(n > 0)) return 2;
  return Math.max(0, Math.round(-Math.log10(n)));
}

export async function fetchSymbols(): Promise<SymbolInfo[]> {
  const d = await get<{ symbols: any[] }>('/fapi/v1/exchangeInfo');
  return d.symbols
    .filter((s) => s.status === 'TRADING' && s.contractType === 'PERPETUAL' && s.quoteAsset === 'USDT')
    .map((s) => {
      const pf = s.filters.find((f: any) => f.filterType === 'PRICE_FILTER');
      const tick = pf?.tickSize ?? '0.01';
      return {
        symbol: s.symbol,
        base: s.baseAsset,
        quote: s.quoteAsset,
        tickSize: parseFloat(tick),
        pricePrecision: decimals(tick),
      };
    });
}

export function parseTicker(t: any): Ticker {
  return {
    symbol: t.s ?? t.symbol,
    last: +(t.c ?? t.lastPrice),
    open: +(t.o ?? t.openPrice),
    high: +(t.h ?? t.highPrice),
    low: +(t.l ?? t.lowPrice),
    changePct: +(t.P ?? t.priceChangePercent),
    quoteVolume: +(t.q ?? t.quoteVolume),
  };
}

export async function fetchTickers(): Promise<Ticker[]> {
  const d = await get<any[]>('/fapi/v1/ticker/24hr');
  return d.map(parseTicker);
}

export interface Premium {
  mark: number;
  index: number;
  funding: number;
  nextFunding: number;
}

export async function fetchPremium(): Promise<Record<string, Premium>> {
  const d = await get<any[]>('/fapi/v1/premiumIndex');
  const out: Record<string, Premium> = {};
  for (const x of d)
    out[x.symbol] = { mark: +x.markPrice, index: +x.indexPrice, funding: +x.lastFundingRate, nextFunding: +x.nextFundingTime };
  return out;
}

const toCandle = (k: any[]): Candle => ({
  time: Math.floor(k[0] / 1000),
  open: +k[1],
  high: +k[2],
  low: +k[3],
  close: +k[4],
  volume: +k[5],
});

export async function fetchKlines(symbol: string, interval: string, limit = 500): Promise<Candle[]> {
  const d = await get<any[][]>(`/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`);
  return d.map(toCandle);
}

/** 오프라인 따라잡기용: 시작 시각부터 1분봉 (체결가 / 마크가격) */
export async function fetchRange(symbol: string, startMs: number, mark: boolean, interval: '1m' | '15m' | '1h' | '4h' = '1m'): Promise<Candle[]> {
  const path = mark ? '/fapi/v1/markPriceKlines' : '/fapi/v1/klines';
  const step = { '1m': 60_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000 }[interval];
  const out: Candle[] = [];
  let start = startMs;
  for (let i = 0; i < 6; i++) {
    const d = await get<any[][]>(`${path}?symbol=${symbol}&interval=${interval}&startTime=${start}&limit=1500`);
    if (!d.length) break;
    out.push(...d.map(toCandle));
    if (d.length < 1500) break;
    start = d[d.length - 1][0] + step;
  }
  return out;
}

/** 특정 시각 직전 마지막 체결가 (바이너리 오프라인 정산용) */
export async function fetchPriceAt(symbol: string, t: number): Promise<number | null> {
  const d = await get<{ p: string; T: number }[]>(`/fapi/v1/aggTrades?symbol=${symbol}&startTime=${t - 60_000}&endTime=${t}&limit=1000`);
  if (d.length) return +d[d.length - 1].p;
  const k = await get<any[][]>(`/fapi/v1/klines?symbol=${symbol}&interval=1m&endTime=${t}&limit=1`);
  return k.length ? +k[k.length - 1][4] : null;
}

/** 구간 체결 (바이너리 틱 차트 초기값) */
export async function fetchAggTrades(symbol: string, start: number, end: number): Promise<{ t: number; p: number }[]> {
  const d = await get<{ p: string; T: number }[]>(`/fapi/v1/aggTrades?symbol=${symbol}&startTime=${start}&endTime=${end}&limit=1000`);
  return d.map((x) => ({ t: x.T, p: +x.p }));
}
