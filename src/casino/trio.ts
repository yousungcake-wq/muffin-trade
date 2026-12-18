/**
 * Booster · Gems · Dig 규칙 (서버와 앱이 같이 쓴다). 모두 한 번에 끝나는 즉석 게임.
 *
 * Booster: 베이커리 카드 팩. 카드 5장을 뽑고 카드 배율의 합만큼 받는다.
 * Gems:    보석 5개 (7색 중 무작위). 같은 색 묶음으로 족보를 만든다.
 * Dig:     목표 배당 + 드릴 1대 고르기. 드릴 3대가 각자 파 내려가고, 고른 드릴이 목표 깊이에 닿으면 목표 배당.
 */
import { limboResult, LIMBO_MAX } from './games';

// ── Booster ─────────────────────────────────────────────────

export const BOOSTER_CARDS_PER_PACK = 5;

export interface BoosterTier {
  key: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
  label: string;
  /** 카드 한 장의 확률 (백만분율, 정수) */
  ppm: number;
  cards: { name: string; mult: number }[];
}

/** 등급별 카드. 카드 한 장 기댓값 ≈ 0.1972 → 5장 RTP ≈ 98.6% */
export const BOOSTER_TIERS: BoosterTier[] = [
  {
    key: 'common',
    label: '일반',
    ppm: 127_944,
    cards: [
      { name: '버터 쿠키', mult: 0.02 },
      { name: '오트밀 쿠키', mult: 0.03 },
      { name: '초코칩 쿠키', mult: 0.04 },
      { name: '진저 쿠키', mult: 0.05 },
      { name: '마카다미아', mult: 0.06 },
    ],
  },
  {
    key: 'uncommon',
    label: '고급',
    ppm: 75_000,
    cards: [
      { name: '글레이즈드', mult: 0.1 },
      { name: '딸기 도넛', mult: 0.15 },
      { name: '초코 도넛', mult: 0.2 },
      { name: '크림 도넛', mult: 0.3 },
    ],
  },
  {
    key: 'rare',
    label: '희귀',
    ppm: 12_500,
    cards: [
      { name: '버터 크루아상', mult: 0.4 },
      { name: '아몬드 크루아상', mult: 0.6 },
      { name: '초코 크루아상', mult: 0.8 },
      { name: '햄치즈 크루아상', mult: 1.2 },
    ],
  },
  {
    key: 'epic',
    label: '영웅',
    ppm: 3_000,
    cards: [
      { name: '블루베리 머핀', mult: 2 },
      { name: '초코 머핀', mult: 3 },
      { name: '라즈베리 머핀', mult: 5 },
    ],
  },
  {
    key: 'legendary',
    label: '전설',
    ppm: 620,
    cards: [
      { name: '딸기 케이크', mult: 15 },
      { name: '레드벨벳', mult: 30 },
    ],
  },
  { key: 'mythic', label: '신화', ppm: 40, cards: [{ name: '골든 머핀', mult: 500 }] },
];

export interface BoosterCard {
  /** BOOSTER_TIERS 순번 */
  tier: number;
  /** 등급 안의 카드 순번 */
  idx: number;
  mult: number;
}

/** 전체 카드 목록 (도감 · 표시용) */
export const BOOSTER_ALL: BoosterCard[] = BOOSTER_TIERS.flatMap((t, tier) => t.cards.map((c, idx) => ({ tier, idx, mult: c.mult })));
const BOOSTER_TOTAL = BOOSTER_TIERS.reduce((a, t) => a + t.ppm * t.cards.length, 0); // 1,000,000

/** f ∈ [0,1) → 카드 한 장 */
export function boosterCard(f: number): BoosterCard {
  let x = Math.floor(f * BOOSTER_TOTAL);
  for (let tier = 0; tier < BOOSTER_TIERS.length; tier++) {
    const t = BOOSTER_TIERS[tier];
    const span = t.ppm * t.cards.length;
    if (x < span) {
      const idx = Math.floor(x / t.ppm);
      return { tier, idx, mult: t.cards[idx].mult };
    }
    x -= span;
  }
  const t = BOOSTER_TIERS.length - 1;
  return { tier: t, idx: 0, mult: BOOSTER_TIERS[t].cards[0].mult };
}

/** 카드들 배율 합 (0.01 단위 오차 없이) */
export const boosterSum = (cards: BoosterCard[]) => Math.round(cards.reduce((a, c) => a + c.mult, 0) * 100) / 100;

export const BOOSTER_MAX = BOOSTER_CARDS_PER_PACK * BOOSTER_TIERS[BOOSTER_TIERS.length - 1].cards[0].mult;

/** 정확한 RTP */
export function boosterRtp() {
  let e = 0;
  for (const t of BOOSTER_TIERS) for (const c of t.cards) e += (t.ppm / BOOSTER_TOTAL) * c.mult;
  return e * BOOSTER_CARDS_PER_PACK;
}

// ── Gems ────────────────────────────────────────────────────

export const GEM_COLORS = 7;
export const GEM_COUNT = 5;
/** 보석 이름 (0~6) */
export const GEM_NAME = ['루비', '토파즈', '시트린', '에메랄드', '사파이어', '자수정', '다이아'];
export type GemHand = 'five' | 'four' | 'full' | 'three' | 'twopair' | 'pair' | 'none';
export const GEM_HANDS: GemHand[] = ['five', 'four', 'full', 'three', 'twopair', 'pair', 'none'];
export const GEM_HAND_LABEL: Record<GemHand, string> = {
  five: '파이브',
  four: '포 카인드',
  full: '풀 하우스',
  three: '트리플',
  twopair: '투 페어',
  pair: '원 페어',
  none: '꽝',
};
/** 족보 배당. RTP = 16,527 / 16,807 ≈ 98.33% */
export const GEM_PAY: Record<GemHand, number> = { five: 75, four: 5, full: 4, three: 3, twopair: 2, pair: 0.08, none: 0 };

export const gemOf = (f: number) => Math.min(GEM_COLORS - 1, Math.floor(f * GEM_COLORS));

export function gemHand(gems: number[]): GemHand {
  const n = new Array(GEM_COLORS).fill(0);
  for (const g of gems) n[g]++;
  const c = n.filter((x) => x > 0).sort((a, b) => b - a);
  if (c[0] === 5) return 'five';
  if (c[0] === 4) return 'four';
  if (c[0] === 3) return c[1] === 2 ? 'full' : 'three';
  if (c[0] === 2) return c[1] === 2 ? 'twopair' : 'pair';
  return 'none';
}

/** 족보를 이루는 보석 위치 (빛나게 할 자리) */
export function gemMatched(gems: number[]): boolean[] {
  const n = new Array(GEM_COLORS).fill(0);
  for (const g of gems) n[g]++;
  return gems.map((g) => n[g] >= 2);
}

/** 정확한 RTP (7^5 경우 전부) */
export function gemsRtp() {
  let e = 0;
  const total = GEM_COLORS ** GEM_COUNT;
  for (let i = 0; i < total; i++) {
    const g: number[] = [];
    for (let k = 0, x = i; k < GEM_COUNT; k++, x = Math.floor(x / GEM_COLORS)) g.push(x % GEM_COLORS);
    e += GEM_PAY[gemHand(g)];
  }
  return e / total;
}

// ── Dig ─────────────────────────────────────────────────────

export const DIG_DRILLS = 3;
export const DIG_MAX = LIMBO_MAX;
export const DIG_MIN = 1.01;
/** 드릴 하나가 닿는 깊이(배당). P(깊이 ≥ x) = 0.99 / x — Limbo 와 같은 분포 */
export const digDepth = limboResult;
/** 정확한 RTP: 목표 t 에서 P(깊이 ≥ t) × t */
export function digRtp(target: number) {
  // limboResult 는 0.01 단위로 내리므로 깊이 ≥ t ⇔ 99/(1-f) ≥ 100t ⇔ f ≥ 1 - 0.99/t
  return Math.min(1, 0.99 / target) * target;
}
