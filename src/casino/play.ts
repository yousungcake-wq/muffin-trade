/**
 * 화면 ↔ 서버. 난수(공정성 시드)와 정산은 전부 서버에서 하고 결과만 받는다.
 * 서버는 요청을 한 줄로 처리하므로 연타해도 nonce 가 겹치지 않는다.
 */
import { send } from '../engine/store';
import type { BalloonRound, BetRecord, BjHand, BlackjackRound, ChickenRound, CrashRound, DeadlockRound, FlipRound, HiloCard, HiloGuess, HiloRound, MinesRound, ViperRound, YachtRound } from '../engine/types';
import type { SlotResult } from './slot';
import type { YachtCat } from './yacht';
import type * as E from './engine';
import type { BalloonLevel, ChickenLevel, KenoRisk, PlinkoRisk, ViperLevel } from './games';

type R<F extends (...a: never[]) => unknown> = ReturnType<F>;

export const playDice = (inp: E.DiceInput) => send<R<typeof E.betDice>>('dice', inp);
export const playBooster = (amount: number) => send<R<typeof E.betBooster>>('booster', { amount });
export const playGems = (amount: number) => send<R<typeof E.betGems>>('gems', { amount });
export const playDig = (inp: { amount: number; target: number; drill: number }) => send<R<typeof E.betDig>>('dig', inp);
export const playLimbo = (inp: { amount: number; target: number }) => send<R<typeof E.betLimbo>>('limbo', inp);
export const playPlinko = (inp: { amount: number; rows: number; risk: PlinkoRisk }) => send<R<typeof E.betPlinko>>('plinko', inp);
export const playKeno = (inp: { amount: number; picks: number[]; risk: KenoRisk }) => send<R<typeof E.betKeno>>('keno', inp);
export const playMoles = (inp: { amount: number; moles: number; picks: number[] }) => send<R<typeof E.betMoles>>('moles', inp);

// 진행형 게임: 결과가 정해진 값(지뢰 위치·사고 차선·남은 동전·폭발 배당)은 끝날 때 함께 공개된다
export const startMines = (inp: { amount: number; mines: number }) => send<MinesRound>('startMines', inp);
export const revealMine = (tile: number) => send<{ hit: boolean; rec?: BetRecord; layout?: number[] }>('revealMine', tile);
export const cashoutMines = () => send<{ rec: BetRecord; layout: number[] }>('cashoutMines');

export const startHilo = (amount: number) => send<HiloRound>('startHilo', { amount });
export const guessHilo = (guess: HiloGuess) => send<{ correct: boolean; rec?: BetRecord; cards: HiloCard[]; guesses: HiloGuess[] }>('guessHilo', guess);
export const cashoutHilo = () => send<{ rec: BetRecord }>('cashoutHilo');

export const startCrash = (inp: { amount: number; autoCashout?: number }) => send<CrashRound>('startCrash', inp);
export const cashoutCrash = () => send<{ rec: BetRecord }>('cashoutCrash');

export const startChicken = (inp: { amount: number; level: ChickenLevel }) => send<ChickenRound>('startChicken', inp);
export const stepChicken = () => send<{ dead: boolean; rec?: BetRecord; death?: number }>('stepChicken');
export const cashoutChicken = () => send<{ rec: BetRecord; death: number }>('cashoutChicken');

export const startFlip = (amount: number) => send<FlipRound>('startFlip', { amount });
export const pickFlip = (side: number) => send<{ coin: number; correct: boolean; rec?: BetRecord }>('pickFlip', side);
export const cashoutFlip = () => send<{ rec: BetRecord }>('cashoutFlip');

export const startViper = (inp: { amount: number; level: ViperLevel }) => send<ViperRound>('startViper', inp);
export const rollViper = () => send<{ dice: [number, number]; pos: number; prod: number; dead: boolean; rec?: BetRecord; all?: number[] }>('rollViper');
export const cashoutViper = () => send<{ rec: BetRecord; all: number[] }>('cashoutViper');

export const startBalloon = (inp: { amount: number; level: BalloonLevel }) => send<BalloonRound>('startBalloon', inp);
export const pumpBalloon = () => send<{ popped: boolean; pumps: number; rec?: BetRecord; pop?: number }>('pumpBalloon');
export const cashoutBalloon = () => send<{ rec: BetRecord; pop: number }>('cashoutBalloon');

export const playSlot = (inp: { amount: number; buy: boolean }) => send<{ rec: BetRecord; res: SlotResult }>('slot', inp);

/** 시드 교체 (진행 중인 게임이 있으면 서버가 거절) */
export const rotateSeed = (clientSeed?: string) => send('rotateSeed', clientSeed?.trim() || undefined);

// DEADLOCK: 탄창(실탄 위치)은 끝날 때 all 로 공개
export const startDeadlock = (inp: { amount: number }) => send<DeadlockRound>('startDeadlock', inp);
export const shootDeadlock = (target: 'self' | 'dealer') => send<E.DlResult & { all?: number[] }>('shootDeadlock', target);
export const nextDeadlock = () => send<{ blanks: number; rec?: BetRecord; vanished?: boolean; all?: number[] }>('nextDeadlock');
export const cashoutDeadlock = () => send<{ rec: BetRecord; all: number[] }>('cashoutDeadlock');

export const startBlackjack = (amount: number) => send<{ rec?: BetRecord; hands?: BjHand[]; dealer?: HiloCard[]; round?: BlackjackRound }>('startBlackjack', { amount });
export const actBlackjack = (action: E.BjAction) => send<{ rec?: BetRecord; hands?: BjHand[]; dealer?: HiloCard[]; round?: BlackjackRound }>('actBlackjack', { action });

// 요트: 주사위 순서(pool)는 끝날 때 공개
export const startYacht = (amount: number) => send<{ round: YachtRound }>('startYacht', { amount });
export const rollYacht = (held: boolean[]) => send<{ round: YachtRound }>('rollYacht', { held });
export const scoreYacht = (cat: YachtCat) => send<{ points: number; rec?: BetRecord; round?: YachtRound; card?: (number | null)[]; pool?: number[] }>('scoreYacht', { cat });
