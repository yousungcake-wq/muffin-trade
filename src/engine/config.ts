// 게임 규칙 상수. 밸런스 조정은 이 파일에서만 하면 됩니다.

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** 최소 주문 금액(명목가, USDT). 파산 기준이기도 합니다. */
export const MIN_NOTIONAL = 5;
export const BANKRUPT_THRESHOLD = 5;

export const MAX_LEVERAGE = 125;
export const DEFAULT_LEVERAGE = 20;

/**
 * 레버리지 구간별 최대 포지션 명목가.
 * `maxLev` 이하의 레버리지에서 `maxNotional`까지 잡을 수 있습니다.
 * 5배 이하는 무제한.
 */
export const LEVERAGE_BRACKETS: { maxLev: number; maxNotional: number }[] = [
  { maxLev: 5, maxNotional: Infinity },
  { maxLev: 10, maxNotional: 100_000_000 },
  { maxLev: 20, maxNotional: 50_000_000 },
  { maxLev: 25, maxNotional: 20_000_000 },
  { maxLev: 50, maxNotional: 5_000_000 },
  { maxLev: 75, maxNotional: 1_000_000 },
  { maxLev: 100, maxNotional: 250_000 },
  { maxLev: 125, maxNotional: 50_000 },
];

export const DAILY_REWARD = 1_000;

export const BOX_SLOTS = 5;
export const BOX_RECHARGE = 8 * HOUR;
export const BOX_START = 1;
export const BOX_TABLE: { amount: number; weight: number }[] = [
  { amount: 200, weight: 70 },
  { amount: 500, weight: 20 },
  { amount: 1_500, weight: 7 },
  { amount: 5_000, weight: 1.5 },
  { amount: 10_000, weight: 1.5 },
];

// ── 카지노 · 바이너리 ─────────────────────────────────────────

/** 카지노 하우스 엣지 (RTP 99%) */
export const HOUSE_EDGE = 0.01;
export const MAX_BET = 1_000_000;

export const BINARY_PAYOUT = 1.95;
export const BINARY_MIN = 1;
export const BINARY_DURATIONS: { key: string; label: string; ms: number }[] = [
  { key: '1m', label: '1분', ms: 60_000 },
  { key: '5m', label: '5분', ms: 5 * 60_000 },
  { key: '15m', label: '15분', ms: 15 * 60_000 },
  { key: '1h', label: '1시간', ms: 60 * 60_000 },
];

/** 하루의 경계는 한국 시간(KST, UTC+9) 자정 */
export const DAY_OFFSET = 9 * HOUR;
