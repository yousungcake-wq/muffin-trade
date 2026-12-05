import type { GradeKey } from './config';

export type Side = 'long' | 'short';

export interface Position {
  symbol: string;
  side: Side;
  /** 코인 수량 */
  qty: number;
  entry: number;
  leverage: number;
  /** 격리 증거금 (USDT) */
  margin: number;
  openedAt: number;
  tp?: number;
  sl?: number;
}

export interface Order {
  id: string;
  symbol: string;
  side: Side;
  type: 'limit';
  price: number;
  qty: number;
  leverage: number;
  /** 주문에 묶어 둔 증거금 */
  margin: number;
  reduceOnly: boolean;
  createdAt: number;
}

export type TradeAction = 'open' | 'add' | 'close' | 'liquidation' | 'tp' | 'sl' | 'settle';

export interface TradeRecord {
  id: string;
  time: number;
  symbol: string;
  side: Side;
  action: TradeAction;
  qty: number;
  price: number;
  /** 실현손익 (open/add 는 0) */
  pnl: number;
  /** 수익에서 부채 상환으로 떼간 금액 */
  debtPaid: number;
  leverage: number;
}

export type LedgerKind =
  | 'attendance'
  | 'box'
  | 'asset_buy'
  | 'loan_out'
  | 'loan_repay'
  | 'loan_collect'
  | 'debt_add'
  | 'debt_adjust'
  | 'debt_profit';

export interface LedgerEntry {
  id: string;
  time: number;
  kind: LedgerKind;
  /** 잔고 기준 증감 (부채 관련은 부채 증감) */
  amount: number;
  note: string;
}

export interface Loan {
  principal: number;
  multiplier: number;
  hours: number;
  startAt: number;
  dueAt: number;
}

export interface OwnedAsset {
  uid: string;
  catalogId: string;
  name: string;
  emoji: string;
  grade: GradeKey;
  price: number;
  cycleHours: number;
  gainHours: number;
  maxHours: number;
  boughtAt: number;
  loan?: Loan;
}

export interface ShopItem {
  id: string;
  catalogId: string;
  name: string;
  emoji: string;
  grade: GradeKey;
  price: number;
  cycleHours: number;
  gainHours: number;
  maxHours: number;
}

export interface GameState {
  version: 1;
  createdAt: number;
  /** 사용 가능 잔고 (증거금 제외) */
  balance: number;
  debt: number;
  positions: Record<string, Position>;
  orders: Order[];
  leverage: Record<string, number>;
  assets: OwnedAsset[];
  shopBought: { day: string; ids: string[] };
  lastAttendDay: string | null;
  lastDebtAdjustDay: string | null;
  boxes: number;
  /** 다음 상자 충전 시각. 슬롯이 가득 차면 null */
  nextBoxAt: number | null;
  trades: TradeRecord[];
  ledger: LedgerEntry[];
  /** 마지막으로 가격 체크(틱)를 수행한 시각. 오프라인 따라잡기에 사용 */
  lastSeen: number;
  stats: { realized: number; liquidations: number; boxesOpened: number; bestTrade: number };
}

export interface PriceMap {
  [symbol: string]: { last?: number; mark?: number };
}

export type GameEvent = { kind: 'info' | 'success' | 'warn' | 'danger'; text: string };
