/**
 * MuffinX 게임 엔진 — 순수 함수 모음.
 * 모든 함수는 state 를 직접 변경(mutate)합니다. 스토어에서 복제본을 넘겨 사용하세요.
 * 규칙 위반은 GameError(한국어 메시지)로 던집니다.
 */
import {
  BANKRUPT_THRESHOLD,
  BOX_RECHARGE,
  BOX_SLOTS,
  BOX_START,
  BOX_DAILY,
  MONEY_BOX_GOAL,
  MONEY_BOX_BONUS,
  BOX_TABLE,
  DAILY_REWARD,
  LEVERAGE_BRACKETS,
  MAX_LEVERAGE,
  MAX_LEVERAGE_KEYS,
  MAX_ORDERS,
  MAX_SYMBOLS,
  MIN_NOTIONAL,
  MARGIN_FEE_RATE,
  INVITE_REWARD,
} from './config';
import { levelBoxPrize, levelBoxValue, levelOf, XP_PER_FEE } from './level';
import type { BetRecord, GameEvent, GameState, LedgerKind, Order, Position, PriceMap, Side, TradeAction } from './types';
import { dayKey, nextDayStart } from '../lib/time';
import { pickWeighted, uid } from '../lib/rng';
import { ATTEND_GOLD, giftAttendance } from '../farm/farm';

export class GameError extends Error {}

const EPS = 1e-9;
const MAX_TRADES = 300;
const MAX_LEDGER = 300;

export function newGame(now: number, fair: GameState['fair']): GameState {
  return {
    version: 2,
    createdAt: now,
    balance: 0,
    positions: {},
    orders: [],
    leverage: {},
    lastAttendDay: null,
    boxes: BOX_START,
    nextBoxAt: BOX_START < BOX_SLOTS ? now + BOX_RECHARGE : null,
    trades: [],
    ledger: [],
    bets: [],
    fair,
    active: {},
    binary: [],
    lastSeen: now,
    stats: { realized: 0, liquidations: 0, boxesOpened: 0, bestTrade: 0, wagered: 0, betCount: 0, betProfit: 0, bestMultiplier: 0 },
  };
}

// ── 계산 헬퍼 ──────────────────────────────────────────────────

/** 해당 레버리지에서 쓸 수 있는 최대 증거금 */
export function maxMarginFor(leverage: number): number {
  for (const b of LEVERAGE_BRACKETS) if (leverage <= b.maxLev) return b.maxMargin;
  return 0;
}

/** 해당 레버리지에서 잡을 수 있는 최대 명목가 (= 최대 증거금 × 레버리지) */
export function maxNotionalFor(leverage: number): number {
  return maxMarginFor(leverage) * leverage;
}

/** 해당 명목가에서 허용되는 최대 레버리지 */
export function maxLeverageFor(notional: number): number {
  let best = 1;
  for (const b of LEVERAGE_BRACKETS) if (notional <= b.maxMargin * b.maxLev) best = Math.max(best, b.maxLev);
  return Math.min(best, MAX_LEVERAGE);
}

/** 청산가: 증거금이 정확히 0 이 되는 가격 (유지증거금·수수료 없음) */
export function liqPrice(p: Pick<Position, 'side' | 'entry' | 'leverage'>): number {
  return p.side === 'long' ? p.entry * (1 - 1 / p.leverage) : p.entry * (1 + 1 / p.leverage);
}

export function pnlOf(p: Pick<Position, 'side' | 'entry' | 'qty'>, price: number): number {
  return (price - p.entry) * p.qty * (p.side === 'long' ? 1 : -1);
}

/** 가격이 청산가를 "넘었는지" (같으면 청산 아님) */
export function crossedLiq(p: Position, mark: number): boolean {
  const lp = liqPrice(p);
  return p.side === 'long' ? mark < lp : mark > lp;
}

export function lockedInOrders(s: GameState): number {
  return s.orders.reduce((a, o) => a + o.margin, 0);
}

export function lockedInPositions(s: GameState): number {
  return Object.values(s.positions).reduce((a, p) => a + p.margin, 0);
}

export function equityOf(s: GameState, prices: PriceMap): number {
  let e = s.balance + lockedInOrders(s) + inPlay(s);
  for (const p of Object.values(s.positions)) {
    const mk = prices[p.symbol]?.mark ?? prices[p.symbol]?.last ?? p.entry;
    e += Math.max(0, p.margin + pnlOf(p, mk));
  }
  return e;
}

export function inPlay(s: GameState): number {
  const a = s.active;
  // 진행 중인 모든 게임의 판돈 (지뢰·하이로·크래시·치킨·바이퍼·풍선·DEADLOCK …)
  const games = Object.values(a).reduce((x, g) => x + ((g as { amount?: number } | undefined)?.amount ?? 0), 0);
  // 블랙잭은 스플릿 · 더블로 늘어난 몫까지
  const bj = a.blackjack ? a.blackjack.hands.reduce((x, h) => x + h.amount, 0) - a.blackjack.amount : 0;
  return games + bj + s.binary.reduce((x, b) => x + b.amount, 0);
}

export function isBankrupt(s: GameState): boolean {
  return Object.keys(s.positions).length === 0 && inPlay(s) === 0 && s.balance + lockedInOrders(s) <= BANKRUPT_THRESHOLD;
}

// ── 기록 ──────────────────────────────────────────────────────

export function ledger(s: GameState, now: number, kind: LedgerKind, amount: number, note: string) {
  s.ledger.unshift({ id: uid(), time: now, kind, amount, note });
  if (s.ledger.length > MAX_LEDGER) s.ledger.length = MAX_LEDGER;
}

/**
 * 청산: 청산가에 전량 종료 (손실 = 증거금 전부). 포지션이 없으면 null.
 * 앱이 실시간 시세로 청산가를 넘은 걸 보면 바로 요청한다 — 본인에게 불리하기만 한 요청이라 서버는 따로 검증하지 않는다.
 */
export function liquidate(s: GameState, symbol: string, now: number): GameEvent | null {
  const p = s.positions[symbol];
  if (!p) return null;
  const lp = liqPrice(p);
  realize(s, now, symbol, p.qty, lp, 'liquidation');
  s.stats.liquidations++;
  return { kind: 'danger', text: `${symbol} ${p.side === 'long' ? '롱' : '숏'} 포지션이 청산됐어요 (${lp.toPrecision(6)})` };
}

/** 관리자 잔고 조정. 잔고가 0 아래로 내려가지는 않는다. 실제로 바뀐 금액을 돌려준다 */
export function adminAdjust(s: GameState, delta: number, note: string, now: number): number {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.01) throw new GameError('조정할 금액을 확인해 주세요.');
  const amt = Math.round(Math.max(delta, -s.balance) * 100) / 100;
  s.balance = Math.round((s.balance + amt) * 100) / 100;
  ledger(s, now, 'admin', amt, note || '관리자 조정');
  return amt;
}

function record(
  s: GameState,
  now: number,
  p: { symbol: string; side: Side; leverage: number },
  action: TradeAction,
  qty: number,
  price: number,
  pnl = 0,
  fee = 0,
) {
  s.trades.unshift({ id: uid(), time: now, symbol: p.symbol, side: p.side, action, qty, price, pnl, leverage: p.leverage, ...(fee > 0 ? { fee } : {}) });
  if (s.trades.length > MAX_TRADES) s.trades.length = MAX_TRADES;
}

// ── 레버리지 ──────────────────────────────────────────────────

export function getLeverage(s: GameState, symbol: string, fallback: number): number {
  return s.positions[symbol]?.leverage ?? s.leverage[symbol] ?? fallback;
}

export function setLeverage(s: GameState, symbol: string, lev: number) {
  lev = Math.round(lev);
  if (lev < 1 || lev > MAX_LEVERAGE) throw new GameError(`레버리지는 1~${MAX_LEVERAGE}배 입니다.`);
  if (s.positions[symbol]) throw new GameError('포지션이 열려 있는 동안에는 레버리지를 바꿀 수 없어요.');
  if (s.orders.some((o) => o.symbol === symbol && !o.reduceOnly))
    throw new GameError('대기 중인 주문을 먼저 취소해 주세요.');
  s.leverage[symbol] = lev;
  pruneLeverage(s, symbol);
}

/** 레버리지 설정은 최대 MAX_LEVERAGE_KEYS 개만 기억한다. 포지션 · 주문이 없는 오래된 것부터 지운다 */
export function pruneLeverage(s: GameState, keep?: string) {
  const keys = Object.keys(s.leverage);
  let extra = keys.length - MAX_LEVERAGE_KEYS;
  for (const k of keys) {
    if (extra <= 0) break;
    if (k === keep || s.positions[k] || s.orders.some((o) => o.symbol === k)) continue;
    delete s.leverage[k];
    extra--;
  }
}

// ── 체결 ──────────────────────────────────────────────────────

/** 포지션 일부/전체 청산. 실현손익을 잔고에 반영합니다. */
function realize(s: GameState, now: number, symbol: string, qty: number, price: number, action: TradeAction): number {
  const p = s.positions[symbol];
  if (!p) return 0;
  qty = Math.min(qty, p.qty);
  const frac = qty / p.qty;
  const marginPart = p.margin * frac;
  let pnl = pnlOf(p, price) * frac;
  // 격리 증거금: 손실은 증거금을 넘을 수 없음
  if (pnl < -marginPart) pnl = -marginPart;
  // 마진 피: 종료(close · tp · sl)에만, 청산에는 없음. 돌려받을 돈을 넘지 않게
  const fee = action === 'liquidation' ? 0 : Math.min(Math.max(0, marginPart + pnl), Math.round(marginPart * p.leverage * MARGIN_FEE_RATE * 1e8) / 1e8);
  s.balance += marginPart + pnl - fee;
  s.stats.realized += pnl - fee;
  if (pnl > s.stats.bestTrade) s.stats.bestTrade = pnl;
  record(s, now, p, action, qty, price, pnl, fee);
  if (fee > 0) addXp(s, 'futures', fee * XP_PER_FEE, now);
  if (qty >= p.qty - EPS) {
    delete s.positions[symbol];
    // 남은 reduce-only 주문 정리
    s.orders = s.orders.filter((o) => !(o.symbol === symbol && o.reduceOnly));
  } else {
    p.qty -= qty;
    p.margin -= marginPart;
  }
  return pnl;
}

interface FillArgs {
  symbol: string;
  side: Side;
  qty: number;
  price: number;
  leverage: number;
  reduceOnly: boolean;
  /** 지정가 주문에서 미리 묶어 둔 증거금 */
  prepaid?: number;
}

/** 검증만 수행 (state 변경 없음). 신규 진입분 증거금을 반환 */
function validateFill(s: GameState, a: FillArgs): number {
  if (!(a.qty > 0) || !(a.price > 0)) throw new GameError('수량을 입력해 주세요.');
  const p = s.positions[a.symbol];
  let openQty = a.qty;
  if (p && p.side !== a.side) openQty = Math.max(0, a.qty - p.qty);
  if (a.reduceOnly) {
    if (!p || p.side === a.side) throw new GameError('줄일 포지션이 없어요 (Reduce-Only).');
    return 0;
  }
  if (openQty <= EPS) return 0;
  const notional = openQty * a.price;
  const lev = p && p.side === a.side ? p.leverage : a.leverage;
  const totalNotional = notional + (p && p.side === a.side ? p.qty * p.entry : 0);
  const cap = maxNotionalFor(lev);
  if (totalNotional > cap + EPS)
    throw new GameError(`${lev}배에서는 증거금 ${maxMarginFor(lev).toLocaleString()} USDT까지 쓸 수 있어요. 레버리지를 낮춰 주세요.`);
  const margin = notional / lev;
  const available = s.balance + (a.prepaid ?? 0);
  // 반대 포지션을 닫으며 돌려받는 증거금도 사용 가능하게 고려
  const freed = p && p.side !== a.side ? p.margin + Math.max(-p.margin, pnlOf(p, a.price)) : 0;
  if (margin > available + freed + EPS) throw new GameError('잔고가 부족해요.');
  return margin;
}

function fill(s: GameState, now: number, a: FillArgs) {
  validateFill(s, a);
  let prepaid = a.prepaid ?? 0;
  let remaining = a.qty;
  const p = s.positions[a.symbol];
  if (p && p.side !== a.side) {
    const closeQty = Math.min(remaining, p.qty);
    realize(s, now, a.symbol, closeQty, a.price, 'close');
    remaining -= closeQty;
  }
  if (a.reduceOnly) remaining = 0;
  // 지정가 증거금은 일단 잔고로 돌려놓고 새로 차감 (단순화)
  s.balance += prepaid;
  prepaid = 0;
  if (remaining <= EPS) return;
  const cur = s.positions[a.symbol];
  if (cur) {
    // 같은 방향 추가 진입
    const margin = (remaining * a.price) / cur.leverage;
    if (margin > s.balance + EPS) throw new GameError('잔고가 부족해요.');
    const newQty = cur.qty + remaining;
    cur.entry = (cur.entry * cur.qty + a.price * remaining) / newQty;
    cur.qty = newQty;
    cur.margin += margin;
    s.balance -= margin;
    record(s, now, cur, 'add', remaining, a.price);
  } else {
    const margin = (remaining * a.price) / a.leverage;
    if (margin > s.balance + EPS) throw new GameError('잔고가 부족해요.');
    s.balance -= margin;
    const np: Position = {
      symbol: a.symbol,
      side: a.side,
      qty: remaining,
      entry: a.price,
      leverage: a.leverage,
      margin,
      openedAt: now,
    };
    s.positions[a.symbol] = np;
    record(s, now, np, 'open', remaining, a.price);
  }
  if (s.balance < 0 && s.balance > -1e-6) s.balance = 0;
}

export interface OrderInput {
  symbol: string;
  side: Side;
  type: 'market' | 'limit';
  /** 명목가 (USDT) */
  notional: number;
  /** 지정가 */
  price?: number;
  leverage: number;
  reduceOnly?: boolean;
  tp?: number;
  sl?: number;
}

export function placeOrder(s: GameState, input: OrderInput, last: number, now: number): GameEvent {
  const { symbol, side, type, leverage } = input;
  const reduceOnly = !!input.reduceOnly;
  if (!(last > 0)) throw new GameError('가격 정보를 불러오는 중이에요.');
  if (!(input.notional >= MIN_NOTIONAL - EPS)) throw new GameError(`최소 주문 금액은 ${MIN_NOTIONAL} USDT 예요.`);
  const pos = s.positions[symbol];
  if (!reduceOnly && !pos && !s.orders.some((o) => o.symbol === symbol)) {
    const used = new Set([...Object.keys(s.positions), ...s.orders.map((o) => o.symbol)]);
    if (used.size >= MAX_SYMBOLS) throw new GameError(`포지션 · 주문은 ${MAX_SYMBOLS}개 종목까지 동시에 가질 수 있어요.`);
  }
  if (pos && pos.side === side && pos.leverage !== leverage)
    throw new GameError(`이미 ${pos.leverage}배 포지션이 있어요. 같은 레버리지로만 추가할 수 있어요.`);

  const crosses =
    type === 'market' ||
    (input.price !== undefined && (side === 'long' ? input.price >= last : input.price <= last));

  if (crosses) {
    const price = last;
    const qty = input.notional / price;
    fill(s, now, { symbol, side, qty, price, leverage, reduceOnly });
    const np = s.positions[symbol];
    if (np && np.side === side) {
      if (input.tp) np.tp = input.tp;
      if (input.sl) np.sl = input.sl;
    }
    return { kind: 'success', text: `${symbol} ${side === 'long' ? '롱' : '숏'} ${type === 'market' ? '시장가' : '지정가'} 체결` };
  }

  const price = input.price!;
  if (!(price > 0)) throw new GameError('지정가를 입력해 주세요.');
  const qty = input.notional / price;
  let margin = 0;
  if (reduceOnly) {
    if (!pos || pos.side === side) throw new GameError('줄일 포지션이 없어요 (Reduce-Only).');
  } else {
    // 주문 시점에 신규 진입 기준으로 증거금을 묶어 둠
    const lev = pos && pos.side === side ? pos.leverage : leverage;
    const sameNotional =
      (pos && pos.side === side ? pos.qty * pos.entry : 0) +
      s.orders.filter((o) => o.symbol === symbol && o.side === side && !o.reduceOnly).reduce((a, o) => a + o.qty * o.price, 0);
    const cap = maxNotionalFor(lev);
    if (sameNotional + input.notional > cap + EPS)
      throw new GameError(`${lev}배에서는 증거금 ${maxMarginFor(lev).toLocaleString()} USDT까지 쓸 수 있어요.`);
    margin = input.notional / lev;
    if (margin > s.balance + EPS) throw new GameError('잔고가 부족해요.');
    s.balance -= margin;
  }
  const o: Order = {
    id: uid(),
    symbol,
    side,
    type: 'limit',
    price,
    qty,
    leverage: pos && pos.side === side ? pos.leverage : leverage,
    margin,
    reduceOnly,
    createdAt: now,
  };
  if (s.orders.length >= MAX_ORDERS) throw new GameError(`지정가 주문은 ${MAX_ORDERS}개까지 걸어 둘 수 있어요.`);
  s.orders.push(o);
  return { kind: 'info', text: `${symbol} 지정가 주문 등록 @ ${price}` };
}

export function cancelOrder(s: GameState, id: string) {
  const i = s.orders.findIndex((o) => o.id === id);
  if (i < 0) return;
  s.balance += s.orders[i].margin;
  s.orders.splice(i, 1);
}

export function cancelAllOrders(s: GameState) {
  for (const o of [...s.orders]) cancelOrder(s, o.id);
}

export function closePosition(s: GameState, symbol: string, fraction: number, price: number, now: number): GameEvent {
  const p = s.positions[symbol];
  if (!p) throw new GameError('포지션이 없어요.');
  if (!(price > 0)) throw new GameError('가격 정보를 불러오는 중이에요.');
  const qty = fraction >= 1 ? p.qty : p.qty * fraction;
  const pnl = realize(s, now, symbol, qty, price, 'close');
  return { kind: pnl >= 0 ? 'success' : 'warn', text: `${symbol} 포지션 ${fraction >= 1 ? '종료' : `${Math.round(fraction * 100)}% 청산`} · ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} USDT` };
}

export function closeAll(s: GameState, prices: PriceMap, now: number) {
  for (const p of Object.values(s.positions)) {
    const px = prices[p.symbol]?.last ?? prices[p.symbol]?.mark;
    if (px) realize(s, now, p.symbol, p.qty, px, 'close');
  }
}

export function setTpSl(s: GameState, symbol: string, tp: number | undefined, sl: number | undefined, mark: number) {
  const p = s.positions[symbol];
  if (!p) throw new GameError('포지션이 없어요.');
  const lp = liqPrice(p);
  if (tp !== undefined) {
    if (p.side === 'long' ? tp <= mark : tp >= mark) throw new GameError('익절가는 현재가보다 유리한 방향이어야 해요.');
  }
  if (sl !== undefined) {
    if (p.side === 'long' ? sl >= mark : sl <= mark) throw new GameError('손절가는 현재가보다 불리한 방향이어야 해요.');
    if (p.side === 'long' ? sl <= lp : sl >= lp) throw new GameError('손절가가 청산가보다 뒤에 있어요.');
  }
  p.tp = tp;
  p.sl = sl;
}

// ── 가격 틱 처리 ────────────────────────────────────────────────

export interface TickPrice {
  /** 지정가·TP/SL 판정용 (최근 체결가 혹은 캔들 고/저) */
  lastHigh: number;
  lastLow: number;
  last: number;
  /** 청산 판정용 (마크가격 혹은 마크 캔들 고/저) */
  markHigh: number;
  markLow: number;
}

/**
 * 한 심볼의 가격 구간에 대해 지정가 체결, TP/SL, 청산을 처리합니다.
 * 실시간에서는 high=low=현재가, 오프라인 따라잡기에서는 캔들 고/저를 넘깁니다.
 */
/**
 * from: 이 가격(고·저)이 시작된 시각. 그보다 나중에 만든 주문·포지션에는 적용하지 않는다
 * (진입 전에 찍힌 저가로 청산되는 일 방지).
 */
export function processSymbol(s: GameState, symbol: string, t: TickPrice, now: number, events: GameEvent[], from?: number) {
  const after = (at: number) => from !== undefined && at > from + 1;
  // 1) 지정가 주문
  for (const o of s.orders.filter((x) => x.symbol === symbol && !after(x.createdAt))) {
    const hit = o.side === 'long' ? t.lastLow <= o.price : t.lastHigh >= o.price;
    if (!hit) continue;
    s.orders = s.orders.filter((x) => x.id !== o.id);
    const args: FillArgs = { symbol, side: o.side, qty: o.qty, price: o.price, leverage: o.leverage, reduceOnly: o.reduceOnly, prepaid: o.margin };
    try {
      validateFill(s, args);
    } catch (e) {
      // 체결 불가 (포지션 사라짐 등) → 증거금 반환 후 취소
      s.balance += o.margin;
      events.push({ kind: 'warn', text: `${symbol} 지정가 주문이 취소됐어요: ${(e as Error).message}` });
      continue;
    }
    fill(s, now, args);
    events.push({ kind: 'success', text: `${symbol} 지정가 체결 @ ${o.price}` });
  }

  const p = s.positions[symbol];
  if (!p) return;
  // 이 구간 도중에 열린 포지션: 진입 전 가격이 섞여 있을 수 있으니 이번 구간은 건너뛴다
  if (after(p.openedAt)) return;

  // 2) 청산 — 마크가격이 청산가를 넘었을 때만
  const lp = liqPrice(p);
  const liqHit = p.side === 'long' ? t.markLow < lp : t.markHigh > lp;
  if (liqHit) {
    events.push(liquidate(s, symbol, now)!);
    return;
  }

  // 3) TP / SL — 체결가 기준
  if (p.sl !== undefined && (p.side === 'long' ? t.lastLow <= p.sl : t.lastHigh >= p.sl)) {
    const pnl = realize(s, now, symbol, p.qty, p.sl, 'sl');
    events.push({ kind: 'warn', text: `${symbol} 손절 체결 · ${pnl.toFixed(2)} USDT` });
    return;
  }
  if (p.tp !== undefined && (p.side === 'long' ? t.lastHigh >= p.tp : t.lastLow <= p.tp)) {
    const pnl = realize(s, now, symbol, p.qty, p.tp, 'tp');
    events.push({ kind: 'success', text: `${symbol} 익절 체결 · +${pnl.toFixed(2)} USDT` });
  }
}

export function processPrices(s: GameState, prices: PriceMap, now: number): GameEvent[] {
  const events: GameEvent[] = [];
  const symbols = new Set([...Object.keys(s.positions), ...s.orders.map((o) => o.symbol)]);
  for (const sym of symbols) {
    const pr = prices[sym];
    const last = pr?.last ?? pr?.mark;
    const mark = pr?.mark ?? pr?.last;
    if (!last || !mark) continue;
    processSymbol(s, sym, { last, lastHigh: last, lastLow: last, markHigh: mark, markLow: mark }, now, events);
  }
  return events;
}

// ── 시간 기반 처리 (상자 충전) ─────────────────────────────

export function refillBoxes(s: GameState, now: number) {
  while (s.nextBoxAt !== null && now >= s.nextBoxAt && s.boxes < BOX_SLOTS) {
    s.boxes++;
    s.nextBoxAt = s.boxes < BOX_SLOTS ? s.nextBoxAt + BOX_RECHARGE : null;
  }
  if (s.boxes >= BOX_SLOTS) s.nextBoxAt = null;
}

export function processTime(s: GameState, now: number) {
  refillBoxes(s, now);
}

// ── 출석 / 랜덤박스 ─────────────────────────────────────────

/** 출석은 매일 22:00 KST 에 새로 받을 수 있다 (22시부터를 다음 날로 본다) */
export const ATTEND_HOUR = 22;
export const attendKey = (now: number) => dayKey(now + (24 - ATTEND_HOUR) * 3600_000);
/** 다음 출석 가능 시각 */
export function nextAttendAt(now: number) {
  const shift = (24 - ATTEND_HOUR) * 3600_000;
  return nextDayStart(now + shift) - shift;
}

export function canAttend(s: GameState, now: number) {
  return s.lastAttendDay !== attendKey(now);
}

// ── 야간 보너스: 01:00–04:00 KST 에 접속하면 하루 한 번 ─────────────
export const NIGHT_FROM = 1;
export const NIGHT_TO = 4;
export const NIGHT_REWARD = 10;
export function kstHour(now: number) {
  return new Date(now + 9 * 3600_000).getUTCHours();
}
export function nightBonus(s: GameState, now: number): GameEvent | null {
  const h = kstHour(now);
  if (h < NIGHT_FROM || h >= NIGHT_TO) return null;
  const day = dayKey(now);
  if (s.nightDay === day) return null;
  s.nightDay = day;
  s.balance += NIGHT_REWARD;
  ledger(s, now, 'night', NIGHT_REWARD, '야간 접속 보너스');
  return { kind: 'success', text: `야간 접속 보너스 +${NIGHT_REWARD} USDT 🌙` };
}

/** 지금까지 출석한 횟수 (예전 계정은 내역에서 센다) */
export const attendCount = (s: GameState) => s.attendCount ?? s.ledger.filter((l) => l.kind === 'attendance').length;

export function claimAttendance(s: GameState, now: number): GameEvent {
  if (!canAttend(s, now)) throw new GameError('오늘은 이미 출석 보상을 받았어요.');
  s.lastAttendDay = attendKey(now);
  s.attendCount = attendCount(s) + 1;
  s.balance += DAILY_REWARD;
  ledger(s, now, 'attendance', DAILY_REWARD, '출석 보상');
  const cans = giftAttendance(s, now);
  return {
    kind: 'success',
    text: `출석 보상 +${DAILY_REWARD.toLocaleString()} USDT · 농장 ${ATTEND_GOLD}G` + (cans ? ` · 물뿌리개 ${cans}개` : ' (가방이 가득 차서 물뿌리개는 못 받았어요)'),
  };
}

// ── 영상 시청 보너스 ──────────────────────────────────────────
// 브라우저에서 영상이 재생되는 동안 화면이 30초마다 신호를 보낸다. 서버는 신호 사이 시간을
// (최대 WATCH_GAP 까지) 오늘 시청 시간으로 더하고, 10·20·30분에 10 USDT 씩,
// 1시간이 되면 보너스 상자(파산 랜덤박스와 같은 표) 하나를 준다. 상자는 날이 바뀌어도 남는다.
// 출석과 같이 매일 22:00 KST 에 새로 잰다.

export const WATCH_STEP_SEC = 600;
export const WATCH_REWARD = 10;
export const WATCH_STEPS = 3;
/** 이만큼 보면 보너스 상자 (초) */
export const WATCH_BOX_SEC = 3600;
/** 신호 하나로 인정하는 최대 시간 (초). 이보다 오래 끊겼다 오면 0 부터 다시 잰다 */
export const WATCH_GAP = 35;
export const WATCH_TICK_MS = 30_000;

export function watchToday(s: GameState, now: number) {
  const day = attendKey(now);
  return s.watch?.day === day ? s.watch : { day, sec: 0, paid: 0, at: 0 };
}

/** 재생 중 신호. 시청 시간을 더하고 단계에 닿으면 보너스 지급 */
export function watchTick(s: GameState, now: number): GameEvent | { sec: number; paid: number } {
  const w = { ...watchToday(s, now) };
  const gap = (now - w.at) / 1000;
  if (w.at && gap > 0 && gap <= WATCH_GAP + 10) w.sec = Math.min(WATCH_BOX_SEC, w.sec + Math.min(gap, WATCH_GAP));
  w.at = now;
  let paid = 0;
  while (w.paid < WATCH_STEPS && w.sec >= WATCH_STEP_SEC * (w.paid + 1)) {
    w.paid++;
    paid += WATCH_REWARD;
    s.balance += WATCH_REWARD;
    ledger(s, now, 'watch', WATCH_REWARD, `영상 시청 ${w.paid * 10}분 보너스`);
  }
  let box = false;
  if (!w.box && w.sec >= WATCH_BOX_SEC) {
    w.box = true;
    box = true;
    s.watchBoxes = (s.watchBoxes ?? 0) + 1;
  }
  s.watch = w;
  if (box) return { kind: 'success', text: '영상 1시간 시청 · 보너스 상자를 열 수 있어요!' };
  if (paid) return { kind: 'success', text: `영상 시청 ${w.paid * 10}분 보너스 +${paid} USDT` };
  return { sec: w.sec, paid: w.paid };
}

/** 영상 1시간 보너스 상자 (파산 · 하루 한도와 상관없음) */
export function openWatchBox(s: GameState, now: number, r: number): { amount: number; event: GameEvent } {
  if (!(s.watchBoxes ?? 0)) throw new GameError('열 수 있는 시청 보너스 상자가 없어요. 영상을 1시간 보면 하나 생겨요.');
  s.watchBoxes = (s.watchBoxes ?? 0) - 1;
  const prize = pickWeighted(BOX_TABLE, r).amount;
  s.balance += prize;
  s.stats.boxesOpened++;
  ledger(s, now, 'watch', prize, '영상 시청 1시간 상자');
  return { amount: prize, event: { kind: 'success', text: `시청 보너스 상자 · ${prize.toLocaleString()} USDT!` } };
}

/** 초대 보상: 750 USDT + 상자 1개. 같은 사람 몫은 한 번만 */
export function inviteCredit(s: GameState, now: number, from: string): boolean {
  const paid = (s.invitePaid ??= []);
  if (paid.includes(from)) return false;
  paid.push(from);
  if (paid.length > 500) paid.splice(0, paid.length - 500);
  s.balance += INVITE_REWARD;
  s.freeBoxes = (s.freeBoxes ?? 0) + 1;
  ledger(s, now, 'invite', INVITE_REWARD, `초대 보상 · ${from}`);
  return true;
}

/** 보상 상자 (초대 보상 등 · 파산 · 하루 한도와 상관없음) */
export function openFreeBox(s: GameState, now: number, r: number): { amount: number; event: GameEvent } {
  if (!(s.freeBoxes ?? 0)) throw new GameError('열 수 있는 보상 상자가 없어요.');
  s.freeBoxes = (s.freeBoxes ?? 0) - 1;
  const prize = pickWeighted(BOX_TABLE, r).amount;
  s.balance += prize;
  s.stats.boxesOpened++;
  ledger(s, now, 'invite', prize, '초대 보상 상자');
  return { amount: prize, event: { kind: 'success', text: `보상 상자 · ${prize.toLocaleString()} USDT!` } };
}

export function boxesOpenedToday(s: GameState, now: number) {
  // 하루 한도는 출석처럼 매일 22:00 KST 에 초기화
  return s.boxDay === attendKey(now) ? (s.boxDayCount ?? 0) : 0;
}

/** 지금 상자를 열 수 있는지 (파산 · 상자 보유 · 오늘 한도 이내) */
export function canOpenBox(s: GameState, now: number) {
  return isBankrupt(s) && s.boxes > 0 && boxesOpenedToday(s, now) < BOX_DAILY;
}

export function openBox(s: GameState, now: number, r: number): { amount: number; event: GameEvent } {
  refillBoxes(s, now);
  if (!isBankrupt(s)) throw new GameError(`랜덤박스는 파산 상태(잔고 ${BANKRUPT_THRESHOLD} USDT 이하, 진행 중인 포지션·게임 없음)에서만 열 수 있어요.`);
  if (s.boxes <= 0) throw new GameError('남은 랜덤박스가 없어요. 충전을 기다려 주세요.');
  if (boxesOpenedToday(s, now) >= BOX_DAILY) throw new GameError(`랜덤박스는 하루 ${BOX_DAILY}개까지 열 수 있어요. 22:00 KST에 초기화돼요.`);
  const today = attendKey(now);
  s.boxDayCount = (s.boxDay === today ? (s.boxDayCount ?? 0) : 0) + 1;
  s.boxDay = today;
  cancelAllOrders(s);
  const wasFull = s.boxes >= BOX_SLOTS;
  s.boxes--;
  if (wasFull || s.nextBoxAt === null) s.nextBoxAt = now + BOX_RECHARGE;
  const prize = pickWeighted(BOX_TABLE, r).amount;
  s.balance += prize;
  s.stats.boxesOpened++;
  ledger(s, now, 'box', prize, '랜덤박스');
  return { amount: prize, event: { kind: 'success', text: `랜덤박스 당첨 · ${prize.toLocaleString()} USDT!` } };
}

// ── 베팅 지갑 (카지노 · 바이너리 공용) ───────────────────────────────

const MAX_BETS = 500;

/** 0.01 단위로 내림 (부동소수 오차 보정) */
export function toCents(v: number) {
  return Math.floor(v * 100 + 1e-6) / 100;
}

/**
 * 잔고는 항상 0.01 USDT 단위. 그 아래 끝전은 버리지 않고 머니박스에 모은다.
 * MONEY_BOX_GOAL 이상 모이면 직접 인출(withdrawMoneyBox)할 수 있고, 그때 MONEY_BOX_BONUS 를 한 번 더 얹어 준다.
 * 목표를 넘겨도 계속 모이지만 보너스는 인출 한 번에 MONEY_BOX_BONUS 뿐이라 차는 대로 받는 게 이득.
 */
export function settleCents(s: GameState, _now: number): GameEvent | null {
  const cents = toCents(s.balance);
  const frac = s.balance - cents;
  if (frac > 0) s.moneyBox = (s.moneyBox ?? 0) + frac;
  s.balance = cents;
  return null;
}

export function withdrawMoneyBox(s: GameState, now: number): GameEvent {
  const box = s.moneyBox ?? 0;
  if (box < MONEY_BOX_GOAL - 1e-9) throw new GameError(`머니박스는 ${MONEY_BOX_GOAL} USDT 이상 모이면 인출할 수 있어요.`);
  const take = toCents(box);
  s.moneyBox = Math.max(0, box - take);
  const paid = take + MONEY_BOX_BONUS;
  s.balance = toCents(s.balance + paid);
  ledger(s, now, 'moneybox', paid, `머니박스 인출 (+보너스 ${MONEY_BOX_BONUS})`);
  return { kind: 'success', text: `머니박스 인출 +${paid.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT (보너스 ${MONEY_BOX_BONUS} 포함)` };
}

export function debit(s: GameState, amount: number) {
  if (!(amount >= 0) || !isFinite(amount)) throw new GameError('베팅 금액을 확인해 주세요.');
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) throw new GameError('베팅은 소수점 둘째 자리(0.01 USDT)까지만 할 수 있어요.');
  if (amount > s.balance + EPS) throw new GameError('잔고가 부족해요.');
  s.balance -= amount;
  if (s.balance < 0) s.balance = 0;
  s.stats.wagered += amount;
  s.stats.betCount++;
}

// ── 유물 (잔고 쪽) ────────────────────────────────────────────

/** 유물 뽑기 · 구매 대금 (베팅 통계에는 넣지 않는다) */
export function relicPay(s: GameState, now: number, amount: number, note: string) {
  if (!(amount > 0) || !isFinite(amount)) throw new GameError('금액을 확인해 주세요.');
  if (amount > s.balance + EPS) throw new GameError('잔고가 부족해요.');
  s.balance = Math.max(0, s.balance - amount);
  ledger(s, now, 'relic', -amount, note);
}

/** 유물 판매 대금 (id 마다 한 번만). 받은 건 true */
export function relicCredit(s: GameState, now: number, c: { id: string; amount: number; note: string }): boolean {
  const paid = (s.relicPaid ??= []);
  if (paid.includes(c.id)) return false;
  paid.push(c.id);
  if (paid.length > 200) paid.splice(0, paid.length - 200);
  s.balance += c.amount;
  ledger(s, now, 'relic', c.amount, c.note);
  return true;
}

/** 결과 확정: 지급 + 기록. debit 은 미리 되어 있어야 함 */
export function settleBet(s: GameState, rec: Omit<BetRecord, 'id' | 'payout'> & { payout?: number }): BetRecord {
  const payout = rec.payout ?? Math.floor(rec.amount * rec.multiplier * 1e8) / 1e8;
  s.balance += payout;
  s.stats.betProfit += payout - rec.amount;
  if (rec.multiplier > s.stats.bestMultiplier && payout > 0) s.stats.bestMultiplier = rec.multiplier;
  // 연승: 수익이 나면 +1, 잃으면 끊김, 원금 환불(동가)은 그대로
  if (payout > rec.amount) {
    s.stats.streak = (s.stats.streak ?? 0) + 1;
    s.stats.bestStreak = Math.max(s.stats.bestStreak ?? 0, s.stats.streak);
  } else if (payout < rec.amount) s.stats.streak = 0;
  // 경험치: 정산된 베팅 1 USDT = 1 XP. 원금 그대로 돌려받은 판(푸시)은 없음
  if (payout !== rec.amount) addXp(s, rec.game, rec.amount, rec.time);
  const full: BetRecord = { ...rec, payout, id: uid() };
  s.bets.unshift(full);
  if (s.bets.length > MAX_BETS) s.bets.length = MAX_BETS;
  return full;
}

// ── 경험치 · 레벨 ─────────────────────────────────────────────

/** 레벨 패스: 보상을 받은 마지막 레벨 */
export const levelClaimedOf = (s: GameState) => s.levelClaimed ?? levelOf(s.xp ?? 0).level;

/** 아직 안 연 레벨 박스 개수와 기댓값 합계 */
export function levelPending(s: GameState): { count: number; total: number } {
  const lv = levelOf(s.xp ?? 0).level;
  let total = 0;
  for (let l = levelClaimedOf(s) + 1; l <= lv; l++) total += levelBoxValue(l - 1);
  return { count: Math.max(0, lv - levelClaimedOf(s)), total: Math.round(total * 100) / 100 };
}

/**
 * 경험치 적립. 진열 유물 특성(s.xpBoost)만큼 더 받는다. 레벨 보상은 레벨 패스에서 직접 받는다 (claimLevels).
 * 돌려주는 값: 이번에 오른 레벨 수
 */
export function addXp(s: GameState, game: string, base: number, now: number): number {
  void now;
  if (!(base > 0) || !Number.isFinite(base)) return 0;
  const boost = Math.min(50, Math.max(0, s.xpBoost?.[game] ?? 0));
  const before = levelOf(s.xp ?? 0).level;
  // 예전(자동 지급) 계정은 지금 레벨까지 받은 것으로 고정
  if (s.levelClaimed === undefined) s.levelClaimed = before;
  s.xp = Math.round(((s.xp ?? 0) + base * (1 + boost / 100)) * 100) / 100;
  return levelOf(s.xp).level - before;
}

export interface LevelBox {
  level: number;
  amount: number;
  /** LEVEL_BOX 안의 등급 0~4 */
  tier: number;
}

/** 레벨 패스: upTo 레벨까지(없으면 지금 레벨까지) 아직 안 연 레벨 박스를 연다. 내용물은 rnd 로 정한다 (서버) */
export function claimLevels(s: GameState, now: number, upTo: number | undefined, rnd: () => number): { boxes: LevelBox[]; amount: number; tier: number; event: GameEvent } {
  const lv = levelOf(s.xp ?? 0).level;
  const from = levelClaimedOf(s) + 1;
  const to = Math.min(lv, upTo && Number.isInteger(upTo) ? upTo : lv);
  if (to < from) throw new GameError('열 수 있는 레벨 박스가 없어요.');
  const boxes: LevelBox[] = [];
  for (let l = from; l <= to; l++) boxes.push({ level: l, ...levelBoxPrize(l - 1, rnd()) });
  const amount = Math.round(boxes.reduce((a, b) => a + b.amount, 0) * 100) / 100;
  const tier = Math.max(...boxes.map((b) => b.tier));
  s.levelClaimed = to;
  s.balance += amount;
  ledger(s, now, 'level', amount, from === to ? `레벨 ${to} 박스` : `레벨 ${from}–${to} 박스 ${boxes.length}개`);
  return { boxes, amount, tier, event: { kind: 'success', text: `레벨 박스 +${amount.toLocaleString()} USDT` } };
}
