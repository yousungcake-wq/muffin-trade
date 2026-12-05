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

/** 수익 청산 시 부채 상환에 쓰이는 비율 */
export const DEBT_PROFIT_CUT = 0.15;
/** 부채조정 1회(하루 1번) 감축 비율과 최소 감축액 */
export const DEBT_ADJUST_RATE = 0.1;
export const DEBT_ADJUST_MIN = 100;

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

// ── 실물자산 / 담보대출 ─────────────────────────────────────────

/** 대출 기간(=숙성 시간) 최소/최대. 배수 = 시간 / 2 → 4h=2x … 48h=24x */
export const LOAN_MIN_HOURS = 4;
export const LOAN_MAX_HOURS = 48;
export const multiplierFor = (hours: number) => hours / 2;

export type GradeKey = 'C' | 'B' | 'A' | 'S' | 'L';

export interface GradeDef {
  key: GradeKey;
  label: string;
  color: string;
  /** 최대 숙성 시간 */
  maxHours: number;
  /** 상승 주기(시간)와 주기당 상승폭(시간) */
  cycleHours: number;
  gainHours: number;
  /** 가판대 등장 가중치 */
  weight: number;
}

export const GRADES: Record<GradeKey, GradeDef> = {
  C: { key: 'C', label: '일반', color: '#9aa4b2', maxHours: 8, cycleHours: 4, gainHours: 4, weight: 40 },
  B: { key: 'B', label: '고급', color: '#3fb68b', maxHours: 16, cycleHours: 4, gainHours: 4, weight: 30 },
  A: { key: 'A', label: '희귀', color: '#4c8dff', maxHours: 24, cycleHours: 4, gainHours: 6, weight: 18 },
  S: { key: 'S', label: '영웅', color: '#b06cff', maxHours: 36, cycleHours: 4, gainHours: 6, weight: 9 },
  L: { key: 'L', label: '전설', color: '#f0b90b', maxHours: 48, cycleHours: 4, gainHours: 8, weight: 3 },
};

export interface CatalogItem {
  id: string;
  name: string;
  emoji: string;
  min: number;
  max: number;
}

export const CATALOG: CatalogItem[] = [
  { id: 'scooter', name: '중고 스쿠터', emoji: '🛵', min: 300, max: 1_500 },
  { id: 'bag', name: '명품 가방', emoji: '👜', min: 2_000, max: 15_000 },
  { id: 'wine', name: '빈티지 와인 셀러', emoji: '🍷', min: 5_000, max: 50_000 },
  { id: 'watch', name: '한정판 시계', emoji: '⌚', min: 10_000, max: 80_000 },
  { id: 'gold', name: '골드바 1kg', emoji: '🪙', min: 60_000, max: 120_000 },
  { id: 'muffin', name: '동네 머핀 가게', emoji: '🧁', min: 100_000, max: 900_000 },
  { id: 'car', name: '스포츠카', emoji: '🏎️', min: 150_000, max: 600_000 },
  { id: 'studio', name: '역세권 오피스텔', emoji: '🏢', min: 200_000, max: 800_000 },
  { id: 'horse', name: '경주마', emoji: '🐎', min: 100_000, max: 2_000_000 },
  { id: 'house', name: '전원 단독주택', emoji: '🏡', min: 500_000, max: 3_000_000 },
  { id: 'apt', name: '한강뷰 아파트', emoji: '🏙️', min: 1_000_000, max: 10_000_000 },
  { id: 'art', name: '현대 미술품', emoji: '🖼️', min: 50_000, max: 10_000_000 },
  { id: 'yacht', name: '요트', emoji: '🛥️', min: 1_000_000, max: 20_000_000 },
  { id: 'tarte', name: '타르트 공장', emoji: '🥧', min: 5_000_000, max: 20_000_000 },
  { id: 'building', name: '꼬마빌딩', emoji: '🏬', min: 5_000_000, max: 30_000_000 },
  { id: 'jet', name: '전용기', emoji: '✈️', min: 20_000_000, max: 80_000_000 },
  { id: 'island', name: '개인 섬', emoji: '🏝️', min: 50_000_000, max: 200_000_000 },
  { id: 'rocket', name: '우주여행 티켓', emoji: '🚀', min: 100_000_000, max: 500_000_000 },
];

export const SHOP_SIZE = 6;

/** 하루의 경계는 한국 시간(KST, UTC+9) 자정 */
export const DAY_OFFSET = 9 * HOUR;
