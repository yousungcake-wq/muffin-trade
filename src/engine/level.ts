/**
 * 경험치 · 레벨 (서버와 앱이 같이 쓴다).
 *
 * - 카지노 · 바이너리: 정산된 베팅 1 USDT = 1 XP (모든 게임 같음, 공짜 지급은 XP 없음)
 * - 선물: 포지션 종료 때 낸 마진 피 1 USDT = 100 XP
 * - 대표 진열장 유물의 특성이 그 게임 XP 를 % 만큼 더 준다 (relic/trait.ts)
 * - 레벨 상한 없음. 레벨마다 레벨 박스 1개: 열면 LEVEL_BOX 표에서 등급이 정해진다.
 *   박스 기댓값 = 그 레벨까지 필요했던 XP 의 2.5% (USDT)
 */

/** 레벨 L → L+1 에 필요한 XP */
export const xpForLevel = (level: number) => Math.round(500 * Math.pow(1.12, level - 1));
/** 선물: 마진 피 1 USDT 당 XP */
export const XP_PER_FEE = 100;
/** 레벨 박스 기댓값 비율 (필요 XP 대비) */
export const LEVEL_BOX_RATE = 0.025;
/** 레벨 박스 등급: 기댓값 대비 배수 · 확률(%). 합 100, 기댓값 ≈ 1 */
export const LEVEL_BOX: { mult: number; weight: number }[] = [
  { mult: 0.4, weight: 51.5 },
  { mult: 0.8, weight: 30 },
  { mult: 1.6, weight: 12.5 },
  { mult: 4, weight: 5 },
  { mult: 15, weight: 1 },
];

/** L → L+1 레벨 박스의 기댓값 (USDT) */
export const levelBoxValue = (level: number) => xpForLevel(level) * LEVEL_BOX_RATE;

/** 레벨 박스 내용물. r ∈ [0,1) */
export function levelBoxPrize(level: number, r: number): { amount: number; tier: number } {
  let x = r * LEVEL_BOX.reduce((a, b) => a + b.weight, 0);
  let tier = LEVEL_BOX.length - 1;
  for (let i = 0; i < LEVEL_BOX.length; i++) {
    x -= LEVEL_BOX[i].weight;
    if (x < 0) {
      tier = i;
      break;
    }
  }
  const amount = Math.max(1, Math.floor(levelBoxValue(level) * LEVEL_BOX[tier].mult * 100) / 100);
  return { amount, tier };
}

export interface LevelInfo {
  level: number;
  /** 이번 레벨에서 쌓은 XP */
  cur: number;
  /** 이번 레벨에서 다음 레벨까지 필요한 XP */
  need: number;
  total: number;
}

export function levelOf(xp: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, Number.isFinite(xp) ? xp : 0);
  for (;;) {
    const need = xpForLevel(level);
    if (rest < need || !Number.isFinite(need)) return { level, cur: rest, need, total: xp };
    rest -= need;
    level++;
  }
}
