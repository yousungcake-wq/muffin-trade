/**
 * 저장 데이터 버전 이전. v1(담보대출·자산 포함) → v2(카지노).
 * - 보유 자산 중 대출이 없는 것은 구매가를 환불, 대출 중인 자산은 대출금과 상계(소멸)
 * - 부채는 전액 탕감
 */
import type { FairState, GameState, LedgerEntry, TradeRecord } from './types';
import { newGame } from './game';
import { BOX_RECHARGE, BOX_SLOTS } from './config';
import { uid } from '../lib/rng';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const LEDGER_KINDS = new Set(['attendance', 'box', 'migration', 'farm', 'moneybox']);

export function migrate(raw: Any, now: number, fair: FairState): GameState {
  if (raw && raw.version === 2) {
    const base = newGame(now, fair);
    const s = { ...base, ...raw, stats: { ...base.stats, ...raw.stats }, active: raw.active ?? {}, binary: raw.binary ?? [], bets: raw.bets ?? [] };
    if (!s.fair?.serverSeed) s.fair = fair;
    // 상자 규칙 개편(슬롯 3 · 20분 충전): 넘치는 상자는 정리하고 남은 충전 시간도 줄인다
    if (s.boxes >= BOX_SLOTS) {
      s.boxes = BOX_SLOTS;
      s.nextBoxAt = null;
    } else if (s.nextBoxAt !== null && s.nextBoxAt > now + BOX_RECHARGE) s.nextBoxAt = now + BOX_RECHARGE;
    return s;
  }
  const s = newGame(now, fair);
  if (!raw || raw.version !== 1) return s;
  s.createdAt = raw.createdAt ?? now;
  s.balance = Number(raw.balance) || 0;
  s.positions = raw.positions ?? {};
  s.orders = raw.orders ?? [];
  s.leverage = raw.leverage ?? {};
  s.lastAttendDay = raw.lastAttendDay ?? null;
  s.boxes = raw.boxes ?? s.boxes;
  s.nextBoxAt = raw.nextBoxAt === undefined ? s.nextBoxAt : raw.nextBoxAt;
  s.trades = (raw.trades ?? []).map(({ debtPaid: _d, ...t }: Any) => t as TradeRecord);
  s.ledger = (raw.ledger ?? []).filter((l: LedgerEntry) => LEDGER_KINDS.has(l.kind));
  s.lastSeen = raw.lastSeen ?? now;
  s.stats = { ...s.stats, ...raw.stats };
  const refund = (raw.assets ?? []).filter((a: Any) => !a.loan).reduce((x: number, a: Any) => x + (Number(a.price) || 0), 0);
  const notes: string[] = [];
  if (refund > 0) {
    s.balance += refund;
    notes.push(`자산 환불 +${refund.toLocaleString()}`);
  }
  if (raw.debt > 0) notes.push(`부채 ${Number(raw.debt).toLocaleString()} 탕감`);
  if (notes.length) s.ledger.unshift({ id: uid(), time: now, kind: 'migration', amount: refund, note: 'v2 개편 · ' + notes.join(' · ') });
  return s;
}
