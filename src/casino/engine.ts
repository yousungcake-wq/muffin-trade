/**
 * 카지노 · 바이너리 상태 전이 (순수 함수). float 은 호출자가 공정성 시드로 미리 계산해 넘긴다.
 * 모든 함수는 GameState 복제본(draft)을 변경하며 규칙 위반 시 GameError 를 던진다.
 */
import { BINARY_DURATIONS, BINARY_MIN, BINARY_PAYOUT, BINARY_SYMBOLS, MAX_BET, MAX_BINARY, MIN_BET } from '../engine/config';
import { GameError, debit, kstHour, settleBet } from '../engine/game';
import { dayKey } from '../lib/time';
import type { BetRecord, BinaryPosition, BjHand, DlShot, GameId, GameState, HiloCard, HiloGuess, YachtRound } from '../engine/types';
import { uid } from '../lib/rng';
import * as R from './games';
import * as S from './slot';
import * as K from './cards';
import * as Y from './yacht';
import * as T from './trio';

export interface Meta {
  nonce: number;
  clientSeed: string;
  serverSeedHash: string;
}

const fmtM = (m: number) => m.toFixed(2) + 'x';

function checkAmount(amount: number, min = MIN_BET) {
  if (!isFinite(amount)) throw new GameError('베팅 금액을 확인해 주세요.');
  if (amount < min - 1e-9) throw new GameError(`최소 베팅은 ${min} USDT 예요.`);
  if (amount > MAX_BET) throw new GameError(`최대 베팅은 ${MAX_BET.toLocaleString()} USDT 예요.`);
}

function instant(s: GameState, game: GameId, amount: number, multiplier: number, detail: string, meta: Meta, now: number, result?: number, max = false): BetRecord {
  checkAmount(amount);
  debit(s, amount);
  return settleBet(s, { time: now, game, amount, multiplier, detail, result, ...(max && multiplier > 0 ? { max: true } : {}), ...meta });
}

// ── Dice ─────────────────────────────────────────────────────

export interface DiceInput {
  amount: number;
  target: number;
  over: boolean;
}

export function betDice(s: GameState, inp: DiceInput, fs: number[], meta: Meta, now: number) {
  const chance = R.diceChance(inp.target, inp.over);
  if (!(chance >= R.DICE_MIN_CHANCE && chance <= R.DICE_MAX_CHANCE)) throw new GameError('승리 확률은 0.01% ~ 98% 사이여야 해요.');
  const roll = R.diceRoll(fs[0]);
  const win = R.diceWin(roll, inp.target, inp.over);
  const mult = R.diceMultiplier(chance);
  const rec = instant(s, 'dice', inp.amount, win ? mult : 0, `${roll.toFixed(2)} ${inp.over ? '>' : '<'} ${inp.target.toFixed(2)}`, meta, now, roll, chance <= R.DICE_MIN_CHANCE + 1e-9);
  return { rec, roll, win };
}

// ── Limbo ────────────────────────────────────────────────────

export function betLimbo(s: GameState, inp: { amount: number; target: number }, fs: number[], meta: Meta, now: number) {
  if (!(inp.target >= 1.01 && inp.target <= R.LIMBO_MAX)) throw new GameError('목표 배당은 1.01x 이상이어야 해요.');
  const result = R.limboResult(fs[0]);
  const win = result >= inp.target;
  const rec = instant(s, 'limbo', inp.amount, win ? inp.target : 0, `${fmtM(result)} / 목표 ${fmtM(inp.target)}`, meta, now, result, inp.target >= R.LIMBO_MAX);
  return { rec, result, win };
}

// ── Booster (카드 팩) ─────────────────────────────────────────

export function betBooster(s: GameState, inp: { amount: number }, fs: number[], meta: Meta, now: number) {
  if (fs.length < T.BOOSTER_CARDS_PER_PACK) throw new GameError('결과를 만들지 못했어요.');
  const cards = fs.slice(0, T.BOOSTER_CARDS_PER_PACK).map(T.boosterCard);
  const mult = T.boosterSum(cards);
  const best = Math.max(...cards.map((c) => c.tier));
  const names = cards.filter((c) => c.tier >= 2).map((c) => T.BOOSTER_TIERS[c.tier].cards[c.idx].name);
  const rec = instant(s, 'booster', inp.amount, mult, `${fmtM(mult)}${names.length ? ' · ' + names.join(', ') : ''}`, meta, now, mult, best === T.BOOSTER_TIERS.length - 1);
  return { rec, cards };
}

// ── Gems ─────────────────────────────────────────────────────

export function betGems(s: GameState, inp: { amount: number }, fs: number[], meta: Meta, now: number) {
  if (fs.length < T.GEM_COUNT) throw new GameError('결과를 만들지 못했어요.');
  const gems = fs.slice(0, T.GEM_COUNT).map(T.gemOf);
  const hand = T.gemHand(gems);
  const mult = T.GEM_PAY[hand];
  const rec = instant(s, 'gems', inp.amount, mult, `${T.GEM_HAND_LABEL[hand]} · ${fmtM(mult)}`, meta, now, mult, hand === 'five');
  return { rec, gems, hand };
}

// ── Dig ──────────────────────────────────────────────────────

export function betDig(s: GameState, inp: { amount: number; target: number; drill: number }, fs: number[], meta: Meta, now: number) {
  if (!(inp.target >= T.DIG_MIN && inp.target <= T.DIG_MAX)) throw new GameError('목표 배당은 1.01x 이상이어야 해요.');
  if (!(Number.isInteger(inp.drill) && inp.drill >= 0 && inp.drill < T.DIG_DRILLS)) throw new GameError('드릴을 골라 주세요.');
  if (fs.length < T.DIG_DRILLS) throw new GameError('결과를 만들지 못했어요.');
  const depths = fs.slice(0, T.DIG_DRILLS).map(T.digDepth);
  const result = depths[inp.drill];
  const win = result >= inp.target;
  const rec = instant(s, 'dig', inp.amount, win ? inp.target : 0, `${inp.drill + 1}번 드릴 ${fmtM(result)} / 목표 ${fmtM(inp.target)}`, meta, now, result, inp.target >= T.DIG_MAX);
  return { rec, depths, result, win };
}

// ── Plinko ───────────────────────────────────────────────────

export function betPlinko(s: GameState, inp: { amount: number; rows: number; risk: R.PlinkoRisk }, fs: number[], meta: Meta, now: number) {
  if (!R.PLINKO_ROWS.includes(inp.rows)) throw new GameError('줄 수는 8~16 이어야 해요.');
  const { path, bucket } = R.plinkoPath(fs, inp.rows);
  const table = R.plinkoTable(inp.rows, inp.risk);
  const mult = table[bucket];
  const rec = instant(s, 'plinko', inp.amount, mult, `${inp.rows}줄 · ${inp.risk} · ${fmtM(mult)}`, meta, now, undefined, mult >= Math.max(...table));
  return { rec, path, bucket };
}

// ── Keno ─────────────────────────────────────────────────────

export function betKeno(s: GameState, inp: { amount: number; picks: number[]; risk: R.KenoRisk }, fs: number[], meta: Meta, now: number) {
  const picks = [...new Set(inp.picks)];
  if (picks.length < 1 || picks.length > R.KENO_MAX_PICKS) throw new GameError('숫자를 1~10개 골라 주세요.');
  if (picks.some((n) => !(n >= 1 && n <= R.KENO_NUMBERS))) throw new GameError('1~40 사이 숫자만 고를 수 있어요.');
  const drawn = R.kenoDraw(fs);
  const hits = picks.filter((n) => drawn.includes(n)).length;
  const table = R.kenoTable(picks.length, inp.risk);
  const mult = table[hits];
  const rec = instant(s, 'keno', inp.amount, mult, `${hits}/${picks.length} 적중 · ${inp.risk}`, meta, now, undefined, mult >= Math.max(...table));
  return { rec, drawn, hits };
}

// ── Mines ────────────────────────────────────────────────────

function busy(s: GameState, game: keyof GameState['active']) {
  if (s.active[game]) throw new GameError('진행 중인 게임을 먼저 끝내 주세요.');
}

export function startMines(s: GameState, inp: { amount: number; mines: number }, fs: number[], meta: Meta, now: number) {
  busy(s, 'mines');
  checkAmount(inp.amount);
  if (!(Number.isInteger(inp.mines) && inp.mines >= 1 && inp.mines <= 24)) throw new GameError('지뢰 수는 1~24개예요.');
  debit(s, inp.amount);
  s.active.mines = { amount: inp.amount, mines: inp.mines, layout: R.minesLayout(fs, inp.mines), revealed: [], ...meta, startedAt: now };
  return s.active.mines;
}

export function revealMine(s: GameState, tile: number, now: number): { hit: boolean; rec?: BetRecord } {
  const g = s.active.mines;
  if (!g) throw new GameError('진행 중인 마인 게임이 없어요.');
  if (!(tile >= 0 && tile < R.MINES_TILES) || g.revealed.includes(tile)) throw new GameError('이미 연 칸이에요.');
  if (g.layout.includes(tile)) {
    g.revealed.push(tile);
    const rec = finishMines(s, 0, now);
    return { hit: true, rec };
  }
  g.revealed.push(tile);
  if (g.revealed.length >= R.MINES_TILES - g.mines) return { hit: false, rec: finishMines(s, R.minesMultiplier(g.mines, g.revealed.length), now) };
  return { hit: false };
}

export function cashoutMines(s: GameState, now: number): BetRecord {
  const g = s.active.mines;
  if (!g) throw new GameError('진행 중인 마인 게임이 없어요.');
  if (!g.revealed.length) throw new GameError('최소 한 칸은 열어야 캐시아웃할 수 있어요.');
  return finishMines(s, R.minesMultiplier(g.mines, g.revealed.length), now);
}

function finishMines(s: GameState, mult: number, now: number): BetRecord {
  const g = s.active.mines!;
  delete s.active.mines;
  const safe = g.revealed.filter((t) => !g.layout.includes(t)).length;
  return settleBet(s, {
    time: now,
    game: 'mines',
    amount: g.amount,
    multiplier: mult,
    detail: `지뢰 ${g.mines} · ${safe}칸 · ${mult ? fmtM(mult) : '폭발'}`,
    ...(mult > 0 && safe === R.MINES_TILES - g.mines ? { max: true } : {}),
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

/** 끝난 마인 게임 화면용 (지뢰 공개) */
export interface MinesResult {
  layout: number[];
  revealed: number[];
  mines: number;
  hit: boolean;
}

// ── HiLo ─────────────────────────────────────────────────────

export function startHilo(s: GameState, amount: number, fs: number[], meta: Meta, now: number) {
  busy(s, 'hilo');
  checkAmount(amount);
  debit(s, amount);
  s.active.hilo = { amount, cards: [R.hiloCard(fs[0])], guesses: [], multiplier: 1, cursor: 0, ...meta, startedAt: now };
  return s.active.hilo;
}

/** next: 덱의 cursor+1 번째 카드 (float index cursor+1) */
export function guessHilo(s: GameState, guess: HiloGuess, next: HiloCard, now: number): { correct: boolean; rec?: BetRecord } {
  const g = s.active.hilo;
  if (!g) throw new GameError('진행 중인 하이로 게임이 없어요.');
  const cur = g.cards[g.cards.length - 1];
  g.cursor++;
  g.cards.push(next);
  g.guesses.push(guess);
  if (guess === 'skip') return { correct: true };
  const opt = R.hiloOptions(cur.rank).find((o) => o.guess === guess);
  if (!opt) throw new GameError('고를 수 없는 선택지예요.');
  if (!R.hiloCorrect(guess, cur.rank, next.rank)) return { correct: false, rec: finishHilo(s, 0, now) };
  g.multiplier = R.hiloMultiplier(R.hiloFair(g.cards, g.guesses));
  return { correct: true };
}

export function cashoutHilo(s: GameState, now: number): BetRecord {
  const g = s.active.hilo;
  if (!g) throw new GameError('진행 중인 하이로 게임이 없어요.');
  if (!(g.multiplier > 1)) throw new GameError('한 번 이상 맞혀야 캐시아웃할 수 있어요.');
  return finishHilo(s, Math.floor(g.multiplier * 100) / 100, now);
}

function finishHilo(s: GameState, mult: number, now: number): BetRecord {
  const g = s.active.hilo!;
  delete s.active.hilo;
  const right = g.guesses.filter((x) => x !== 'skip').length - (mult ? 0 : 1);
  return settleBet(s, {
    time: now,
    game: 'hilo',
    amount: g.amount,
    multiplier: mult,
    detail: `${right}회 적중 · ${mult ? fmtM(mult) : '실패'}`,
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

// ── Crash ────────────────────────────────────────────────────

export const CRASH_DELAY = 1500; // 시작 전 대기 (ms)

export function startCrash(s: GameState, inp: { amount: number; autoCashout?: number }, fs: number[], meta: Meta, now: number) {
  busy(s, 'crash');
  checkAmount(inp.amount);
  if (inp.autoCashout !== undefined && !(inp.autoCashout >= 1.01)) throw new GameError('자동 캐시아웃은 1.01x 이상이어야 해요.');
  debit(s, inp.amount);
  s.active.crash = { amount: inp.amount, startAt: now + CRASH_DELAY, crashPoint: R.crashPoint(fs[0]), autoCashout: inp.autoCashout, ...meta };
  return s.active.crash;
}

/** 시간 경과 처리: 자동 캐시아웃 또는 폭발 */
export function resolveCrash(s: GameState, now: number): BetRecord | undefined {
  const g = s.active.crash;
  if (!g || now < g.startAt) return;
  const m = R.crashMultiplierAt(now - g.startAt);
  if (g.autoCashout && g.autoCashout <= g.crashPoint && m >= g.autoCashout) return finishCrash(s, g.autoCashout, now);
  if (m >= g.crashPoint) return finishCrash(s, 0, now);
}

export function cashoutCrash(s: GameState, now: number): BetRecord {
  const done = resolveCrash(s, now);
  if (done) return done;
  const g = s.active.crash;
  if (!g) throw new GameError('진행 중인 크래시 게임이 없어요.');
  const m = R.crashMultiplierAt(now - g.startAt);
  if (now < g.startAt || m < 1.01) throw new GameError('1.01x 이후에 캐시아웃할 수 있어요.');
  return finishCrash(s, m, now);
}

function finishCrash(s: GameState, mult: number, now: number): BetRecord {
  const g = s.active.crash!;
  delete s.active.crash;
  return settleBet(s, {
    time: now,
    game: 'crash',
    amount: g.amount,
    multiplier: mult,
    detail: mult ? `${fmtM(mult)} 캐시아웃 · 폭발 ${fmtM(g.crashPoint)}` : `폭발 ${fmtM(g.crashPoint)}`,
    result: g.crashPoint,
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

// ── 바이너리 옵션 ─────────────────────────────────────────────

export function openBinary(
  s: GameState,
  inp: { symbol: string; direction: 'up' | 'down'; amount: number; durationMs: number },
  strike: number,
  now: number,
): BinaryPosition {
  checkAmount(inp.amount, BINARY_MIN);
  if (!(strike > 0)) throw new GameError('가격 정보를 아직 받지 못했어요.');
  if (!BINARY_DURATIONS.some((d) => d.ms === inp.durationMs)) throw new GameError('만기를 선택해 주세요.');
  if (!BINARY_SYMBOLS.includes(inp.symbol)) throw new GameError('바이너리는 BTC · ETH · SOL · XRP · HYPE · DOGE · ZEC · BNB · ASTER 만 거래할 수 있어요.');
  if (s.binary.length >= MAX_BINARY) throw new GameError(`바이너리는 동시에 ${MAX_BINARY}개까지 열 수 있어요.`);
  debit(s, inp.amount);
  const b: BinaryPosition = {
    id: uid(),
    symbol: inp.symbol,
    direction: inp.direction,
    amount: inp.amount,
    payout: Math.floor(inp.amount * BINARY_PAYOUT * 1e8) / 1e8,
    strike,
    openedAt: now,
    expiresAt: now + inp.durationMs,
  };
  s.binary.push(b);
  return b;
}

export function settleBinary(s: GameState, id: string, price: number, now: number): BetRecord {
  const i = s.binary.findIndex((b) => b.id === id);
  if (i < 0) throw new GameError('이미 정산된 바이너리예요.');
  const b = s.binary[i];
  s.binary.splice(i, 1);
  const win = b.direction === 'up' ? price > b.strike : price < b.strike;
  const mult = price === b.strike ? 1 : win ? BINARY_PAYOUT : 0;
  const coin = b.symbol.replace(/USDT$/, '');
  return settleBet(s, {
    time: now,
    game: 'binary',
    amount: b.amount,
    multiplier: mult,
    detail: `${coin} ${b.direction === 'up' ? '상승' : '하락'} · ${b.strike} → ${price}${mult === 1 ? ' (무승부 환불)' : ''}`,
  });
}

// ── Moles ────────────────────────────────────────────────────

export function betMoles(s: GameState, inp: { amount: number; moles: number; picks: number[] }, fs: number[], meta: Meta, now: number) {
  const picks = [...new Set(inp.picks)];
  if (!(Number.isInteger(inp.moles) && inp.moles >= 1 && inp.moles < R.MOLES_HOLES)) throw new GameError('두더지 수는 1~8마리예요.');
  if (picks.length < 1 || picks.length > inp.moles) throw new GameError(`구멍을 1~${inp.moles}개 골라 주세요.`);
  if (picks.some((n) => !(n >= 0 && n < R.MOLES_HOLES))) throw new GameError('구멍을 다시 골라 주세요.');
  const layout = R.molesLayout(fs, inp.moles);
  const hits = picks.filter((p) => layout.includes(p)).length;
  const win = hits === picks.length;
  const mult = win ? R.molesMultiplier(inp.moles, picks.length) : 0;
  const rec = instant(s, 'moles', inp.amount, mult, `두더지 ${inp.moles} · ${hits}/${picks.length} 명중`, meta, now, undefined, picks.length === inp.moles);
  return { rec, layout, hits, win };
}

// ── Chicken ──────────────────────────────────────────────────

export function startChicken(s: GameState, inp: { amount: number; level: R.ChickenLevel }, fs: number[], meta: Meta, now: number) {
  busy(s, 'chicken');
  checkAmount(inp.amount);
  if (!R.CHICKEN[inp.level]) throw new GameError('난이도를 골라 주세요.');
  debit(s, inp.amount);
  s.active.chicken = { amount: inp.amount, level: inp.level, death: R.chickenDeath(fs, inp.level), crossed: 0, ...meta, startedAt: now };
  return s.active.chicken;
}

/** 다음 차선으로 한 칸. 치이면 rec(0배), 마지막 차선까지 건너면 자동 정산 */
export function stepChicken(s: GameState, now: number): { dead: boolean; rec?: BetRecord } {
  const g = s.active.chicken;
  if (!g) throw new GameError('진행 중인 치킨 게임이 없어요.');
  if (g.death === g.crossed) return { dead: true, rec: finishChicken(s, 0, now) };
  g.crossed++;
  if (g.crossed >= R.CHICKEN[g.level].lanes) return { dead: false, rec: finishChicken(s, R.chickenMultiplier(g.level, g.crossed), now) };
  return { dead: false };
}

export function cashoutChicken(s: GameState, now: number): BetRecord {
  const g = s.active.chicken;
  if (!g) throw new GameError('진행 중인 치킨 게임이 없어요.');
  if (!g.crossed) throw new GameError('한 칸 이상 건너야 캐시아웃할 수 있어요.');
  return finishChicken(s, R.chickenMultiplier(g.level, g.crossed), now);
}

function finishChicken(s: GameState, mult: number, now: number): BetRecord {
  const g = s.active.chicken!;
  delete s.active.chicken;
  return settleBet(s, {
    time: now,
    game: 'chicken',
    amount: g.amount,
    multiplier: mult,
    detail: `${R.CHICKEN[g.level].label} · ${g.crossed}칸 · ${mult ? fmtM(mult) : '사고'}`,
    ...(mult > 0 && g.crossed >= R.CHICKEN[g.level].lanes ? { max: true } : {}),
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

// ── Flip ─────────────────────────────────────────────────────

export function startFlip(s: GameState, amount: number, fs: number[], meta: Meta, now: number) {
  busy(s, 'flip');
  checkAmount(amount);
  debit(s, amount);
  s.active.flip = { amount, coins: fs.slice(0, R.FLIP_MAX).map(R.flipCoin), picks: [], ...meta, startedAt: now };
  return s.active.flip;
}

/** side: 0 앞면 / 1 뒷면 */
export function pickFlip(s: GameState, side: number, now: number): { coin: number; correct: boolean; rec?: BetRecord } {
  const g = s.active.flip;
  if (!g) throw new GameError('진행 중인 플립 게임이 없어요.');
  if (side !== 0 && side !== 1) throw new GameError('앞면 또는 뒷면을 골라 주세요.');
  const coin = g.coins[g.picks.length];
  g.picks.push(side);
  if (coin !== side) return { coin, correct: false, rec: finishFlip(s, 0, now) };
  if (g.picks.length >= R.FLIP_MAX) return { coin, correct: true, rec: finishFlip(s, R.flipMultiplier(g.picks.length), now) };
  return { coin, correct: true };
}

export function cashoutFlip(s: GameState, now: number): BetRecord {
  const g = s.active.flip;
  if (!g) throw new GameError('진행 중인 플립 게임이 없어요.');
  if (!g.picks.length) throw new GameError('한 번 이상 맞혀야 캐시아웃할 수 있어요.');
  return finishFlip(s, R.flipMultiplier(g.picks.length), now);
}

function finishFlip(s: GameState, mult: number, now: number): BetRecord {
  const g = s.active.flip!;
  delete s.active.flip;
  const wins = mult ? g.picks.length : g.picks.length - 1;
  return settleBet(s, {
    time: now,
    game: 'flip',
    amount: g.amount,
    multiplier: mult,
    detail: `${wins}연속 · ${mult ? fmtM(mult) : '실패'}`,
    ...(mult > 0 && wins >= R.FLIP_MAX ? { max: true } : {}),
    result: mult || undefined,
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

// ── Viper ────────────────────────────────────────────────────

export function startViper(s: GameState, inp: { amount: number; level: R.ViperLevel }, fs: number[], meta: Meta, now: number) {
  busy(s, 'viper');
  checkAmount(inp.amount);
  if (!R.VIPER[inp.level]) throw new GameError('난이도를 골라 주세요.');
  debit(s, inp.amount);
  const dice: number[] = [];
  for (let i = 0; i < R.VIPER_ROLLS; i++) dice.push(...R.viperDice(fs, i));
  s.active.viper = { amount: inp.amount, level: inp.level, dice, rolls: 0, pos: 0, prod: 1, ...meta, startedAt: now };
  return s.active.viper;
}

/** 주사위 굴림. 뱀이면 rec(0배), 최대 굴림에 닿으면 자동 정산 */
export function rollViper(s: GameState, now: number): { dice: [number, number]; pos: number; prod: number; dead: boolean; rec?: BetRecord } {
  const g = s.active.viper;
  if (!g) throw new GameError('진행 중인 바이퍼 게임이 없어요.');
  const i = g.rolls;
  const dice: [number, number] = [g.dice[2 * i], g.dice[2 * i + 1]];
  const board = R.viperBoard(g.level);
  g.rolls++;
  g.pos = (g.pos + dice[0] + dice[1]) % R.VIPER_TILES;
  g.prod = Math.round(g.prod * board[g.pos] * 1e9) / 1e9;
  const out = { dice, pos: g.pos, prod: g.prod, dead: g.prod === 0 };
  if (out.dead) return { ...out, rec: finishViper(s, 0, now) };
  if (g.rolls >= R.VIPER_ROLLS) return { ...out, rec: finishViper(s, R.viperMultiplier(g.prod), now) };
  return out;
}

export function cashoutViper(s: GameState, now: number): BetRecord {
  const g = s.active.viper;
  if (!g) throw new GameError('진행 중인 바이퍼 게임이 없어요.');
  if (!g.rolls) throw new GameError('한 번 이상 굴려야 캐시아웃할 수 있어요.');
  return finishViper(s, R.viperMultiplier(g.prod), now);
}

function finishViper(s: GameState, mult: number, now: number): BetRecord {
  const g = s.active.viper!;
  delete s.active.viper;
  return settleBet(s, {
    time: now,
    game: 'viper',
    amount: g.amount,
    multiplier: mult,
    detail: `${R.VIPER[g.level].label} · ${g.rolls}번 굴림 · ${mult ? fmtM(mult) : '뱀'}`,
    result: mult || undefined,
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

// ── Balloon ──────────────────────────────────────────────────

export function startBalloon(s: GameState, inp: { amount: number; level: R.BalloonLevel }, fs: number[], meta: Meta, now: number) {
  busy(s, 'balloon');
  checkAmount(inp.amount);
  if (!R.BALLOON[inp.level]) throw new GameError('난이도를 골라 주세요.');
  debit(s, inp.amount);
  s.active.balloon = { amount: inp.amount, level: inp.level, pop: R.balloonPop(fs, inp.level), pumps: 0, ...meta, startedAt: now };
  return s.active.balloon;
}

/** 펌프 한 번. 터지면 rec(0배), 최대치에 닿으면 자동 정산 */
export function pumpBalloon(s: GameState, now: number): { popped: boolean; pumps: number; rec?: BetRecord } {
  const g = s.active.balloon;
  if (!g) throw new GameError('진행 중인 풍선 게임이 없어요.');
  if (g.pop === g.pumps) return { popped: true, pumps: g.pumps, rec: finishBalloon(s, 0, now) };
  g.pumps++;
  if (g.pumps >= R.balloonMax(g.level)) return { popped: false, pumps: g.pumps, rec: finishBalloon(s, R.balloonMultiplier(g.level, g.pumps), now) };
  return { popped: false, pumps: g.pumps };
}

export function cashoutBalloon(s: GameState, now: number): BetRecord {
  const g = s.active.balloon;
  if (!g) throw new GameError('진행 중인 풍선 게임이 없어요.');
  if (!g.pumps) throw new GameError('한 번 이상 펌프해야 캐시아웃할 수 있어요.');
  return finishBalloon(s, R.balloonMultiplier(g.level, g.pumps), now);
}

function finishBalloon(s: GameState, mult: number, now: number): BetRecord {
  const g = s.active.balloon!;
  delete s.active.balloon;
  return settleBet(s, {
    time: now,
    game: 'balloon',
    amount: g.amount,
    multiplier: mult,
    detail: `${R.BALLOON[g.level].label} · ${g.pumps}번 펌프 · ${mult ? fmtM(mult) : '펑'}`,
    ...(mult > 0 && g.pumps >= R.balloonMax(g.level) ? { max: true } : {}),
    result: mult || undefined,
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

// ── SLOT (슬롯) ──────────────────────────────────────

/** 슬롯 비용 검사 (결과 계산 전에 서버가 먼저 부른다) */
export function checkSlot(s: GameState, inp: { amount: number; buy: boolean }) {
  if (inp.buy) throw new GameError('보너스 구매는 없어졌어요.');
  checkAmount(inp.amount);
  if (inp.amount > s.balance + 1e-9) throw new GameError('잔고가 부족해요.');
  return inp.amount;
}

/** 결과(res)는 서버가 시드로 미리 계산해 넘긴다. 기록 금액 = 실제 비용, 배당 = 당첨 / 비용 */
export function betSlot(s: GameState, inp: { amount: number; buy: boolean }, res: S.SlotResult, meta: Meta, now: number) {
  const cost = checkSlot(s, inp);
  debit(s, cost);
  const payout = Math.floor(inp.amount * res.win * 1e8) / 1e8;
  const fsN = res.free.length;
  const rec = settleBet(s, {
    time: now,
    game: 'slot',
    amount: cost,
    multiplier: Math.floor((payout / cost) * 1e4) / 1e4,
    payout,
    detail: `${inp.buy ? '보너스 구매 · ' : ''}${fsN ? `프리스핀 ${fsN}회 · ` : ''}${res.win ? fmtM(res.win) : '꽝'}${res.capped ? ' (최대)' : ''}`,
    ...(res.capped ? { max: true } : {}),
    // 구매는 비용(100×) 대비 배수가 의미 있으므로 결과값을 따로 두지 않는다
    result: inp.buy ? undefined : res.win || undefined,
    ...meta,
  });
  return { rec, res };
}

// ── DEADLOCK ─────────────────────────────────────────────────

/** 지금 시작할 수 있나: 새벽 1–4시(KST) 이고 오늘 아직 안 했을 때 */
export function deadlockOpen(s: GameState, now: number): { open: boolean; played: boolean; inWindow: boolean } {
  const h = kstHour(now);
  const inWindow = h >= R.DL_FROM && h < R.DL_TO;
  const played = s.deadlockDay === dayKey(now);
  return { open: inWindow && !played, played, inWindow };
}

export function startDeadlock(s: GameState, inp: { amount: number }, fs: number[], meta: Meta, now: number) {
  busy(s, 'deadlock');
  const o = deadlockOpen(s, now);
  if (!o.inWindow) throw new GameError(`DEADLOCK 은 새벽 ${R.DL_FROM}시부터 ${R.DL_TO}시까지만 열려요.`);
  if (o.played) throw new GameError('오늘의 DEADLOCK 은 끝났어요. 내일 새벽에 다시 열려요.');
  checkAmount(inp.amount);
  debit(s, inp.amount);
  s.deadlockDay = dayKey(now);
  const ch = R.dlChamber(fs, 0);
  s.active.deadlock = {
    amount: inp.amount,
    chambers: fs.slice(0, R.DL_ROUNDS * 2),
    round: 0,
    blanks: ch.blanks,
    left: ch.blanks,
    fired: 0,
    mult: 1,
    phase: 'turn',
    kills: 0,
    shots: 0,
    log: [],
    ...meta,
    startedAt: now,
  };
  return s.active.deadlock;
}

export interface DlResult {
  shots: DlShot[];
  mult: number;
  phase: 'turn' | 'won';
  left: number;
  dead: boolean;
  /** 상한에 닿아 딜러가 사라짐 (자동 정산) */
  vanished: boolean;
  rec?: BetRecord;
}

const r9 = (x: number) => Math.round(x * 1e12) / 1e12;

/** 내 턴: 나를 쏘거나 딜러를 쏜다. 딜러를 쏴서 빗나가면 딜러가 곧바로 나를 쏜다 */
export function shootDeadlock(s: GameState, target: 'self' | 'dealer', now: number): DlResult {
  const g = s.active.deadlock;
  if (!g) throw new GameError('진행 중인 DEADLOCK 이 없어요.');
  if (g.phase !== 'turn') throw new GameError('다음 판으로 넘어가거나 캐시아웃하세요.');
  if (target === 'self' && g.left === 0) throw new GameError('남은 건 실탄뿐이에요. 딜러를 쏘세요.');
  const live = R.dlChamber(g.chambers, g.round).live;
  const shots: DlShot[] = [];
  const fire = (by: 'p' | 'd', at: 'p' | 'd') => {
    const hit = g.fired === live;
    g.fired++;
    g.shots++;
    const sh = { by, at, live: hit };
    shots.push(sh);
    g.log.push(sh);
    return hit;
  };
  const out = (dead: boolean): DlResult => {
    if (dead) return { shots, mult: g.mult, phase: g.phase, left: g.left, dead, vanished: false, rec: finishDeadlock(s, 0, now, 'dead') };
    // 내 차례로 돌아왔는데 다음 한 발이 상한을 넘길 수 있으면 딜러가 사라진다
    if (g.phase === 'turn' && R.dlVanish(g.mult, g.left))
      return { shots, mult: g.mult, phase: g.phase, left: g.left, dead, vanished: true, rec: finishDeadlock(s, R.dlPay(g.mult), now, 'vanish') };
    return { shots, mult: g.mult, phase: g.phase, left: g.left, dead, vanished: false };
  };

  const b = g.left;
  if (target === 'self') {
    if (fire('p', 'p')) return out(true);
    g.mult = r9(g.mult * R.dlSelf(b));
    g.left--;
    return out(false);
  }
  if (fire('p', 'd')) {
    g.mult = r9(g.mult * R.dlKill(b));
    g.kills++;
    g.phase = 'won';
    return out(false);
  }
  g.mult = r9(g.mult * R.DL_MISS);
  g.left--;
  // 딜러 차례: 무조건 나를 쏜다
  if (fire('d', 'p')) return out(true);
  g.left--;
  return out(false);
}

/** 딜러를 쓰러뜨린 뒤 다음 판 (새 탄창) */
export function nextDeadlock(s: GameState, now: number): { blanks: number; rec?: BetRecord; vanished?: boolean } {
  const g = s.active.deadlock;
  if (!g) throw new GameError('진행 중인 DEADLOCK 이 없어요.');
  if (g.phase !== 'won') throw new GameError('딜러를 먼저 쓰러뜨려야 해요.');
  if (g.round + 1 >= R.DL_ROUNDS) return { blanks: 0, rec: finishDeadlock(s, R.dlPay(g.mult), now, 'cash') };
  g.round++;
  const ch = R.dlChamber(g.chambers, g.round);
  g.blanks = ch.blanks;
  g.left = ch.blanks;
  g.fired = 0;
  g.log = [];
  g.phase = 'turn';
  if (R.dlVanish(g.mult, g.left)) return { blanks: g.blanks, vanished: true, rec: finishDeadlock(s, R.dlPay(g.mult), now, 'vanish') };
  return { blanks: g.blanks };
}

export function cashoutDeadlock(s: GameState, now: number): BetRecord {
  const g = s.active.deadlock;
  if (!g) throw new GameError('진행 중인 DEADLOCK 이 없어요.');
  if (!g.shots) throw new GameError('한 발 이상 쏴야 캐시아웃할 수 있어요.');
  return finishDeadlock(s, R.dlPay(g.mult), now, 'cash');
}

function finishDeadlock(s: GameState, mult: number, now: number, how: 'dead' | 'cash' | 'vanish'): BetRecord {
  const g = s.active.deadlock!;
  delete s.active.deadlock;
  const what = how === 'dead' ? '사망' : how === 'vanish' ? '딜러가 사라졌다 · ' + fmtM(mult) : fmtM(mult);
  return settleBet(s, {
    time: now,
    game: 'deadlock',
    amount: g.amount,
    multiplier: mult,
    detail: `${g.kills}킬 · ${g.shots}발 · ${what}`,
    ...(mult >= R.DL_CAP ? { max: true } : {}),
    result: mult || undefined,
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

// ── Blackjack ────────────────────────────────────────────────

function bjDraw(g: NonNullable<GameState['active']['blackjack']>) {
  const c = g.deck[g.cursor++];
  if (!c) throw new GameError('카드가 모자라요.');
  return c;
}

/** 카드 순서: 나 · 딜러(오픈) · 나 · 딜러(히든), 그 뒤로는 받는 순서대로 */
export function startBlackjack(s: GameState, amount: number, fs: number[], meta: Meta, now: number) {
  busy(s, 'blackjack');
  checkAmount(amount);
  debit(s, amount);
  const deck = fs.map(K.cardOf);
  const g: NonNullable<GameState['active']['blackjack']> = { amount, hands: [{ cards: [], amount }], idx: 0, dealer: [], deck, cursor: 0, ...meta, startedAt: now };
  g.hands[0].cards.push(bjDraw(g));
  g.dealer.push(bjDraw(g));
  g.hands[0].cards.push(bjDraw(g));
  g.dealer.push(bjDraw(g));
  s.active.blackjack = g;
  // 딜러 피크 · 내 블랙잭이면 바로 끝
  if (K.isBlackjack(g.dealer) || K.isBlackjack(g.hands[0].cards)) return { rec: finishBlackjack(s, now), hands: g.hands, dealer: g.dealer };
  return { rec: undefined };
}

export type BjAction = 'hit' | 'stand' | 'double' | 'split';

export function canDouble(h: BjHand) {
  return h.cards.length === 2 && !h.done;
}

/** 끝나면 rec 과 함께 최종 손 · 딜러 카드를 돌려준다 */
export function actBlackjack(s: GameState, action: BjAction, now: number): { rec?: BetRecord; hands?: BjHand[]; dealer?: HiloCard[] } {
  const g = s.active.blackjack;
  if (!g) throw new GameError('진행 중인 블랙잭 게임이 없어요.');
  const h = g.hands[g.idx];
  if (!h || h.done) throw new GameError('이미 끝난 손이에요.');
  switch (action) {
    case 'hit':
      h.cards.push(bjDraw(g));
      if (K.bjTotal(h.cards).total >= 21) h.done = true;
      break;
    case 'stand':
      h.done = true;
      break;
    case 'double':
      if (!canDouble(h)) throw new GameError('처음 두 장일 때만 더블할 수 있어요.');
      checkAmount(h.amount);
      debit(s, h.amount);
      h.amount *= 2;
      h.doubled = true;
      h.cards.push(bjDraw(g));
      h.done = true;
      break;
    case 'split': {
      if (g.split || g.hands.length > 1) throw new GameError('스플릿은 한 번만 할 수 있어요.');
      if (!K.canSplitCards(h.cards)) throw new GameError('같은 점수 두 장일 때만 스플릿할 수 있어요.');
      debit(s, h.amount);
      g.split = true;
      const aces = h.cards[0].rank === 1;
      const second: BjHand = { cards: [h.cards[1]], amount: h.amount };
      h.cards = [h.cards[0], bjDraw(g)];
      second.cards.push(bjDraw(g));
      g.hands.push(second);
      // 에이스는 한 장씩만
      if (aces) h.done = second.done = true;
      else {
        if (K.bjTotal(h.cards).total >= 21) h.done = true;
        if (K.bjTotal(second.cards).total >= 21) second.done = true;
      }
      break;
    }
    default:
      throw new GameError('알 수 없는 선택이에요.');
  }
  while (g.idx < g.hands.length && g.hands[g.idx].done) g.idx++;
  if (g.idx >= g.hands.length) return { rec: finishBlackjack(s, now), hands: g.hands, dealer: g.dealer };
  return {};
}

function finishBlackjack(s: GameState, now: number): BetRecord {
  const g = s.active.blackjack!;
  delete s.active.blackjack;
  const split = g.hands.length > 1;
  const peek = !split && g.hands[0].cards.length === 2 && (K.isBlackjack(g.dealer) || K.isBlackjack(g.hands[0].cards));
  // 버스트 안 한 손이 있을 때만 딜러가 카드를 받는다
  if (!peek && g.hands.some((h) => K.bjTotal(h.cards).total <= 21)) while (!K.dealerStands(g.dealer)) g.dealer.push(bjDraw(g));
  let amount = 0;
  let payout = 0;
  for (const h of g.hands) {
    amount += h.amount;
    payout += h.amount * K.bjHandMultiplier(h.cards, g.dealer, split);
  }
  payout = Math.floor(payout * 1e8) / 1e8;
  const pt = g.hands.map((h) => K.bjTotal(h.cards).total).join(' / ');
  const dt = K.bjTotal(g.dealer).total;
  return settleBet(s, {
    time: now,
    game: 'blackjack',
    amount,
    multiplier: Math.floor((payout / amount) * 1e4) / 1e4,
    payout,
    detail: `${K.isBlackjack(g.hands[0].cards) && !split ? '블랙잭 · ' : ''}나 ${pt} : 딜러 ${dt > 21 ? '버스트' : dt}`,
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}

// ── Yacht ────────────────────────────────────────────────────

/** 잡지 않은 주사위를 왼쪽부터 pool 순서대로 굴린다 */
function yachtRoll(g: YachtRound) {
  for (let i = 0; i < Y.YACHT_DICE; i++) {
    if (g.held[i]) continue;
    const f = g.pool[g.cursor++];
    if (f === undefined) throw new GameError('주사위가 모자라요.');
    g.faces[i] = f;
  }
  g.roll++;
}

/** 베팅하고 첫 턴의 첫 굴림까지 */
export function startYacht(s: GameState, amount: number, fs: number[], meta: Meta, now: number): YachtRound {
  busy(s, 'yacht');
  checkAmount(amount);
  if (fs.length < Y.YACHT_POOL) throw new GameError('주사위가 모자라요.');
  debit(s, amount);
  const g: YachtRound = {
    amount,
    faces: [0, 0, 0, 0, 0],
    held: [false, false, false, false, false],
    roll: 0,
    turn: 0,
    card: Y.YACHT_CATS.map(() => null),
    pool: fs.slice(0, Y.YACHT_POOL).map(Y.yachtFace),
    cursor: 0,
    ...meta,
    startedAt: now,
  };
  yachtRoll(g);
  s.active.yacht = g;
  return g;
}

/** 잡은 주사위(held)를 빼고 다시 굴린다 (턴마다 3번까지) */
export function rollYacht(s: GameState, held: boolean[]): YachtRound {
  const g = s.active.yacht;
  if (!g) throw new GameError('진행 중인 요트 게임이 없어요.');
  if (g.roll >= Y.YACHT_ROLLS) throw new GameError('이번 턴은 다 굴렸어요. 족보를 골라 점수를 적어 주세요.');
  if (held.length !== Y.YACHT_DICE) throw new GameError('주사위를 확인해 주세요.');
  if (held.every(Boolean)) throw new GameError('굴릴 주사위가 없어요. 하나 이상 풀어 주세요.');
  g.held = held.map(Boolean);
  yachtRoll(g);
  return g;
}

/** 족보 하나에 점수를 적는다. 마지막 칸이면 정산, 아니면 다음 턴 첫 굴림까지 */
export function scoreYacht(s: GameState, cat: Y.YachtCat, now: number): { points: number; rec?: BetRecord } {
  const g = s.active.yacht;
  if (!g) throw new GameError('진행 중인 요트 게임이 없어요.');
  const i = Y.YACHT_CATS.indexOf(cat);
  if (i < 0) throw new GameError('족보를 확인해 주세요.');
  if (g.card[i] !== null) throw new GameError('이미 점수를 적은 칸이에요.');
  const points = Y.yachtScore(cat, g.faces);
  g.card[i] = points;
  g.turn++;
  if (g.turn >= Y.YACHT_TURNS) return { points, rec: finishYacht(s, now) };
  g.held = [false, false, false, false, false];
  g.roll = 0;
  yachtRoll(g);
  return { points };
}

function finishYacht(s: GameState, now: number): BetRecord {
  const g = s.active.yacht!;
  delete s.active.yacht;
  const t = Y.yachtTotals(g.card);
  const mult = Y.yachtMultiplier(t.total);
  const top = Y.YACHT_PAY[Y.YACHT_PAY.length - 1][1];
  return settleBet(s, {
    time: now,
    game: 'yacht',
    amount: g.amount,
    multiplier: mult,
    detail: `${t.total}점${t.bonus ? ' · 보너스' : ''}${g.card[11] ? ' · 요트' : ''} · ${mult ? fmtM(mult) : '배당 없음'}`,
    ...(mult >= top ? { max: true } : {}),
    nonce: g.nonce,
    clientSeed: g.clientSeed,
    serverSeedHash: g.serverSeedHash,
  });
}
