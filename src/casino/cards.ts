/**
 * 바카라 · 블랙잭 규칙 (순수 함수, 서버와 앱이 같이 쓴다).
 * 카드는 무한 덱: float 하나 → 52장 중 한 장 (HiLo 와 같은 hiloCard). 카드 순서는 시드로 정해지고,
 * 블랙잭은 내 선택에 따라 그 순서에서 몇 장째를 누가 받는지만 달라진다.
 */
import type { HiloCard } from '../engine/types';
import { hiloCard } from './games';

export type Card = HiloCard;
export const cardOf = hiloCard;

// ── 바카라 ───────────────────────────────────────────────────

export type BacSide = 'player' | 'banker' | 'tie';
/** 지급 배당 (원금 포함). 타이가 나오면 플레이어 · 뱅커 베팅은 원금 그대로 돌려준다 */
export const BAC_PAYOUT: Record<BacSide, number> = { player: 2, banker: 1.95, tie: 10 };
/** 한 판에 쓰는 float 수 (최대 6장) */
export const BAC_FLOATS = 6;

/** 바카라 점수: A=1, 2–9 그대로, 10 · J · Q · K = 0 */
export const bacValue = (c: Card) => (c.rank >= 10 ? 0 : c.rank);
export const bacTotal = (cs: Card[]) => cs.reduce((a, c) => a + bacValue(c), 0) % 10;

export interface BacResult {
  player: Card[];
  banker: Card[];
  pt: number;
  bt: number;
  winner: BacSide;
}

/** 표준 세 번째 카드 규칙. 카드 순서: P1 B1 P2 B2 (P3) (B3) */
export function baccaratDeal(fs: number[]): BacResult {
  const deck = fs.map(cardOf);
  let i = 0;
  const player = [deck[i++]];
  const banker = [deck[i++]];
  player.push(deck[i++]);
  banker.push(deck[i++]);
  let pt = bacTotal(player);
  let bt = bacTotal(banker);
  if (pt < 8 && bt < 8) {
    let p3: number | null = null;
    if (pt <= 5) {
      const c = deck[i++];
      player.push(c);
      p3 = bacValue(c);
      pt = bacTotal(player);
    }
    if (bankerDraws(bt, p3)) {
      banker.push(deck[i++]);
      bt = bacTotal(banker);
    }
  }
  return { player, banker, pt, bt, winner: pt > bt ? 'player' : bt > pt ? 'banker' : 'tie' };
}

/** 뱅커가 세 번째 카드를 받는지 (p3: 플레이어 세 번째 카드 점수, 안 받았으면 null) */
export function bankerDraws(bt: number, p3: number | null): boolean {
  if (p3 === null) return bt <= 5;
  if (bt <= 2) return true;
  if (bt === 3) return p3 !== 8;
  if (bt === 4) return p3 >= 2 && p3 <= 7;
  if (bt === 5) return p3 >= 4 && p3 <= 7;
  if (bt === 6) return p3 === 6 || p3 === 7;
  return false;
}

/** 내 베팅의 지급 배당 */
export function baccaratMultiplier(side: BacSide, winner: BacSide): number {
  if (winner === 'tie') return side === 'tie' ? BAC_PAYOUT.tie : 1;
  return side === winner ? BAC_PAYOUT[side] : 0;
}

// ── 블랙잭 ───────────────────────────────────────────────────
// 규칙: 무한 덱 · 딜러 소프트 17 스탠드 · 블랙잭 3:2 · 처음 두 장에 더블 · 스플릿 한 번(같은 점수)
//       스플릿한 에이스는 한 장씩만 · 스플릿 후 더블 가능 · 딜러 피크 · 인슈어런스 · 서렌더 없음

export const BJ_BLACKJACK = 2.5;
/** 한 판에 미리 뽑아 두는 카드 수 (스플릿 두 손 + 딜러로도 넉넉하다) */
export const BJ_DECK = 52;

/** 블랙잭 점수: A=1 또는 11, J · Q · K = 10 */
export const bjValue = (c: Card) => (c.rank >= 10 ? 10 : c.rank);

export function bjTotal(cs: Card[]): { total: number; soft: boolean } {
  let t = 0;
  let aces = 0;
  for (const c of cs) {
    t += bjValue(c);
    if (c.rank === 1) aces++;
  }
  const soft = aces > 0 && t + 10 <= 21;
  return { total: soft ? t + 10 : t, soft };
}

export const isBlackjack = (cs: Card[]) => cs.length === 2 && bjTotal(cs).total === 21;

/** 딜러: 17 이상(소프트 17 포함)이면 멈춘다 */
export const dealerStands = (cs: Card[]) => bjTotal(cs).total >= 17;

/** 손 하나의 결과 배당 (스플릿한 손의 21 은 블랙잭이 아니다) */
export function bjHandMultiplier(hand: Card[], dealer: Card[], split: boolean): number {
  const p = bjTotal(hand).total;
  if (p > 21) return 0;
  const d = bjTotal(dealer).total;
  if (d > 21) return 2;
  if (!split && isBlackjack(hand)) return isBlackjack(dealer) ? 1 : BJ_BLACKJACK;
  if (isBlackjack(dealer)) return 0;
  return p > d ? 2 : p === d ? 1 : 0;
}

export const canSplitCards = (cs: Card[]) => cs.length === 2 && bjValue(cs[0]) === bjValue(cs[1]);
