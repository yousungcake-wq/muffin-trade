/**
 * Muffin Trade 게임 엔진 — 순수 함수 모음.
 * 모든 함수는 state 를 직접 변경(mutate)합니다. 스토어에서 복제본을 넘겨 사용하세요.
 * 규칙 위반은 GameError(한국어 메시지)로 던집니다.
 */
import {
  BANKRUPT_THRESHOLD,
  BOX_RECHARGE,
  BOX_SLOTS,
  BOX_START,
  BOX_TABLE,
  CATALOG,
  DAILY_REWARD,
  DEBT_ADJUST_MIN,
  DEBT_ADJUST_RATE,
  DEBT_PROFIT_CUT,
  GRADES,
  HOUR,
  LEVERAGE_BRACKETS,
  LOAN_MIN_HOURS,
  MAX_LEVERAGE,
  MIN_NOTIONAL,
  SHOP_SIZE,
  multiplierFor,
  type GradeKey,
} from './config';
import type {
  GameEvent,
  GameState,
  LedgerKind,
  Order,
  OwnedAsset,
  Position,
  PriceMap,
  ShopItem,
  Side,
  TradeAction,
} from './types';
import { dayKey } from '../lib/time';
import { pickWeighted, seeded, uid } from '../lib/rng';

export class GameError extends Error {}

const EPS = 1e-9;
const MAX_TRADES = 300;
const MAX_LEDGER = 300;

export function newGame(now: number): GameState {
  return {
    version: 1,
    createdAt: now,
    balance: 0,
    debt: 0,
    positions: {},
    orders: [],
    leverage: {},
    assets: [],
    shopBought: { day: dayKey(now), ids: [] },
    lastAttendDay: null,
    lastDebtAdjustDay: null,
    boxes: BOX_START,
    nextBoxAt: BOX_START < BOX_SLOTS ? now + BOX_RECHARGE : null,
    trades: [],
    ledger: [],
    lastSeen: now,
    stats: { realized: 0, liquidations: 0, boxesOpened: 0, bestTrade: 0 },
  };
}

// ── 계산 헬퍼 ──────────────────────────────────────────────────

export function maxNotionalFor(leverage: number): number {
  for (const b of LEVERAGE_BRACKETS) if (leverage <= b.maxLev) return b.maxNotional;
  return 0;
}

/** 해당 명목가에서 허용되는 최대 레버리지 */
export function maxLeverageFor(notional: number): number {
  let best = 1;
  for (const b of LEVERAGE_BRACKETS) if (notional <= b.maxNotional) best = Math.max(best, b.maxLev);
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
  let e = s.balance + lockedInOrders(s);
  for (const p of Object.values(s.positions)) {
    const mk = prices[p.symbol]?.mark ?? prices[p.symbol]?.last ?? p.entry;
    e += Math.max(0, p.margin + pnlOf(p, mk));
  }
  return e;
}

export function isBankrupt(s: GameState): boolean {
  return Object.keys(s.positions).length === 0 && s.balance + lockedInOrders(s) <= BANKRUPT_THRESHOLD;
}

// ── 기록 ──────────────────────────────────────────────────────

function ledger(s: GameState, now: number, kind: LedgerKind, amount: number, note: string) {
  s.ledger.unshift({ id: uid(), time: now, kind, amount, note });
  if (s.ledger.length > MAX_LEDGER) s.ledger.length = MAX_LEDGER;
}

function record(
  s: GameState,
  now: number,
  p: { symbol: string; side: Side; leverage: number },
  action: TradeAction,
  qty: number,
  price: number,
  pnl = 0,
  debtPaid = 0,
) {
  s.trades.unshift({ id: uid(), time: now, symbol: p.symbol, side: p.side, action, qty, price, pnl, debtPaid, leverage: p.leverage });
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
}

// ── 체결 ──────────────────────────────────────────────────────

/** 포지션 일부/전체 청산. 실현손익을 잔고에 반영하고, 수익이면 부채 상환분을 뗍니다. */
function realize(s: GameState, now: number, symbol: string, qty: number, price: number, action: TradeAction): number {
  const p = s.positions[symbol];
  if (!p) return 0;
  qty = Math.min(qty, p.qty);
  const frac = qty / p.qty;
  const marginPart = p.margin * frac;
  let pnl = pnlOf(p, price) * frac;
  // 격리 증거금: 손실은 증거금을 넘을 수 없음
  if (pnl < -marginPart) pnl = -marginPart;
  let debtPaid = 0;
  if (pnl > 0 && s.debt > 0) {
    debtPaid = Math.min(s.debt, pnl * DEBT_PROFIT_CUT);
    s.debt -= debtPaid;
    if (s.debt < 0.005) s.debt = 0;
    ledger(s, now, 'debt_profit', -debtPaid, `${symbol} 수익의 15% 부채 상환`);
  }
  s.balance += marginPart + pnl - debtPaid;
  s.stats.realized += pnl;
  if (pnl > s.stats.bestTrade) s.stats.bestTrade = pnl;
  record(s, now, p, action, qty, price, pnl, debtPaid);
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
    throw new GameError(`${lev}배에서는 최대 ${cap.toLocaleString()} USDT 포지션까지 가능해요. 레버리지를 낮춰 주세요.`);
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
      throw new GameError(`${lev}배에서는 최대 ${cap.toLocaleString()} USDT 포지션까지 가능해요.`);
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
export function processSymbol(s: GameState, symbol: string, t: TickPrice, now: number, events: GameEvent[]) {
  // 1) 지정가 주문
  for (const o of s.orders.filter((x) => x.symbol === symbol)) {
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

  // 2) 청산 — 마크가격이 청산가를 넘었을 때만
  const lp = liqPrice(p);
  const liqHit = p.side === 'long' ? t.markLow < lp : t.markHigh > lp;
  if (liqHit) {
    realize(s, now, symbol, p.qty, lp, 'liquidation');
    s.stats.liquidations++;
    events.push({ kind: 'danger', text: `💥 ${symbol} ${p.side === 'long' ? '롱' : '숏'} 포지션이 청산됐어요 (${lp.toPrecision(6)})` });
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

// ── 시간 기반 처리 (상자 충전, 대출 만기) ─────────────────────────────

export function refillBoxes(s: GameState, now: number) {
  while (s.nextBoxAt !== null && now >= s.nextBoxAt && s.boxes < BOX_SLOTS) {
    s.boxes++;
    s.nextBoxAt = s.boxes < BOX_SLOTS ? s.nextBoxAt + BOX_RECHARGE : null;
  }
  if (s.boxes >= BOX_SLOTS) s.nextBoxAt = null;
}

export function processTime(s: GameState, prices: PriceMap, now: number): GameEvent[] {
  refillBoxes(s, now);
  const events: GameEvent[] = [];
  for (const a of [...s.assets]) {
    if (a.loan && now >= a.loan.dueAt) {
      const ev = collectLoan(s, a, prices, now);
      if (ev) events.push(ev);
    }
  }
  return events;
}

// ── 출석 / 부채 / 랜덤박스 ─────────────────────────────────────────

export function canAttend(s: GameState, now: number) {
  return s.lastAttendDay !== dayKey(now);
}

export function claimAttendance(s: GameState, now: number): GameEvent {
  if (!canAttend(s, now)) throw new GameError('오늘은 이미 출석 보상을 받았어요.');
  s.lastAttendDay = dayKey(now);
  s.balance += DAILY_REWARD;
  ledger(s, now, 'attendance', DAILY_REWARD, '출석 보상');
  return { kind: 'success', text: `출석 보상 +${DAILY_REWARD.toLocaleString()} USDT` };
}

export function debtAdjustAmount(debt: number) {
  return Math.min(debt, Math.max(DEBT_ADJUST_MIN, debt * DEBT_ADJUST_RATE));
}

export function canAdjustDebt(s: GameState, now: number) {
  return s.debt > 0 && s.lastDebtAdjustDay !== dayKey(now);
}

export function adjustDebt(s: GameState, now: number): GameEvent {
  if (s.debt <= 0) throw new GameError('부채가 없어요.');
  if (!canAdjustDebt(s, now)) throw new GameError('부채조정은 하루에 한 번만 가능해요.');
  const cut = debtAdjustAmount(s.debt);
  s.debt -= cut;
  if (s.debt < 0.005) s.debt = 0;
  s.lastDebtAdjustDay = dayKey(now);
  ledger(s, now, 'debt_adjust', -cut, '부채조정');
  return { kind: 'success', text: `부채 ${cut.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT 감축` };
}

export function openBox(s: GameState, now: number, r: number): { amount: number; event: GameEvent } {
  refillBoxes(s, now);
  if (!isBankrupt(s)) throw new GameError(`랜덤박스는 파산 상태(자산 ${BANKRUPT_THRESHOLD} USDT 이하, 포지션 없음)에서만 열 수 있어요.`);
  if (s.boxes <= 0) throw new GameError('남은 랜덤박스가 없어요. 충전을 기다려 주세요.');
  cancelAllOrders(s);
  const wasFull = s.boxes >= BOX_SLOTS;
  s.boxes--;
  if (wasFull || s.nextBoxAt === null) s.nextBoxAt = now + BOX_RECHARGE;
  const prize = pickWeighted(BOX_TABLE, r).amount;
  s.balance += prize;
  s.stats.boxesOpened++;
  ledger(s, now, 'box', prize, '랜덤박스');
  return { amount: prize, event: { kind: 'success', text: `🎁 랜덤박스에서 ${prize.toLocaleString()} USDT!` } };
}

// ── 가판대 / 자산 / 담보대출 ───────────────────────────────────────

const grades = Object.values(GRADES);

function roundNice(x: number) {
  const mag = Math.pow(10, Math.floor(Math.log10(x)) - 1);
  return Math.round(x / mag) * mag;
}

/** 날짜별 가판대. 같은 날에는 모든 사용자에게 동일합니다. */
export function shopForDay(day: string): ShopItem[] {
  const rnd = seeded('muffin-shop:' + day);
  const tiers = [CATALOG.slice(0, 6), CATALOG.slice(6, 12), CATALOG.slice(12)];
  const picks: (typeof CATALOG)[number][] = [];
  const per = Math.ceil(SHOP_SIZE / tiers.length);
  for (const tier of tiers) {
    const pool = [...tier];
    for (let i = 0; i < per && pool.length && picks.length < SHOP_SIZE; i++) {
      picks.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    }
  }
  return picks.map((c, i) => {
    const g = pickWeighted(grades, rnd());
    const price = roundNice(Math.exp(Math.log(c.min) + rnd() * (Math.log(c.max) - Math.log(c.min))));
    return {
      id: `${day}#${i}`,
      catalogId: c.id,
      name: c.name,
      emoji: c.emoji,
      grade: g.key as GradeKey,
      price,
      cycleHours: g.cycleHours,
      gainHours: g.gainHours,
      maxHours: g.maxHours,
    };
  });
}

export function buyAsset(s: GameState, item: ShopItem, now: number): GameEvent {
  const day = dayKey(now);
  if (!item.id.startsWith(day + '#')) throw new GameError('오늘의 가판대 상품이 아니에요.');
  if (s.shopBought.day !== day) s.shopBought = { day, ids: [] };
  if (s.shopBought.ids.includes(item.id)) throw new GameError('이미 구입한 상품이에요.');
  if (s.balance < item.price - EPS) throw new GameError('잔고가 부족해요.');
  s.balance -= item.price;
  s.shopBought.ids.push(item.id);
  s.assets.push({
    uid: uid(),
    catalogId: item.catalogId,
    name: item.name,
    emoji: item.emoji,
    grade: item.grade,
    price: item.price,
    cycleHours: item.cycleHours,
    gainHours: item.gainHours,
    maxHours: item.maxHours,
    boughtAt: now,
  });
  ledger(s, now, 'asset_buy', -item.price, `${item.name} 구입`);
  return { kind: 'success', text: `${item.emoji} ${item.name} 구입 완료` };
}

/** 현재 숙성 시간 (대출 기간). 4시간 미만이면 대출 불가 */
export function assetHours(a: Pick<OwnedAsset, 'boughtAt' | 'cycleHours' | 'gainHours' | 'maxHours' | 'loan'>, now: number): number {
  if (a.loan) return a.loan.hours;
  const cycles = Math.floor((now - a.boughtAt) / (a.cycleHours * HOUR));
  return Math.min(a.maxHours, cycles * a.gainHours);
}

export function nextGrowthAt(a: OwnedAsset, now: number): number | null {
  if (a.loan || assetHours(a, now) >= a.maxHours) return null;
  const cycles = Math.floor((now - a.boughtAt) / (a.cycleHours * HOUR));
  return a.boughtAt + (cycles + 1) * a.cycleHours * HOUR;
}

export function takeLoan(s: GameState, assetUid: string, now: number): GameEvent {
  const a = s.assets.find((x) => x.uid === assetUid);
  if (!a) throw new GameError('자산을 찾을 수 없어요.');
  if (a.loan) throw new GameError('이미 대출 중인 자산이에요.');
  const hours = assetHours(a, now);
  if (hours < LOAN_MIN_HOURS) throw new GameError(`최소 ${LOAN_MIN_HOURS}시간 이상 숙성되어야 대출할 수 있어요.`);
  const multiplier = multiplierFor(hours);
  const principal = a.price * multiplier;
  a.loan = { principal, multiplier, hours, startAt: now, dueAt: now + hours * HOUR };
  s.balance += principal;
  ledger(s, now, 'loan_out', principal, `${a.name} 담보대출 ${multiplier}x · ${hours}h`);
  return { kind: 'success', text: `💸 ${principal.toLocaleString()} USDT 대출 실행 (${hours}시간 뒤 회수)` };
}

export function repayLoan(s: GameState, assetUid: string, now: number): GameEvent {
  const a = s.assets.find((x) => x.uid === assetUid);
  if (!a?.loan) throw new GameError('대출 중인 자산이 아니에요.');
  if (s.balance < a.loan.principal - EPS)
    throw new GameError('상환할 잔고가 부족해요. 포지션을 정리하거나 만기를 기다리세요.');
  s.balance -= a.loan.principal;
  if (s.balance < 0) s.balance = 0;
  s.assets = s.assets.filter((x) => x.uid !== a.uid);
  ledger(s, now, 'loan_repay', -a.loan.principal, `${a.name} 대출 조기상환`);
  return { kind: 'info', text: `${a.name} 대출을 상환했어요. 자산은 소멸됩니다.` };
}

/**
 * 만기 회수. 잔고 → 대기주문 증거금 → 포지션 강제 정리(증거금 큰 순) 순으로 회수하고,
 * 그래도 모자라면 부채로 넘깁니다. 포지션 정리에 필요한 가격이 없으면 다음 틱으로 미룹니다.
 */
export function collectLoan(s: GameState, a: OwnedAsset, prices: PriceMap, now: number): GameEvent | null {
  const loan = a.loan!;
  let need = loan.principal;
  if (s.balance < need) cancelAllOrders(s);
  if (s.balance < need) {
    const positions = Object.values(s.positions).sort((x, y) => y.margin - x.margin);
    if (positions.some((p) => !(prices[p.symbol]?.mark ?? prices[p.symbol]?.last))) return null;
    for (const p of positions) {
      if (s.balance >= need) break;
      const px = prices[p.symbol].mark ?? prices[p.symbol].last!;
      realize(s, now, p.symbol, p.qty, px, 'settle');
    }
  }
  const paid = Math.min(s.balance, need);
  s.balance -= paid;
  need -= paid;
  s.assets = s.assets.filter((x) => x.uid !== a.uid);
  ledger(s, now, 'loan_collect', -paid, `${a.name} 대출 만기 회수`);
  if (need > 0.005) {
    s.debt += need;
    ledger(s, now, 'debt_add', need, `${a.name} 회수 부족분 → 부채`);
    return { kind: 'danger', text: `${a.name} 대출 만기: ${need.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT가 부채로 넘어갔어요.` };
  }
  return { kind: 'info', text: `${a.name} 대출 ${loan.principal.toLocaleString()} USDT가 회수됐어요.` };
}
