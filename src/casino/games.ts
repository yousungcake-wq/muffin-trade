/**
 * 카지노 게임 규칙 (순수 함수). 입력 float 은 fair.ts 에서 생성한 [0,1) 실수.
 * 모든 게임의 이론 RTP 는 99% (하우스 엣지 1%). 배당표는 자체 공식으로 계산.
 */
import { HOUSE_EDGE } from '../engine/config';
import type { HiloCard, HiloGuess } from '../engine/types';

const RTP = 1 - HOUSE_EDGE;
const floorTo = (x: number, d: number) => Math.floor(x * 10 ** d) / 10 ** d;

// ── Dice ─────────────────────────────────────────────────────

export const DICE_MIN_CHANCE = 0.01;
export const DICE_MAX_CHANCE = 98;

export function diceRoll(f: number): number {
  return Math.floor(f * 10001) / 100;
}

export function diceChance(target: number, over: boolean): number {
  return over ? 100 - target : target;
}

export function diceMultiplier(chance: number): number {
  return floorTo((RTP * 100) / chance, 4);
}

export function diceWin(roll: number, target: number, over: boolean): boolean {
  return over ? roll > target : roll < target;
}

// ── Limbo / Crash ────────────────────────────────────────────

export const LIMBO_MAX = 1_000_000;

/** P(결과 ≥ x) = 0.99 / x. 0.99 미만이면 1.00 (즉시 패배) */
export function limboResult(f: number): number {
  const v = Math.floor((100 * RTP) / (1 - f)) / 100;
  return Math.min(LIMBO_MAX, Math.max(1, v));
}

export const crashPoint = limboResult;

/** 크래시 배당 곡선: m(t) = e^(k·t) */
export const CRASH_K = 0.00006; // per ms → 2x ≈ 11.6s, 10x ≈ 38s
export function crashMultiplierAt(elapsedMs: number): number {
  return Math.floor(Math.exp(CRASH_K * Math.max(0, elapsedMs)) * 100) / 100;
}
export function crashTimeFor(multiplier: number): number {
  return Math.log(multiplier) / CRASH_K;
}

// ── Mines ────────────────────────────────────────────────────

export const MINES_TILES = 25;

/** 지뢰 배치: 부분 Fisher–Yates */
export function minesLayout(fs: number[], mines: number): number[] {
  const pool = Array.from({ length: MINES_TILES }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < mines; i++) out.push(pool.splice(Math.floor(fs[i] * pool.length), 1)[0]);
  return out;
}

export function minesMultiplier(mines: number, safeRevealed: number): number {
  let m = RTP;
  for (let i = 0; i < safeRevealed; i++) m *= (MINES_TILES - i) / (MINES_TILES - mines - i);
  return safeRevealed === 0 ? 1 : floorTo(m, 4);
}

// ── HiLo ─────────────────────────────────────────────────────

export function hiloCard(f: number): HiloCard {
  const idx = Math.floor(f * 52);
  return { rank: (idx % 13) + 1, suit: Math.floor(idx / 13) };
}

export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/** 현재 카드에서 고를 수 있는 선택지와 확률 */
export function hiloOptions(rank: number): { guess: HiloGuess; p: number; label: string }[] {
  if (rank === 1)
    return [
      { guess: 'higher', p: 12 / 13, label: '높음' },
      { guess: 'same', p: 1 / 13, label: '같음' },
    ];
  if (rank === 13)
    return [
      { guess: 'lower', p: 12 / 13, label: '낮음' },
      { guess: 'same', p: 1 / 13, label: '같음' },
    ];
  return [
    { guess: 'hi', p: (14 - rank) / 13, label: '높거나 같음' },
    { guess: 'lo', p: rank / 13, label: '낮거나 같음' },
  ];
}

export function hiloStepMultiplier(p: number): number {
  return RTP / p;
}

/** 공정 배율(엣지 적용 전) 누적: 맞힌 선택지마다 1/p. 건너뛰기는 1 */
export function hiloFair(cards: HiloCard[], guesses: HiloGuess[]): number {
  let prod = 1;
  guesses.forEach((g, i) => {
    if (g === 'skip') return;
    const o = hiloOptions(cards[i].rank).find((x) => x.guess === g);
    if (o) prod /= o.p;
  });
  return prod;
}

/** 실제 배율: 엣지 1% 는 연속 전체에 한 번만 적용 */
export function hiloMultiplier(fair: number): number {
  return fair <= 1 ? 1 : Math.floor(RTP * fair * 1e6) / 1e6;
}

export function hiloCorrect(guess: HiloGuess, cur: number, next: number): boolean {
  switch (guess) {
    case 'higher':
      return next > cur;
    case 'lower':
      return next < cur;
    case 'same':
      return next === cur;
    case 'hi':
      return next >= cur;
    case 'lo':
      return next <= cur;
    default:
      return true;
  }
}

// ── 이항 / 초기하 ─────────────────────────────────────────────

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** 배당표 게임(플링코·케노)의 목표 RTP. 반올림 뒤에도 98–99% 안에 들도록 가운데로 */
const TABLE_RTP = 0.987;

function niceRound(v: number): number {
  if (v >= 100) return Math.round(v);
  if (v >= 10) return Math.round(v * 10) / 10;
  return Math.round(v * 100) / 100;
}

// ── Plinko ───────────────────────────────────────────────────

export type PlinkoRisk = 'low' | 'medium' | 'high';
export const PLINKO_ROWS = [8, 9, 10, 11, 12, 13, 14, 15, 16];

const PLINKO_SHAPE: Record<PlinkoRisk, { center: number; edge8: number; edge16: number }> = {
  low: { center: 0.5, edge8: 5, edge16: 16 },
  medium: { center: 0.4, edge8: 12, edge16: 120 },
  high: { center: 0.2, edge8: 28, edge16: 1000 },
};

export function plinkoProbs(rows: number): number[] {
  return Array.from({ length: rows + 1 }, (_, k) => choose(rows, k) / 2 ** rows);
}

const plinkoCache = new Map<string, number[]>();

/**
 * 배당표: mult(k) = c + (E − c)·x^q, x = |k − R/2| / (R/2).
 * 중앙값 c 와 끝값 E 를 고정하고 RTP 가 99% 가 되는 지수 q 를 이분법으로 찾는다.
 */
export function plinkoTable(rows: number, risk: PlinkoRisk): number[] {
  const key = rows + risk;
  const hit = plinkoCache.get(key);
  if (hit) return hit;
  const { center: c, edge8, edge16 } = PLINKO_SHAPE[risk];
  const E = edge8 * (edge16 / edge8) ** ((rows - 8) / 8);
  const P = plinkoProbs(rows);
  const half = rows / 2;
  const make = (q: number) => P.map((_, k) => niceRound(c + (E - c) * (Math.abs(k - half) / half) ** q));
  const rtp = (t: number[]) => t.reduce((s, m, k) => s + m * P[k], 0);
  // 반올림한 표 기준으로 TABLE_RTP 에 맞춘다 (98–99% 범위 안)
  let lo = 0.05;
  let hi = 30;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (rtp(make(mid)) > TABLE_RTP) lo = mid;
    else hi = mid;
  }
  const table = make(rtp(make(lo)) <= RTP ? lo : hi);
  plinkoCache.set(key, table);
  return table;
}

export function plinkoRtp(rows: number, risk: PlinkoRisk): number {
  const P = plinkoProbs(rows);
  return plinkoTable(rows, risk).reduce((s, m, k) => s + m * P[k], 0);
}

/** 공의 경로: 각 줄에서 f < 0.5 이면 왼쪽(0), 아니면 오른쪽(1). 최종 칸 = 오른쪽 횟수 */
export function plinkoPath(fs: number[], rows: number): { path: number[]; bucket: number } {
  const path = fs.slice(0, rows).map((f) => (f < 0.5 ? 0 : 1));
  return { path, bucket: path.reduce((a: number, b) => a + b, 0) };
}

// ── Keno ─────────────────────────────────────────────────────

export type KenoRisk = 'classic' | 'low' | 'medium' | 'high';
export const KENO_NUMBERS = 40;
export const KENO_DRAWS = 10;
export const KENO_MAX_PICKS = 10;

const KENO_SHAPE: Record<KenoRisk, { minFrac: number; growth: number }> = {
  low: { minFrac: 0.25, growth: 1.9 },
  classic: { minFrac: 0.34, growth: 2.7 },
  medium: { minFrac: 0.42, growth: 3.6 },
  high: { minFrac: 0.5, growth: 5.2 },
};

export function kenoProbs(picks: number): number[] {
  const total = choose(KENO_NUMBERS, KENO_DRAWS);
  return Array.from({ length: picks + 1 }, (_, h) => (choose(picks, h) * choose(KENO_NUMBERS - picks, KENO_DRAWS - h)) / total);
}

const kenoCache = new Map<string, number[]>();

/** 배당표: hmin 미만 0, 이후 A·g^(h−hmin). A 는 RTP 99% 가 되도록 결정 */
export function kenoTable(picks: number, risk: KenoRisk): number[] {
  const key = picks + risk;
  const hit = kenoCache.get(key);
  if (hit) return hit;
  const { minFrac, growth } = KENO_SHAPE[risk];
  const hmin = Math.max(1, Math.ceil(picks * minFrac));
  const P = kenoProbs(picks);
  const make = (A: number) => P.map((_, h) => (h < hmin ? 0 : niceRound(Math.min(1_000_000, A * growth ** (h - hmin)))));
  const rtp = (t: number[]) => t.reduce((s, m, h) => s + m * P[h], 0);
  let lo = 0;
  let hi = 1e7;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (rtp(make(mid)) > TABLE_RTP) hi = mid;
    else lo = mid;
  }
  const table = make(lo);
  kenoCache.set(key, table);
  return table;
}

export function kenoRtp(picks: number, risk: KenoRisk): number {
  const P = kenoProbs(picks);
  return kenoTable(picks, risk).reduce((s, m, h) => s + m * P[h], 0);
}

/** 1–40 중 10개 추첨 (부분 Fisher–Yates) */
export function kenoDraw(fs: number[]): number[] {
  const pool = Array.from({ length: KENO_NUMBERS }, (_, i) => i + 1);
  const out: number[] = [];
  for (let i = 0; i < KENO_DRAWS; i++) out.push(pool.splice(Math.floor(fs[i] * pool.length), 1)[0]);
  return out;
}

// ── Chicken (차선 건너기) ─────────────────────────────────────
// 차선마다 25칸 중 c칸에 차가 온다고 보고, 건널 때마다 (25-c)/25 확률로 살아남는다.

export type ChickenLevel = 'easy' | 'medium' | 'hard' | 'expert';
export const CHICKEN: Record<ChickenLevel, { cars: number; lanes: number; label: string }> = {
  easy: { cars: 1, lanes: 24, label: '쉬움' },
  medium: { cars: 3, lanes: 20, label: '보통' },
  hard: { cars: 5, lanes: 16, label: '어려움' },
  expert: { cars: 10, lanes: 10, label: '극한' },
};
export const CHICKEN_LEVELS = Object.keys(CHICKEN) as ChickenLevel[];

/** 첫 번째로 차에 치이는 차선 (0부터). 끝까지 안전하면 lanes */
export function chickenDeath(fs: number[], level: ChickenLevel): number {
  const { cars, lanes } = CHICKEN[level];
  for (let i = 0; i < lanes; i++) if (fs[i] < cars / 25) return i;
  return lanes;
}

export function chickenMultiplier(level: ChickenLevel, crossed: number): number {
  if (crossed <= 0) return 1;
  const { cars } = CHICKEN[level];
  return floorTo(RTP * (25 / (25 - cars)) ** crossed, 2);
}

// ── Moles (두더지) ───────────────────────────────────────────
// 9개 구멍 중 m곳에서 두더지가 나온다. 고른 구멍에 전부 두더지가 있으면 승리.

export const MOLES_HOLES = 9;

export function molesLayout(fs: number[], moles: number): number[] {
  const pool = Array.from({ length: MOLES_HOLES }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < moles; i++) out.push(pool.splice(Math.floor(fs[i] * pool.length), 1)[0]);
  return out;
}

/** 두더지 m마리, 구멍 n개 선택 시 배당 (n > m 이면 0) */
export function molesMultiplier(moles: number, picks: number): number {
  if (picks < 1 || picks > moles) return 0;
  return floorTo((RTP * choose(MOLES_HOLES, picks)) / choose(moles, picks), 2);
}

// ── Flip (동전) ─────────────────────────────────────────────

export const FLIP_MAX = 20;
/** 0 = 앞면, 1 = 뒷면 */
export const flipCoin = (f: number) => (f < 0.5 ? 0 : 1);
export function flipMultiplier(wins: number): number {
  return wins <= 0 ? 1 : floorTo(RTP * 2 ** wins, 2);
}

// ── Viper (뱀 보드) ─────────────────────────────────────────
// 12칸 원형 보드. 6칸 무늬를 두 번 반복한다 (0번 칸 = 출발, 배율 1).
// 주사위 두 개의 합을 6으로 나눈 나머지는 균등(각 6/36)하므로, 어느 칸에 있든
// 다음 칸 배율의 기댓값 = 무늬 평균 = 1. 그래서 언제 멈춰도 RTP 는 정확히 99%.
// 배율 0 = 뱀 (그 판 끝).

export type ViperLevel = 'easy' | 'medium' | 'hard' | 'expert';
export const VIPER_TILES = 12;
/** 한 판 최대 굴림 (닿으면 자동 캐시아웃) */
export const VIPER_ROLLS = 100;
export const VIPER: Record<ViperLevel, { pattern: number[]; label: string }> = {
  easy: { pattern: [1, 1.2, 1.1, 0, 1.3, 1.4], label: '쉬움' },
  medium: { pattern: [1, 1.5, 0, 1.3, 0, 2.2], label: '보통' },
  hard: { pattern: [1, 2, 0, 3, 0, 0], label: '어려움' },
  expert: { pattern: [1, 0, 0, 5, 0, 0], label: '극한' },
};
export const VIPER_LEVELS = Object.keys(VIPER) as ViperLevel[];

export function viperBoard(level: ViperLevel): number[] {
  const p = VIPER[level].pattern;
  return [...p, ...p];
}

/** 굴림 i 의 주사위 두 개 (float 2i, 2i+1) */
export function viperDice(fs: number[], i: number): [number, number] {
  return [1 + Math.floor(fs[2 * i] * 6), 1 + Math.floor(fs[2 * i + 1] * 6)];
}

/** 미리 정해진 주사위로 굴림 n번을 진행: 위치·누적 배율(RTP 적용 전)·뱀에 물렸는지 */
export function viperWalk(level: ViperLevel, dice: number[], n: number): { pos: number; prod: number; dead: boolean; path: number[] } {
  const board = viperBoard(level);
  let pos = 0;
  let prod = 1;
  const path: number[] = [];
  for (let i = 0; i < n; i++) {
    pos = (pos + dice[2 * i] + dice[2 * i + 1]) % VIPER_TILES;
    path.push(pos);
    prod *= board[pos];
    if (board[pos] === 0) return { pos, prod: 0, dead: true, path };
  }
  return { pos, prod, dead: false, path };
}

export function viperMultiplier(prod: number): number {
  return prod <= 0 ? 0 : floorTo(RTP * prod, 2);
}

// ── Balloon (풍선 펌프) ─────────────────────────────────────
// 25칸 중 핀 p개. 펌프 한 번 = 남은 칸 하나를 고르는 것과 같다 (마인과 같은 수학).

export type BalloonLevel = 'easy' | 'medium' | 'hard' | 'expert';
export const BALLOON_SLOTS = 25;
export const BALLOON: Record<BalloonLevel, { pins: number; label: string }> = {
  easy: { pins: 1, label: '쉬움' },
  medium: { pins: 3, label: '보통' },
  hard: { pins: 5, label: '어려움' },
  expert: { pins: 10, label: '극한' },
};
export const BALLOON_LEVELS = Object.keys(BALLOON) as BalloonLevel[];

export const balloonMax = (level: BalloonLevel) => BALLOON_SLOTS - BALLOON[level].pins;

/** 몇 번째 펌프(0부터)에서 터지는지. 끝까지 안 터지면 balloonMax */
export function balloonPop(fs: number[], level: BalloonLevel): number {
  const { pins } = BALLOON[level];
  for (let i = 0; i < balloonMax(level); i++) if (fs[i] < pins / (BALLOON_SLOTS - i)) return i;
  return balloonMax(level);
}

export function balloonMultiplier(level: BalloonLevel, pumps: number): number {
  if (pumps <= 0) return 1;
  const { pins } = BALLOON[level];
  return floorTo((RTP * choose(BALLOON_SLOTS, pumps)) / choose(BALLOON_SLOTS - pins, pumps), 2);
}

// ── DEADLOCK (새벽 1–4시, 하루 한 번) ───────────────────────────
// 탄창: 공포탄 4·5·6발 중 하나 + 실탄 1발. 내 턴에 나를 쏘거나 딜러를 쏜다.
// 모든 행동은 '공정한 내기'(다음 배수의 기댓값 = 지금 배수)라서 언제 캐시아웃해도 RTP 는 99%.
//  - 나를 쏨, 공포탄(남은 공포탄 b): ×(b+1)/b            실탄이면 사망
//  - 딜러를 쏨, 실탄: ×(b+1 − 0.8·(b−1))                  딜러 사망 → 다음 판 또는 캐시아웃
//    공포탄: ×0.8, 이어서 딜러가 나를 쏨 (살 확률 (b−1)/b)
//    검산: 1/(b+1)·k + b/(b+1)·(b−1)/b·0.8 = 1
// 하우스 엣지 1% 는 캐시아웃 때 한 번만. 지급 상한 10,000× — 넘으면 딜러가 사라지고 자동 정산.
export const DL_BLANKS = [4, 5, 6] as const;
export const DL_MISS = 0.8;
export const DL_CAP = 10_000;
/** 미리 정해 두는 판 수 (한 판을 살아서 넘길 확률이 0.6 아래라 사실상 닿지 않는다) */
export const DL_ROUNDS = 100;
/** 열리는 시간 (KST, 시) */
export const DL_FROM = 1;
export const DL_TO = 4;

/** r번째 판의 탄창: 공포탄 수, 실탄 위치(0부터, 쏜 순서) */
export function dlChamber(fs: number[], r: number): { blanks: number; live: number } {
  const blanks = DL_BLANKS[Math.min(2, Math.floor(fs[2 * r] * 3))];
  return { blanks, live: Math.min(blanks, Math.floor(fs[2 * r + 1] * (blanks + 1))) };
}
/** 남은 공포탄 b 일 때 나를 쏴서 살면 곱해지는 배수 */
export const dlSelf = (b: number) => (b + 1) / b;
/** 남은 공포탄 b 일 때 딜러를 쏴서 실탄이면 곱해지는 배수 */
export const dlKill = (b: number) => (b <= 0 ? 1 : b + 1 - DL_MISS * (b - 1));
/** 캐시아웃 배당: 0.99 × 누적 배수 (내림), 상한 10,000 */
export const dlPay = (m: number) => Math.min(DL_CAP, Math.floor(RTP * m * 100 + 1e-9) / 100);
/** 지금 배수로 상한에 닿았나 (딜러가 사라짐) */
/** 다음 한 발로 오를 수 있는 최대 배수 (남은 공포탄 b 기준) */
export const dlMaxStep = (b: number) => Math.max(dlKill(b), b > 0 ? dlSelf(b) : 1);
/**
 * 딜러가 사라지는가: 다음 한 발이 상한을 넘길 수 있으면, 쏘기 전에 사라지고 지금 배수로 정산.
 * 공정한 내기를 '언제 멈추든' 기댓값이 같으므로 어떤 전략이든 RTP 99% 가 유지된다.
 */
export const dlVanish = (m: number, b: number) => RTP * m * dlMaxStep(b) >= DL_CAP;
