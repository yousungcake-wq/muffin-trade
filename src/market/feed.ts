import { createStore } from '../lib/store';
import type { PriceMap } from '../engine/types';
import { WS, fetchPremium, fetchSymbols, fetchTickers, parseTicker, type Candle, type Premium, type SymbolInfo, type Ticker } from './api';

export interface MarketState {
  ready: boolean;
  error: string | null;
  connected: boolean;
  symbols: Record<string, SymbolInfo>;
  /** 거래대금 순 정렬된 심볼 목록 */
  list: string[];
  tickers: Record<string, Ticker>;
  marks: Record<string, number>;
  /** 인덱스·펀딩 (표시용, 펀딩비는 게임에서 부과하지 않음) */
  premium: Record<string, Premium>;
  /** 마지막 메시지 지연(ms) */
  latency: number | null;
  /** 가격이 바뀔 때마다 증가 (구독 트리거용) */
  rev: number;
}

export const market = createStore<MarketState>({
  ready: false,
  error: null,
  connected: false,
  symbols: {},
  list: [],
  tickers: {},
  marks: {},
  premium: {},
  latency: null,
  rev: 0,
});

export function getPrices(): PriceMap {
  const m = market.get();
  const out: PriceMap = {};
  for (const sym in m.tickers) out[sym] = { last: m.tickers[sym].last, mark: m.marks[sym] };
  for (const sym in m.marks) if (!out[sym]) out[sym] = { mark: m.marks[sym] };
  return out;
}

type Listener = () => void;
const priceListeners = new Set<Listener>();
/** 전체 가격 갱신(약 1초 주기) 후 호출 */
export function onPrices(fn: Listener) {
  priceListeners.add(fn);
  return () => priceListeners.delete(fn);
}

function connect(url: string, onMsg: (d: any) => void, onState?: (open: boolean) => void) {
  let ws: WebSocket | null = null;
  let closed = false;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    if (closed) return;
    ws = new WebSocket(url);
    ws.onopen = () => {
      retry = 0;
      onState?.(true);
    };
    ws.onmessage = (e) => {
      try {
        onMsg(JSON.parse(e.data));
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => {
      onState?.(false);
      if (closed) return;
      timer = setTimeout(open, Math.min(15_000, 1000 * 2 ** retry++));
    };
    ws.onerror = () => ws?.close();
  };
  open();
  return () => {
    closed = true;
    clearTimeout(timer);
    ws?.close();
  };
}

let started = false;
export async function startMarket() {
  if (started) return;
  started = true;
  try {
    const [syms, tickers, premium] = await Promise.all([fetchSymbols(), fetchTickers(), fetchPremium()]);
    const marks: Record<string, number> = {};
    for (const k in premium) marks[k] = premium[k].mark;
    const symbols: Record<string, SymbolInfo> = {};
    for (const s of syms) symbols[s.symbol] = s;
    const tmap: Record<string, Ticker> = {};
    for (const t of tickers) if (symbols[t.symbol]) tmap[t.symbol] = t;
    const list = Object.keys(symbols).sort((a, b) => (tmap[b]?.quoteVolume ?? 0) - (tmap[a]?.quoteVolume ?? 0));
    market.set((m) => ({ ...m, ready: true, symbols, tickers: tmap, marks, premium, list, rev: m.rev + 1 }));
    priceListeners.forEach((f) => f());
  } catch (e) {
    market.set((m) => ({ ...m, error: '시세 서버에 연결할 수 없습니다. 잠시 후 새로고침하세요.' }));
    started = false;
    return;
  }

  let pendingT: Record<string, Ticker> = {};
  let pendingM: Record<string, number> = {};
  let pendingP: Record<string, Premium> = {};
  let latency: number | null = null;
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    flushTimer = undefined;
    const t = pendingT;
    const mk = pendingM;
    const pr = pendingP;
    pendingT = {};
    pendingM = {};
    pendingP = {};
    market.set((m) => ({
      ...m,
      tickers: { ...m.tickers, ...t },
      marks: { ...m.marks, ...mk },
      premium: { ...m.premium, ...pr },
      latency,
      rev: m.rev + 1,
    }));
    priceListeners.forEach((f) => f());
  };
  const schedule = () => {
    if (!flushTimer) flushTimer = setTimeout(flush, 150);
  };

  connect(
    `${WS}/stream?streams=!ticker@arr/!markPrice@arr@1s`,
    (msg) => {
      const d = msg.data;
      if (!Array.isArray(d)) return;
      if (msg.stream === '!ticker@arr') {
        for (const x of d) if (market.get().symbols[x.s]) pendingT[x.s] = parseTicker(x);
      } else {
        for (const x of d) {
          pendingM[x.s] = +x.p;
          pendingP[x.s] = { mark: +x.p, index: +x.i, funding: +x.r, nextFunding: +x.T };
        }
        if (d[0]?.E) latency = Math.max(1, Date.now() - d[0].E);
      }
      schedule();
    },
    (open) => market.set((m) => ({ ...m, connected: open })),
  );
}

// ── 선택 심볼 상세 스트림 (호가, 체결, 캔들) ───────────────────────────

export interface BookState {
  symbol: string;
  bids: [number, number][];
  asks: [number, number][];
}
export interface TradeTick {
  id: number;
  price: number;
  qty: number;
  time: number;
  buyerMaker: boolean;
}

export const book = createStore<BookState>({ symbol: '', bids: [], asks: [] });
export const tape = createStore<TradeTick[]>([]);
export const lastTrade = createStore<{ symbol: string; price: number; up: boolean } | null>(null);

const klineListeners = new Set<(c: Candle, interval: string) => void>();
export function onKline(fn: (c: Candle, interval: string) => void) {
  klineListeners.add(fn);
  return () => klineListeners.delete(fn);
}

let stopDetail: (() => void) | null = null;
let detailKey = '';

export function watchSymbol(symbol: string, interval: string) {
  const key = symbol + '|' + interval;
  if (key === detailKey) return;
  detailKey = key;
  stopDetail?.();
  const sym = symbol.toLowerCase();
  if (book.get().symbol !== symbol) {
    book.set({ symbol, bids: [], asks: [] });
    tape.set([]);
    lastTrade.set(null);
  }
  let trades: TradeTick[] = tape.get();
  let tradeTimer: ReturnType<typeof setTimeout> | undefined;
  stopDetail = connect(
    `${WS}/stream?streams=${sym}@depth20@100ms/${sym}@aggTrade/${sym}@kline_${interval}`,
    (msg) => {
      const d = msg.data;
      if (!d) return;
      if (d.e === 'depthUpdate') {
        book.set({
          symbol,
          bids: d.b.map((x: string[]) => [+x[0], +x[1]]),
          asks: d.a.map((x: string[]) => [+x[0], +x[1]]),
        });
      } else if (d.e === 'aggTrade') {
        const price = +d.p;
        const prev = lastTrade.get();
        lastTrade.set({ symbol, price, up: prev ? price >= prev.price : true });
        trades = [{ id: d.a, price, qty: +d.q, time: d.T, buyerMaker: d.m }, ...trades].slice(0, 40);
        if (!tradeTimer)
          tradeTimer = setTimeout(() => {
            tradeTimer = undefined;
            tape.set(trades);
          }, 200);
      } else if (d.e === 'kline') {
        const k = d.k;
        const c: Candle = { time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v };
        klineListeners.forEach((f) => f(c, interval));
      }
    },
  );
}
