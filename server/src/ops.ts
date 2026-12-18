/**
 * 서버에서 실행하는 상태 변경 요청 (op). 기존 순수 엔진 함수를 그대로 쓰고,
 * 가격 · 난수 · 시각은 전부 서버가 정한다. 인자는 신뢰하지 않고 하나씩 검사한다.
 */
import * as G from '../../src/engine/game';
import { GameError } from '../../src/engine/game';
import * as C from '../../src/casino/engine';
import * as K from '../../src/casino/cards';
import { YACHT_CATS, YACHT_POOL } from '../../src/casino/yacht';
import * as F from '../../src/farm/farm';
import { floats, floatsAt, rotate } from '../../src/casino/fair';
import { playSlot, SPIN_FLOATS, SPIN_ROUNDS } from '../../src/casino/slot';
import { BALLOON_LEVELS, CHICKEN, DL_ROUNDS, VIPER_LEVELS, VIPER_ROLLS, hiloCard, type ChickenLevel, type KenoRisk, type PlinkoRisk } from '../../src/casino/games';
import { BINARY_DURATIONS, MAX_LEVERAGE } from '../../src/engine/config';
import { secureRandom } from '../../src/lib/rng';
import { BOOSTER_CARDS_PER_PACK, DIG_DRILLS, GEM_COUNT } from '../../src/casino/trio';
import type { FairState, GameState, HiloGuess, Side } from '../../src/engine/types';
import { checkSymbol, type Market } from './market';
import { hideRound } from './view';

export interface Ctx {
  now: number;
  mk: Market;
}
type Op = (s: GameState, a: unknown, c: Ctx) => unknown;

// ── 인자 검사 ───────────────────────────────────────────────────
const bad = (what = '요청'): never => {
  throw new GameError(`${what}을(를) 확인해 주세요.`);
};
/** 새로 거래를 여는 요청: 형식 + 실제 상장 여부까지 확인 */
async function tradable(mk: Market, v: unknown) {
  const symbol = checkSymbol(v);
  if (!(await mk.listed(symbol))) throw new GameError('거래할 수 없는 종목이에요.');
  return symbol;
}
const obj = (a: unknown) => (a && typeof a === 'object' && !Array.isArray(a) ? (a as Record<string, unknown>) : bad());
const num = (v: unknown, what = '값') => (typeof v === 'number' && Number.isFinite(v) ? v : bad(what));
const int = (v: unknown, what = '값') => (Number.isInteger(v) ? (v as number) : bad(what));
const optNum = (v: unknown, what = '값') => (v === undefined || v === null ? undefined : num(v, what));
const oneOf = <T extends string>(v: unknown, list: readonly T[], what = '값'): T => (list.includes(v as T) ? (v as T) : bad(what));
const ints = (v: unknown, max: number, what = '값') => (Array.isArray(v) && v.length <= max ? v.map((x) => int(x, what)) : bad(what));
const str = (v: unknown, max: number, what = '값') => (typeof v === 'string' && v.length <= max ? v : bad(what));

// ── 공정성 ──────────────────────────────────────────────────────
async function withFloats<R>(s: GameState, count: number, fn: (fs: number[], meta: C.Meta) => R): Promise<R> {
  const f = s.fair;
  const fs = await floats(f.serverSeed, f.clientSeed, f.nonce, count);
  const out = fn(fs, { nonce: f.nonce, clientSeed: f.clientSeed, serverSeedHash: f.serverSeedHash });
  s.fair.nonce++;
  return out;
}

function seedFor(f: FairState, hash: string) {
  if (f.serverSeedHash === hash) return f.serverSeed;
  if (f.previous?.serverSeedHash === hash) return f.previous.serverSeed;
  return null;
}

const SIDES: Side[] = ['long', 'short'];
const PLINKO_RISK: PlinkoRisk[] = ['low', 'medium', 'high'];
const KENO_RISK: KenoRisk[] = ['classic', 'low', 'medium', 'high'];
const LEVELS = Object.keys(CHICKEN) as ChickenLevel[];
const GUESSES: HiloGuess[] = ['higher', 'lower', 'same', 'hi', 'lo', 'skip'];

/** 선물 관련 op — 실행 전에 가격 처리(청산 등)를 먼저 따라잡는다 */
export const FUTURES_OPS = new Set(['tick', 'placeOrder', 'closePosition', 'closeAll', 'setTpSl', 'cancelOrder', 'cancelAllOrders']);

const OPS_TABLE: Record<string, Op> = {
  // ── 선물 ──
  async placeOrder(s, a, { now, mk }) {
    const o = obj(a);
    // 지정가 주문은 없앴다 (시장가만). 이미 걸려 있던 주문은 그대로 체결·취소된다
    if (o.type === 'limit') throw new GameError('지정가 주문은 더 이상 지원하지 않아요. 시장가로 주문해 주세요.');
    const symbol = await tradable(mk, o.symbol);
    const input: G.OrderInput = {
      symbol,
      side: oneOf(o.side, SIDES, '방향'),
      type: oneOf(o.type, ['market', 'limit'] as const, '주문 유형'),
      notional: num(o.notional, '주문 금액'),
      price: optNum(o.price, '지정가'),
      leverage: int(o.leverage, '레버리지'),
      reduceOnly: !!o.reduceOnly,
      tp: optNum(o.tp, '익절가'),
      sl: optNum(o.sl, '손절가'),
    };
    if (input.notional > 1e9) bad('주문 금액');
    if (input.leverage < 1 || input.leverage > MAX_LEVERAGE) bad('레버리지');
    const last = await mk.price(symbol);
    const ev = G.placeOrder(s, input, last, now);
    // 시장가로 바로 체결되며 붙인 TP/SL 도 일반 설정과 같은 규칙으로 검사 (현재가보다 불리한 손절 등 차단)
    const np = s.positions[symbol];
    if (np && (np.tp !== undefined || np.sl !== undefined)) G.setTpSl(s, symbol, np.tp, np.sl, last);
    return ev;
  },
  /** 앱이 실시간 시세로 판정한 청산. 본인에게 불리하기만 하므로 시세 확인 없이 처리 (거래소 호출 없음) */
  liquidate(s, a, { now }) {
    const symbol = checkSymbol(obj(a).symbol);
    return G.liquidate(s, symbol, now) ?? undefined;
  },
  cancelOrder(s, a) {
    G.cancelOrder(s, str(a, 64, '주문'));
  },
  cancelAllOrders(s) {
    G.cancelAllOrders(s);
  },
  async closePosition(s, a, { now, mk }) {
    const o = obj(a);
    const symbol = checkSymbol(o.symbol);
    const fraction = num(o.fraction, '비율');
    if (!(fraction > 0 && fraction <= 1)) bad('비율');
    if (!s.positions[symbol]) throw new GameError('포지션이 없어요. 이미 청산됐거나 종료됐을 수 있어요.');
    return G.closePosition(s, symbol, fraction, await mk.price(symbol), now);
  },
  async closeAll(s, _a, { now, mk }) {
    const syms = Object.keys(s.positions);
    const px = await Promise.all(syms.map((x) => mk.price(x)));
    G.closeAll(s, Object.fromEntries(syms.map((x, i) => [x, { last: px[i] }])), now);
  },
  async setTpSl(s, a, { mk }) {
    const o = obj(a);
    const symbol = checkSymbol(o.symbol);
    if (!s.positions[symbol]) throw new GameError('포지션이 없어요. 이미 청산됐거나 종료됐을 수 있어요.');
    const tp = optNum(o.tp, '익절가');
    const sl = optNum(o.sl, '손절가');
    G.setTpSl(s, symbol, tp && tp > 0 ? tp : undefined, sl && sl > 0 ? sl : undefined, await mk.price(symbol));
    return true;
  },
  async setLeverage(s, a, { mk }) {
    const o = obj(a);
    G.setLeverage(s, await tradable(mk, o.symbol), int(o.leverage, '레버리지'));
    return true;
  },

  // ── 바이너리 ──
  async openBinary(s, a, { now, mk }) {
    const o = obj(a);
    const symbol = await tradable(mk, o.symbol);
    const durationMs = num(o.durationMs, '만기');
    if (!BINARY_DURATIONS.some((d) => d.ms === durationMs)) bad('만기');
    const strike = await mk.price(symbol);
    return C.openBinary(s, { symbol, direction: oneOf(o.direction, ['up', 'down'] as const, '방향'), amount: num(o.amount, '금액'), durationMs }, strike, now);
  },

  // ── 지갑 ──
  claimAttendance: (s, _a, { now }) => G.claimAttendance(s, now),
  withdrawMoneyBox: (s, _a, { now }) => G.withdrawMoneyBox(s, now),
  openBox: (s, _a, { now }) => G.openBox(s, now, secureRandom()),
  watchTick: (s, _a, { now }) => G.watchTick(s, now),
  openWatchBox: (s, _a, { now }) => G.openWatchBox(s, now, secureRandom()),
  openFreeBox: (s, _a, { now }) => G.openFreeBox(s, now, secureRandom()),
  claimLevels: (s, a, { now }) => G.claimLevels(s, now, a && typeof a === 'object' && Number.isInteger((a as { upTo?: unknown }).upTo) ? (a as { upTo: number }).upTo : undefined, secureRandom),
  /** 따라잡기만 (바이너리 만기 · 선물 체결 · 상자 충전). 실제 처리는 handle 의 공통 단계에서 */
  tick: () => true,

  // ── 즉시 결과 카지노 ──
  dice(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), target: num(o.target, '목표'), over: !!o.over };
    return withFloats(s, 1, (fs, m) => C.betDice(s, inp, fs, m, now));
  },
  booster(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액') };
    return withFloats(s, BOOSTER_CARDS_PER_PACK, (fs, m) => C.betBooster(s, inp, fs, m, now));
  },
  gems(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액') };
    return withFloats(s, GEM_COUNT, (fs, m) => C.betGems(s, inp, fs, m, now));
  },
  dig(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), target: num(o.target, '목표 배당'), drill: num(o.drill, '드릴') };
    return withFloats(s, DIG_DRILLS, (fs, m) => C.betDig(s, inp, fs, m, now));
  },
  limbo(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), target: num(o.target, '목표 배당') };
    return withFloats(s, 1, (fs, m) => C.betLimbo(s, inp, fs, m, now));
  },
  plinko(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), rows: int(o.rows, '줄 수'), risk: oneOf(o.risk, PLINKO_RISK, '위험도') };
    return withFloats(s, 16, (fs, m) => C.betPlinko(s, inp, fs, m, now));
  },
  keno(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), picks: ints(o.picks, 10, '숫자'), risk: oneOf(o.risk, KENO_RISK, '위험도') };
    return withFloats(s, 10, (fs, m) => C.betKeno(s, inp, fs, m, now));
  },
  moles(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), moles: int(o.moles, '두더지 수'), picks: ints(o.picks, 9, '구멍') };
    return withFloats(s, 8, (fs, m) => C.betMoles(s, inp, fs, m, now));
  },

  // ── 진행형 카지노 (결과가 정해진 값은 끝날 때만 공개) ──
  async startMines(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), mines: int(o.mines, '지뢰 수') };
    return hideRound(await withFloats(s, 24, (fs, m) => C.startMines(s, inp, fs, m, now)));
  },
  revealMine(s, a, { now }) {
    const g = s.active.mines;
    const r = C.revealMine(s, int(a, '칸'), now);
    return r.rec ? { ...r, layout: g!.layout } : r;
  },
  cashoutMines(s, _a, { now }) {
    const g = s.active.mines;
    const rec = C.cashoutMines(s, now);
    return { rec, layout: g!.layout };
  },

  async startHilo(s, a, { now }) {
    return withFloats(s, 1, (fs, m) => C.startHilo(s, num(obj(a).amount, '금액'), fs, m, now));
  },
  async guessHilo(s, a, { now }) {
    const guess = oneOf(a, GUESSES, '선택');
    const g = s.active.hilo;
    if (!g) throw new GameError('진행 중인 하이로 게임이 없어요.');
    const seed = seedFor(s.fair, g.serverSeedHash);
    if (!seed) throw new GameError('시드 정보를 찾을 수 없어요.');
    const fs = await floats(seed, g.clientSeed, g.nonce, g.cursor + 2);
    const next = hiloCard(fs[g.cursor + 1]);
    const cards = [...g.cards, next];
    const guesses = [...g.guesses, guess];
    const r = C.guessHilo(s, guess, next, now);
    return { ...r, cards, guesses };
  },
  cashoutHilo: (s, _a, { now }) => ({ rec: C.cashoutHilo(s, now) }),

  async startCrash(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), autoCashout: optNum(o.autoCashout, '자동 캐시아웃') };
    return hideRound(await withFloats(s, 1, (fs, m) => C.startCrash(s, inp, fs, m, now)));
  },
  cashoutCrash: (s, _a, { now }) => ({ rec: C.cashoutCrash(s, now) }),

  async startChicken(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), level: oneOf(o.level, LEVELS, '난이도') };
    return hideRound(await withFloats(s, 24, (fs, m) => C.startChicken(s, inp, fs, m, now)));
  },
  stepChicken(s, _a, { now }) {
    const g = s.active.chicken;
    const r = C.stepChicken(s, now);
    return r.rec ? { ...r, death: g!.death } : r;
  },
  cashoutChicken(s, _a, { now }) {
    const g = s.active.chicken;
    const rec = C.cashoutChicken(s, now);
    return { rec, death: g!.death };
  },

  async startFlip(s, a, { now }) {
    return hideRound(await withFloats(s, 20, (fs, m) => C.startFlip(s, num(obj(a).amount, '금액'), fs, m, now)));
  },
  pickFlip: (s, a, { now }) => C.pickFlip(s, int(a, '면'), now),
  cashoutFlip: (s, _a, { now }) => ({ rec: C.cashoutFlip(s, now) }),

  async startViper(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), level: oneOf(o.level, VIPER_LEVELS, '난이도') };
    return hideRound(await withFloats(s, VIPER_ROLLS * 2, (fs, m) => C.startViper(s, inp, fs, m, now)));
  },
  rollViper(s, _a, { now }) {
    const g = s.active.viper;
    const r = C.rollViper(s, now);
    // 끝나면 남은 주사위도 공개 (검증용)
    return r.rec ? { ...r, all: g!.dice } : r;
  },
  cashoutViper(s, _a, { now }) {
    const g = s.active.viper;
    const rec = C.cashoutViper(s, now);
    return { rec, all: g!.dice };
  },

  async startBalloon(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), level: oneOf(o.level, BALLOON_LEVELS, '난이도') };
    return hideRound(await withFloats(s, 24, (fs, m) => C.startBalloon(s, inp, fs, m, now)));
  },
  pumpBalloon(s, _a, { now }) {
    const g = s.active.balloon;
    const r = C.pumpBalloon(s, now);
    return r.rec ? { ...r, pop: g!.pop } : r;
  },
  cashoutBalloon(s, _a, { now }) {
    const g = s.active.balloon;
    const rec = C.cashoutBalloon(s, now);
    return { rec, pop: g!.pop };
  },

  async startBlackjack(s, a, { now }) {
    const r = await withFloats(s, K.BJ_DECK, (fs, m) => C.startBlackjack(s, num(obj(a).amount, '금액'), fs, m, now));
    return r.rec ? r : { round: hideRound(s.active.blackjack!) };
  },
  actBlackjack(s, a, { now }) {
    const r = C.actBlackjack(s, oneOf(obj(a).action, ['hit', 'stand', 'double', 'split'] as const, '선택'), now);
    return r.rec ? r : { round: hideRound(s.active.blackjack!) };
  },

  // 요트: 미리 정한 주사위 순서(pool)는 끝날 때 공개
  async startYacht(s, a, { now }) {
    const g = await withFloats(s, YACHT_POOL, (fs, m) => C.startYacht(s, num(obj(a).amount, '금액'), fs, m, now));
    return { round: hideRound(g) };
  },
  rollYacht(s, a) {
    const held = obj(a).held;
    if (!Array.isArray(held) || held.length !== 5 || held.some((x) => typeof x !== 'boolean')) bad('주사위');
    return { round: hideRound(C.rollYacht(s, held as boolean[])) };
  },
  scoreYacht(s, a, { now }) {
    const g = s.active.yacht;
    const r = C.scoreYacht(s, oneOf(obj(a).cat, YACHT_CATS, '족보'), now);
    return r.rec ? { ...r, card: g!.card, pool: g!.pool } : { ...r, round: hideRound(s.active.yacht!) };
  },

  async startDeadlock(s, a, { now }) {
    const inp = { amount: num(obj(a).amount, '금액') };
    return hideRound(await withFloats(s, DL_ROUNDS * 2, (fs, m) => C.startDeadlock(s, inp, fs, m, now)));
  },
  shootDeadlock(s, a, { now }) {
    const g = s.active.deadlock;
    const r = C.shootDeadlock(s, oneOf(a, ['self', 'dealer'] as const, '대상'), now);
    // 끝나면 탄창 전체 공개 (검증용)
    return r.rec ? { ...r, all: g!.chambers } : r;
  },
  nextDeadlock(s, _a, { now }) {
    const g = s.active.deadlock;
    const r = C.nextDeadlock(s, now);
    return r.rec ? { ...r, all: g!.chambers } : r;
  },
  cashoutDeadlock(s, _a, { now }) {
    const g = s.active.deadlock;
    const rec = C.cashoutDeadlock(s, now);
    return { rec, all: g!.chambers };
  },

  async slot(s, a, { now }) {
    const o = obj(a);
    const inp = { amount: num(o.amount, '금액'), buy: !!o.buy };
    C.checkSlot(s, inp);
    const f = s.fair;
    const meta = { nonce: f.nonce, clientSeed: f.clientSeed, serverSeedHash: f.serverSeedHash };
    const res = await playSlot(inp.buy, (j) => floatsAt(f.serverSeed, f.clientSeed, f.nonce, j * SPIN_ROUNDS, SPIN_FLOATS));
    s.fair.nonce++;
    return C.betSlot(s, inp, res, meta, now);
  },

  async rotateSeed(s, a) {
    if (Object.values(s.active).some(Boolean)) throw new GameError('진행 중인 게임을 끝낸 뒤 시드를 바꿀 수 있어요.');
    const client = a === undefined || a === null || a === '' ? undefined : str(a, 64, '클라이언트 시드').trim() || undefined;
    s.fair = { ...(await rotate(s.fair, client)), epoch: SEED_EPOCH };
    return { kind: 'success' as const, text: '시드를 교체했어요. 이전 서버 시드가 공개됐어요.' };
  },

  // ── 농장 ──
  farmInit(s) {
    F.farmOf(s);
  },
  farmBuy(s, a, { now }) {
    const o = obj(a);
    const qty = int(o.qty, '수량');
    if (qty < 1 || qty > F.STACK) bad('수량');
    return F.buy(s, int(o.g, '정원'), str(o.item, 16, '아이템') as F.ItemId, qty, now);
  },
  farmDiscard(s, a) {
    const o = obj(a);
    F.discard(s, int(o.g, '정원'), int(o.slot, '칸'));
  },
  farmUse(s, a, { now }) {
    const o = obj(a);
    return F.useItem(s, int(o.g, '정원'), int(o.slot, '칸'), int(o.index, '밭'), now);
  },
  farmHarvest(s, a, { now }) {
    const o = obj(a);
    return F.harvest(s, int(o.g, '정원'), ints(o.indices, F.TILES, '밭'), now);
  },
  farmUnlock: (s, _a, { now }) => F.unlockGarden(s, now),
  farmFert(s, a, { now }) {
    return F.upgradeFert(s, int(obj(a).g, '정원'), now);
  },
};

/**
 * 요청 이름 → 처리 함수. 자기 자신의 키만 인정한다.
 * (일반 객체라 'constructor' · 'toString' 같은 이름이 프로토타입에서 함수로 잡히면
 *  Object(state) 가 상태를 통째로 돌려주어 서버 시드가 새던 문제를 막는다)
 */
export const OPS: Readonly<Record<string, Op>> = Object.freeze(Object.assign(Object.create(null) as Record<string, Op>, OPS_TABLE));
export function getOp(name: unknown): Op | undefined {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(OPS_TABLE, name) ? OPS[name] : undefined;
}

/** 강제 시드 교체 세대. 올리면 모든 계정이 다음 요청 때(진행 중 게임이 없으면) 새 서버 시드로 바뀐다 */
export const SEED_EPOCH = 1;
export const staleSeed = (s: GameState) => (s.fair.epoch ?? 0) < SEED_EPOCH;
/** 서버 시드로 새 판을 여는 요청들 (진행 중인 판을 이어 가는 요청은 빠짐) */
export const NEW_ROUND_OPS = new Set(['dice', 'limbo', 'booster', 'gems', 'dig', 'keno', 'plinko', 'moles', 'slot', 'startMines', 'startHilo', 'startChicken', 'startCrash', 'startFlip', 'startBalloon', 'startViper', 'startDeadlock', 'startBlackjack', 'startYacht']);

export async function refreshSeed(s: GameState) {
  if ((s.fair.epoch ?? 0) >= SEED_EPOCH) return false;
  if (Object.values(s.active).some(Boolean)) return false;
  s.fair = { ...(await rotate(s.fair)), epoch: SEED_EPOCH };
  return true;
}
