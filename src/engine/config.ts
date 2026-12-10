// 게임 규칙 상수. 밸런스 조정은 이 파일에서만 하면 됩니다.

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** 최소 주문 금액(명목가, USDT). 파산 기준이기도 합니다. */
export const MIN_NOTIONAL = 5;
export const BANKRUPT_THRESHOLD = 5;

export const MAX_LEVERAGE = 125;
export const DEFAULT_LEVERAGE = 20;
/** 동시에 걸어 둘 수 있는 지정가 주문 수 (전체) */
export const MAX_ORDERS = 50;
/** 심볼별 레버리지 설정을 기억하는 최대 개수 (넘으면 쓰지 않는 것부터 잊음) */
export const MAX_LEVERAGE_KEYS = 30;
/** 동시에 열어 둘 수 있는 바이너리 수 */
export const MAX_BINARY = 20;
/** 포지션 · 주문을 동시에 가질 수 있는 종목 수 */
export const MAX_SYMBOLS = 30;

/**
 * 레버리지 구간별 최대 증거금 (USDT).
 * `maxLev` 이하의 레버리지에서 증거금 `maxMargin`까지 쓸 수 있습니다 (명목가 = 증거금 × 레버리지).
 * 5배 이하는 무제한.
 */
export const LEVERAGE_BRACKETS: { maxLev: number; maxMargin: number }[] = [
  { maxLev: 5, maxMargin: Infinity },
  { maxLev: 10, maxMargin: 10_000_000 },
  { maxLev: 20, maxMargin: 5_000_000 },
  { maxLev: 25, maxMargin: 2_000_000 },
  { maxLev: 50, maxMargin: 500_000 },
  { maxLev: 75, maxMargin: 100_000 },
  { maxLev: 100, maxMargin: 25_000 },
  { maxLev: 125, maxMargin: 5_000 },
];

export const DAILY_REWARD = 100;

const MINUTE = 60_000;
export const BOX_SLOTS = 3;
export const BOX_RECHARGE = 20 * MINUTE;
export const BOX_START = 2;
/** 머니박스: 잔고의 0.01 USDT 아래 끝전이 모이고, 이만큼 차면 인출 가능 */
export const MONEY_BOX_GOAL = 20;
/** 머니박스 인출 때 얹어 주는 보너스 (인출 한 번에 한 번) */
export const MONEY_BOX_BONUS = 5;

/** 하루(KST)에 열 수 있는 랜덤박스 수 */
export const BOX_DAILY = 5;
export const BOX_TABLE: { amount: number; weight: number }[] = [
  // 기댓값 ≈ 40 USDT
  { amount: 20, weight: 78 },
  { amount: 50, weight: 16 },
  { amount: 150, weight: 4.6 },
  { amount: 500, weight: 0.8 },
  { amount: 1_000, weight: 0.55 },
];

// ── 카지노 · 바이너리 ─────────────────────────────────────────

/** 카지노 하우스 엣지 (RTP 99%) */
export const HOUSE_EDGE = 0.01;
export const MAX_BET = 1_000_000;
/** 모든 카지노 게임 · 바이너리 최소 베팅 */
export const MIN_BET = 0.5;

export const BINARY_PAYOUT = 1.95;
/** 바이너리로 거래할 수 있는 종목 (나머지는 선물만) */
export const BINARY_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'HYPEUSDT', 'DOGEUSDT', 'ZECUSDT', 'BNBUSDT', 'ASTERUSDT'];
export const BINARY_MIN = 0.5;
export const BINARY_DURATIONS: { key: string; label: string; ms: number }[] = [
  { key: '15s', label: '15초', ms: 15_000 },
  { key: '30s', label: '30초', ms: 30_000 },
  { key: '1m', label: '1분', ms: 60_000 },
  { key: '2m', label: '2분', ms: 2 * 60_000 },
];

/** 하루의 경계는 한국 시간(KST, UTC+9) 자정 */
export const DAY_OFFSET = 9 * HOUR;

/** 마진 피: 포지션 종료 시 증거금 × 레버리지(=명목가) 의 0.01% (레버리지 1배당 증거금의 0.01%). 청산에는 안 붙는다 */
export const MARGIN_FEE_RATE = 0.0001;

/** 초대 보상: 초대한 사람이 출석 INVITE_REWARD_ATTEND 번을 채우면 초대자에게 지급 (+ 상자 1개) */
export const INVITE_REWARD = 750;
export const INVITE_REWARD_ATTEND = 3;
