/**
 * 요트 다이스 규칙 (순수 함수, 서버와 앱이 같이 쓴다).
 *
 * 한 판 = 12턴. 턴마다 주사위 5개를 최대 3번 굴리고(원하는 주사위는 잡아 두고), 빈 족보 하나에 점수를 적는다.
 * 12칸을 다 채운 최종 점수 구간에 따라 배당을 받는다 (YACHT_PAY).
 *
 * 주사위는 시드로 미리 정해진 순서(pool)에서 굴릴 때마다 차례로 꺼낸다:
 * 한 번 굴릴 때 잡지 않은 칸을 왼쪽부터 채운다. 내 선택은 '몇 번째 주사위가 어느 칸에 가는지'만 바꾼다.
 */

export const YACHT_CATS = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes', 'choice', 'four', 'full', 'small', 'large', 'yacht'] as const;
export type YachtCat = (typeof YACHT_CATS)[number];

export const YACHT_LABEL: Record<YachtCat, string> = {
  ones: '에이스',
  twos: '듀스',
  threes: '트레이',
  fours: '포',
  fives: '파이브',
  sixes: '식스',
  choice: '초이스',
  four: '포 카인드',
  full: '풀 하우스',
  small: 'S. 스트레이트',
  large: 'L. 스트레이트',
  yacht: '요트',
};

export const YACHT_HINT: Record<YachtCat, string> = {
  ones: '1 의 합',
  twos: '2 의 합',
  threes: '3 의 합',
  fours: '4 의 합',
  fives: '5 의 합',
  sixes: '6 의 합',
  choice: '5개 전부의 합',
  four: '같은 눈 4개 이상 → 5개 전부의 합',
  full: '같은 눈 3개 + 2개 → 5개 전부의 합',
  small: '연속 4개 → 15점',
  large: '연속 5개 → 30점',
  yacht: '5개 모두 같은 눈 → 50점',
};

export const YACHT_TURNS = 12;
export const YACHT_ROLLS = 3;
export const YACHT_DICE = 5;
/** 위쪽(1–6) 합이 이 점수 이상이면 보너스 */
export const YACHT_BONUS_AT = 63;
export const YACHT_BONUS = 35;
/** 한 판에 미리 뽑아 두는 주사위 수 (12턴 × 3번 × 5개) */
export const YACHT_POOL = YACHT_TURNS * YACHT_ROLLS * YACHT_DICE;

/**
 * 최종 점수 → 배당 (원금 포함). [이 점수 이상, 배당]
 * RTP: 기대 배당을 최대로 하는 완전 최적 전략 기준 98.87%, 기대 점수를 최대로 하는 전략 기준 95.86% (rtp 테스트와 docs/RULES.md)
 */
export const YACHT_PAY: readonly (readonly [number, number])[] = [
  [160, 0.3],
  [180, 0.55],
  [200, 1],
  [210, 1.2],
  [220, 1.5],
  [230, 1.9],
  [240, 2.4],
  [250, 3],
  [260, 3.8],
  [270, 5],
  [280, 10],
  [290, 25],
  [300, 100],
];

/** 주사위 float → 1..6 */
export const yachtFace = (f: number) => Math.min(6, Math.floor(f * 6) + 1);

export function yachtCounts(dice: readonly number[]): number[] {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) c[d]++;
  return c;
}

/** 이 주사위로 이 족보에 적으면 받는 점수 */
export function yachtScore(cat: YachtCat, dice: readonly number[]): number {
  const c = yachtCounts(dice);
  const sum = dice.reduce((a, b) => a + b, 0);
  const max = Math.max(...c);
  const run = (from: number, len: number) => {
    for (let i = from; i < from + len; i++) if (!c[i]) return false;
    return true;
  };
  switch (cat) {
    case 'ones':
    case 'twos':
    case 'threes':
    case 'fours':
    case 'fives':
    case 'sixes': {
      const f = YACHT_CATS.indexOf(cat) + 1;
      return c[f] * f;
    }
    case 'choice':
      return sum;
    case 'four':
      return max >= 4 ? sum : 0;
    case 'full':
      return (c.includes(3) && c.includes(2)) || max === 5 ? sum : 0;
    case 'small':
      return run(1, 4) || run(2, 4) || run(3, 4) ? 15 : 0;
    case 'large':
      return run(1, 5) || run(2, 5) ? 30 : 0;
    case 'yacht':
      return max === 5 ? 50 : 0;
  }
}

export const isUpper = (cat: YachtCat) => YACHT_CATS.indexOf(cat) < 6;

/** 점수판 (YACHT_CATS 순서, 안 적은 칸은 null) */
export type YachtCard = (number | null)[];

export function yachtTotals(card: YachtCard) {
  let upper = 0;
  let lower = 0;
  card.forEach((v, i) => {
    if (v === null) return;
    if (i < 6) upper += v;
    else lower += v;
  });
  const bonus = upper >= YACHT_BONUS_AT ? YACHT_BONUS : 0;
  return { upper, lower, bonus, total: upper + bonus + lower };
}

/** 최종 점수의 배당 */
export function yachtMultiplier(total: number): number {
  let m = 0;
  for (const [at, x] of YACHT_PAY) if (total >= at) m = x;
  return m;
}

/** 다음 배당 구간 (없으면 null) */
export function yachtNextTier(total: number): { at: number; mult: number } | null {
  for (const [at, x] of YACHT_PAY) if (total < at) return { at, mult: x };
  return null;
}
