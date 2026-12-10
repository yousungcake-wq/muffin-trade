/**
 * 경험치 · 레벨 (서버와 앱이 같이 쓴다).
 *
 * - 카지노 · 바이너리: 정산된 베팅 1 USDT = 1 XP (공짜 지급은 XP 없음)
 * - 선물: 포지션 종료 때 낸 마진 피 1 USDT = 100 XP (하우스 엣지 1% 게임과 같은 비율)
 * - 대표 진열장 유물의 특성이 그 게임 XP 를 % 만큼 더 준다 (relic/trait.ts)
 * - 레벨업 보상 = 그 레벨까지 필요했던 XP 의 0.5% (USDT). 게임의 기대 손실(XP 의 1% 이상)보다 작아서
 *   레벨업만 노리고 베팅해도 이득이 나지 않는다.
 */

/** 레벨 L → L+1 에 필요한 XP */
export const xpForLevel = (level: number) => Math.round(500 * Math.pow(1.12, level - 1));
export const MAX_LEVEL = 99;
/** 선물: 마진 피 1 USDT 당 XP */
export const XP_PER_FEE = 100;
/**
 * 게임별 XP 비율 (없으면 1). 블랙잭은 기본 전략을 쓰면 하우스 엣지가 0.5% 정도라
 * 보상(XP 의 0.5% × 특성 최대 1.5배 = 0.75%)이 엣지를 넘지 않도록 절반만 준다.
 */
export const XP_RATE: Partial<Record<string, number>> = { blackjack: 0.5 };
export const xpRate = (game: string) => XP_RATE[game] ?? 1;
/** 레벨업 보상 비율 */
export const LEVEL_REWARD_RATE = 0.005;

/** L → L+1 레벨업 보상 (USDT, 센트 단위) */
export const levelReward = (level: number) => Math.max(1, Math.floor(xpForLevel(level) * LEVEL_REWARD_RATE * 100) / 100);

export interface LevelInfo {
  level: number;
  /** 이번 레벨에서 쌓은 XP */
  cur: number;
  /** 이번 레벨에서 다음 레벨까지 필요한 XP (최대 레벨이면 0) */
  need: number;
  total: number;
}

export function levelOf(xp: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, xp);
  while (level < MAX_LEVEL) {
    const need = xpForLevel(level);
    if (rest < need) return { level, cur: rest, need, total: xp };
    rest -= need;
    level++;
  }
  return { level: MAX_LEVEL, cur: 0, need: 0, total: xp };
}
