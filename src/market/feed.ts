import { createStore } from '../lib/store';
import type { PriceMap } from '../engine/types';
import { WS, fetchAggTrades, fetchKlines, fetchPremium, fetchSymbols, fetchTickers, parseTicker, type Candle, type Premium, type SymbolInfo, type Ticker } from './api';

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

const IV_SEC: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800 };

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
  // 봉 스트림은 갱신이 드문드문이라, 체결마다 현재 봉의 종가·고가·저가를 직접 움직인다
  const span = IV_SEC[interval];
  let cur: Candle | null = null;
  let candleTimer: ReturnType<typeof setTimeout> | undefined;
  const moveCandle = (price: number, ms: number, qty: number) => {
    if (!cur || !span) return;
    const sec = Math.floor(ms / 1000);
    if (sec >= cur.time + span && interval !== '1w') {
      cur = { time: sec - (sec % span), open: price, high: price, low: price, close: price, volume: 0 };
    }
    if (sec < cur.time || sec >= cur.time + span) return;
    cur.close = price;
    if (price > cur.high) cur.high = price;
    if (price < cur.low) cur.low = price;
    cur.volume += qty;
    if (!candleTimer) candleTimer = setTimeout(emitCandle, 80);
  };
  const emitCandle = () => {
    candleTimer = undefined;
    if (cur && detailKey === key) {
      const c = cur;
      klineListeners.forEach((f) => f({ ...c }, interval));
    }
  };
  // Aster 는 체결·봉 스트림이 몇 초씩 비기도 해서, 최우선 호가 중간값(fast, 초당 수 회)으로도
  // 현재가와 현재 봉을 움직인다. (바이너리와 같은 시세원)
  let lastFast = 0;
  const offFast = fast.subscribe(() => {
    const q = fast.get()[symbol];
    if (!q || q.t === lastFast) return;
    lastFast = q.t;
    const prev = lastTrade.get();
    if (!prev || prev.symbol !== symbol || prev.price !== q.p) lastTrade.set({ symbol, price: q.p, up: prev?.symbol === symbol ? q.p >= prev.price : true });
    moveCandle(q.p, q.t, 0);
  });
  const stopWs = connect(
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
        moveCandle(price, d.T, +d.q);
        if (!tradeTimer)
          tradeTimer = setTimeout(() => {
            tradeTimer = undefined;
            tape.set(trades);
          }, 200);
      } else if (d.e === 'kline') {
        const k = d.k;
        const c: Candle = { time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v };
        if (cur && c.time < cur.time) return; // 체결로 이미 다음 봉을 열었으면 늦게 온 이전 봉은 무시
        cur = { ...c };
        klineListeners.forEach((f) => f(c, interval));
      }
    },
  );
  // 봉 스트림이 늦게 오면 cur 가 비어 있으므로 마지막 봉을 한 번 받아 둔다
  fetchKlines(symbol, interval, 2)
    .then((ks) => {
      const k = ks[ks.length - 1];
      if (detailKey === key && k && (!cur || cur.time < k.time)) cur = { ...k };
    })
    .catch(() => {});
  stopDetail = () => {
    stopWs();
    offFast();
    clearTimeout(candleTimer);
  };
}

// ── 빠른 시세 (바이너리) ────────────────────────────────────────────
// 전체 티커·체결 스트림은 BTC도 몇 초에 한 번꼴이라 바이너리 차트가 멈춘 듯 보인다.
// 같은 거래소(Aster)의 최우선 호가 스트림(bookTicker)은 초당 10회 안팎으로 들어오므로
// 매수·매도 최우선 호가의 중간값을 바이너리 현재가·진입가·만기가로 쓴다.

export interface Tick {
  t: number;
  p: number;
}
export interface FastQuote {
  p: number;
  t: number;
  up: boolean;
}

/** 심볼별 최근 중간가 (React 구독용, 100ms로 묶어서 갱신) */
export const fast = createStore<Record<string, FastQuote>>({});

const TICK_GAP = 200; // 버퍼에 남기는 최소 간격(ms)
const TICK_KEEP = 75 * 60_000; // 1시간 창 + 여유
const buffers = new Map<string, Tick[]>();

export function getTicks(symbol: string): Tick[] {
  return buffers.get(symbol) ?? [];
}

function pushTick(symbol: string, t: number, p: number) {
  let buf = buffers.get(symbol);
  if (!buf) buffers.set(symbol, (buf = []));
  const last = buf[buf.length - 1];
  if (last && t < last.t) return;
  if (last && t - last.t < TICK_GAP) last.p = p;
  else buf.push({ t, p });
  if (buf.length > 2000 && buf[0].t < t - TICK_KEEP) {
    const i = buf.findIndex((x) => x.t >= t - TICK_KEEP);
    buf.splice(0, i);
  }
}

/** 신선한(5초 이내) 빠른 시세. 없으면 undefined */
export function getFast(symbol: string, now = Date.now()): number | undefined {
  const q = fast.get()[symbol];
  return q && now - q.t < 5000 ? q.p : undefined;
}

/** t 시각 직전 시세 (maxAge 이내에 기록이 있을 때만) */
export function priceAtFromTicks(symbol: string, t: number, maxAge = 3000): number | undefined {
  const buf = buffers.get(symbol);
  if (!buf) return undefined;
  for (let i = buf.length - 1; i >= 0; i--) {
    if (buf[i].t <= t) return t - buf[i].t <= maxAge ? buf[i].p : undefined;
  }
  return undefined;
}

const seeded = new Set<string>();
/** 처음 보는 심볼은 최근 1분봉 종가 + 5분 체결로 선을 미리 채운다 */
async function seed(symbol: string) {
  if (seeded.has(symbol)) return;
  seeded.add(symbol);
  try {
    const now = Date.now();
    const [kl, trades] = await Promise.all([
      fetchKlines(symbol, '1m', 80),
      fetchAggTrades(symbol, now - 5 * 60_000, now),
    ]);
    const old: Tick[] = [];
    const firstTrade = trades[0]?.t ?? now;
    for (const k of kl) {
      const t = k.time * 1000 + 59_999;
      if (t < firstTrade && t < now) old.push({ t, p: k.close });
    }
    for (const x of trades) {
      const last = old[old.length - 1];
      if (last && x.t - last.t < TICK_GAP) last.p = x.p;
      else old.push({ t: x.t, p: x.p });
    }
    const live = buffers.get(symbol) ?? [];
    const start = live[0]?.t ?? Infinity;
    buffers.set(symbol, [...old.filter((x) => x.t < start), ...live]);
  } catch {
    seeded.delete(symbol);
  }
}

let stopFast: (() => void) | null = null;
let fastKey = '';

/** 빠른 시세를 받을 심볼 목록 지정 (선택 심볼 + 진행 중 바이너리 심볼) */
export function watchFast(symbols: string[]) {
  const list = [...new Set(symbols.filter(Boolean))].sort();
  const key = list.join(',');
  if (key === fastKey) return;
  fastKey = key;
  stopFast?.();
  stopFast = null;
  if (!list.length) return;
  list.forEach(seed);
  let pending: Record<string, FastQuote> = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    const p = pending;
    pending = {};
    fast.set((f) => ({ ...f, ...p }));
  };
  stopFast = connect(`${WS}/stream?streams=${list.map((s) => s.toLowerCase() + '@bookTicker').join('/')}`, (msg) => {
    const d = msg.data;
    if (!d || !d.s || !d.b) return;
    const bid = +d.b;
    const ask = +d.a;
    if (!(bid > 0 && ask > 0)) return;
    const p = (bid + ask) / 2;
    const t = Date.now();
    const prev = pending[d.s] ?? fast.get()[d.s];
    if (prev && prev.p === p) {
      pushTick(d.s, t, p);
      return;
    }
    pushTick(d.s, t, p);
    pending[d.s] = { p, t, up: prev ? p >= prev.p : true };
    if (!timer) timer = setTimeout(flush, 100);
  });
}
