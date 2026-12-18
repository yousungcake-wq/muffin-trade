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

export type TradeAction = 'open' | 'add' | 'close' | 'liquidation' | 'tp' | 'sl';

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
  leverage: number;
  /** 마진 피 (종료 시에만, 청산 제외) */
  fee?: number;
}

export type LedgerKind = 'attendance' | 'box' | 'migration' | 'farm' | 'moneybox' | 'watch' | 'night' | 'relic' | 'admin' | 'level' | 'invite';

export interface LedgerEntry {
  id: string;
  time: number;
  kind: LedgerKind;
  amount: number;
  note: string;
}

// ── 카지노 ──────────────────────────────────────────────────

export type GameId = 'dice' | 'limbo' | 'mines' | 'hilo' | 'plinko' | 'keno' | 'crash' | 'chicken' | 'moles' | 'flip' | 'viper' | 'balloon' | 'slot' | 'deadlock' | 'binary' | 'baccarat' | 'blackjack' | 'yacht' | 'booster' | 'gems' | 'dig';

export interface BetRecord {
  id: string;
  time: number;
  game: GameId;
  amount: number;
  /** 지급 배당 (패배 0) */
  multiplier: number;
  payout: number;
  /** 게임별 요약 (예: "롤 52.31 > 50.50") */
  detail: string;
  /** 표시용 결과값 (주사위 롤, 림보·크래시 배당 등) */
  result?: number;
  /** 그 게임(설정)에서 나올 수 있는 최대 당첨 (MAX WIN 연출) */
  max?: boolean;
  /** 공정성 검증용 */
  nonce?: number;
  clientSeed?: string;
  serverSeedHash?: string;
}

export interface FairState {
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  previous?: { serverSeed: string; serverSeedHash: string; clientSeed: string; nonce: number };
  /** 서버가 강제로 시드를 갈아 끼운 세대 (유출 사고 대응) */
  epoch?: number;
}

export interface MinesRound {
  amount: number;
  mines: number;
  /** 지뢰 위치 (0–24). UI에는 끝날 때까지 노출하지 않음 */
  layout: number[];
  revealed: number[];
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

export interface HiloCard {
  rank: number; // 1(A) – 13(K)
  suit: number; // 0–3
}

export type HiloGuess = 'higher' | 'lower' | 'same' | 'hi' | 'lo' | 'skip';

export interface HiloRound {
  amount: number;
  cards: HiloCard[];
  guesses: HiloGuess[];
  multiplier: number;
  /** 다음에 사용할 float 인덱스 */
  cursor: number;
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

export interface CrashRound {
  amount: number;
  startAt: number;
  crashPoint: number;
  autoCashout?: number;
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
}

export interface ChickenRound {
  amount: number;
  level: 'easy' | 'medium' | 'hard' | 'expert';
  /** 치이는 차선 (UI에는 끝날 때까지 노출하지 않음) */
  death: number;
  crossed: number;
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

export interface FlipRound {
  amount: number;
  /** 미리 정해진 동전 결과 (0 앞면 / 1 뒷면). UI에는 지난 결과만 노출 */
  coins: number[];
  picks: number[];
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

export interface ViperRound {
  amount: number;
  level: 'easy' | 'medium' | 'hard' | 'expert';
  /** 미리 정해진 주사위 (굴림마다 2개). UI에는 굴린 것까지만 노출 */
  dice: number[];
  rolls: number;
  pos: number;
  /** 누적 배율 (RTP 적용 전) */
  prod: number;
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

export interface BalloonRound {
  amount: number;
  level: 'easy' | 'medium' | 'hard' | 'expert';
  /** 터지는 펌프 (UI에는 끝날 때까지 노출하지 않음) */
  pop: number;
  pumps: number;
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

/** DEADLOCK 한 발 (by: 쏜 쪽, at: 맞은 쪽 · p 플레이어 / d 딜러) */
export interface DlShot {
  by: 'p' | 'd';
  at: 'p' | 'd';
  live: boolean;
}

export interface DeadlockRound {
  amount: number;
  /** 미리 정해진 탄창 (판마다 [공포탄 float, 실탄 위치 float]). UI에는 끝날 때까지 노출하지 않음 */
  chambers: number[];
  /** 몇 번째 판 (0부터) */
  round: number;
  /** 이번 판 시작 공포탄 수 (공개) */
  blanks: number;
  /** 이번 판 남은 공포탄 */
  left: number;
  /** 이번 판에 쏜 발 수 */
  fired: number;
  /** 누적 배수 (RTP 적용 전) */
  mult: number;
  /** turn: 내 턴 · won: 딜러를 쓰러뜨림 (다음 판 또는 캐시아웃) */
  phase: 'turn' | 'won';
  kills: number;
  shots: number;
  /** 이번 판에 쏜 기록 */
  log: DlShot[];
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

export interface BjHand {
  cards: HiloCard[];
  /** 이 손에 걸린 금액 (더블하면 두 배) */
  amount: number;
  doubled?: boolean;
  done?: boolean;
}

export interface BlackjackRound {
  /** 처음 건 금액 */
  amount: number;
  hands: BjHand[];
  /** 지금 진행 중인 손 */
  idx: number;
  /** [0] 오픈 카드, [1] 히든 카드 (끝나기 전에는 화면에 보내지 않는다) */
  dealer: HiloCard[];
  /** 미리 뽑은 카드 (화면에 보내지 않는다) */
  deck: HiloCard[];
  cursor: number;
  split?: boolean;
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

export interface YachtRound {
  amount: number;
  /** 지금 주사위 눈 (1–6) */
  faces: number[];
  /** 잡아 둔 주사위 (다음에 굴릴 때 그대로) */
  held: boolean[];
  /** 이번 턴에 굴린 횟수 (1–3) */
  roll: number;
  /** 몇 번째 턴 (0–11) */
  turn: number;
  /** 점수판 (요트 족보 순서, 안 적은 칸은 null) */
  card: (number | null)[];
  /** 미리 정해진 주사위 눈 순서 (화면에 보내지 않는다) */
  pool: number[];
  cursor: number;
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
  startedAt: number;
}

export interface ActiveGames {
  mines?: MinesRound;
  hilo?: HiloRound;
  crash?: CrashRound;
  chicken?: ChickenRound;
  flip?: FlipRound;
  viper?: ViperRound;
  balloon?: BalloonRound;
  deadlock?: DeadlockRound;
  blackjack?: BlackjackRound;
  yacht?: YachtRound;
}

// ── 바이너리 ─────────────────────────────────────────────────

export interface BinaryPosition {
  id: string;
  symbol: string;
  direction: 'up' | 'down';
  amount: number;
  payout: number; // 배당 (예: 1.95)
  strike: number;
  openedAt: number;
  expiresAt: number;
}

export interface GameState {
  version: 2;
  createdAt: number;
  /** 사용 가능 잔고 (증거금·베팅 제외) */
  balance: number;
  positions: Record<string, Position>;
  orders: Order[];
  leverage: Record<string, number>;
  lastAttendDay: string | null;
  /** 누적 출석 횟수 (초대키 생성 조건) */
  attendCount?: number;
  boxes: number;
  /** 다음 상자 충전 시각. 슬롯이 가득 차면 null */
  nextBoxAt: number | null;
  /** 오늘(KST) 연 랜덤박스 수 — boxDay 가 오늘이 아니면 0 */
  /** 머니박스에 모인 끝전 (0.01 USDT 미만 조각들) */
  moneyBox?: number;
  boxDay?: string;
  boxDayCount?: number;
  trades: TradeRecord[];
  ledger: LedgerEntry[];
  bets: BetRecord[];
  fair: FairState;
  active: ActiveGames;
  binary: BinaryPosition[];
  /** 농장 (처음 들어가면 생성) */
  farm?: import('../farm/farm').FarmState;
  /** 오늘(KST) 브라우저 영상 시청 시간 · 받은 보너스 단계 · 마지막 신호 시각 */
  /** 야간 보너스를 받은 날 (KST) */
  nightDay?: string;
  /** DEADLOCK 을 한 날 (KST 날짜) — 하루 한 번 */
  deadlockDay?: string;
  /** 반영한 유물 판매 대금 id (같은 대금을 두 번 받지 않게, 최근 것만) */
  relicPaid?: string[];
  watch?: { day: string; sec: number; paid: number; at: number; box?: boolean };
  /** 아직 안 연 영상 시청 보너스 상자 */
  watchBoxes?: number;
  /** 누적 경험치 */
  xp?: number;
  /** 레벨 패스에서 보상을 받은 마지막 레벨 (없으면 지금 레벨까지 받은 것으로 본다: 예전에는 자동 지급) */
  levelClaimed?: number;
  /** 진열한 유물 특성으로 얻는 게임별 추가 경험치 % (서버가 계산해 넣음) */
  xpBoost?: Partial<Record<string, number>>;
  /** 초대 보상 등으로 받은 상자 (파산 · 하루 한도와 상관없음) */
  freeBoxes?: number;
  /** 출석 조건을 채워 초대자 보상을 서버에 알렸는지 */
  inviteQ?: boolean;
  /** 이미 받은 초대 보상 (초대받은 아이디) */
  invitePaid?: string[];
  /** 마지막으로 가격 체크(틱)를 수행한 시각 */
  lastSeen: number;
  stats: {
    realized: number;
    liquidations: number;
    boxesOpened: number;
    bestTrade: number;
    wagered: number;
    betCount: number;
    betProfit: number;
    bestMultiplier: number;
    /** 지금 이어지는 연승 (수익 난 베팅 연속) */
    streak?: number;
    /** 최장 연승 */
    bestStreak?: number;
  };
}

export interface PriceMap {
  [symbol: string]: { last?: number; mark?: number };
}

export type GameEvent = { kind: 'info' | 'success' | 'warn' | 'danger'; text: string };
