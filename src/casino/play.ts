/**
 * 화면 ↔ 엔진 연결. 공정성 float 을 비동기로 계산한 뒤 한 번의 act 로 원자적으로 반영한다.
 * (계산 도중 nonce 가 바뀌면 다시 계산)
 */
import { act, ensureFair, game } from '../engine/store';
import { GameError } from '../engine/game';
import type { FairState, GameState, HiloGuess } from '../engine/types';
import { floats, rotate } from './fair';
import * as E from './engine';
import { hiloCard } from './games';
import { toast } from '../engine/store';

// 연타(특히 플링코 동시 베팅) 때 같은 nonce 를 두고 경합하다 베팅이 조용히 빠지지 않도록 한 줄로 세운다
let queue: Promise<unknown> = Promise.resolve();

export function withFloats<R>(count: number, fn: (s: GameState, fs: number[], meta: E.Meta, now: number) => R): Promise<R | undefined> {
  const run = queue.then(() => computeFloats(count, fn));
  queue = run.catch(() => undefined);
  return run;
}

async function computeFloats<R>(count: number, fn: (s: GameState, fs: number[], meta: E.Meta, now: number) => R): Promise<R | undefined> {
  await ensureFair();
  for (let attempt = 0; attempt < 3; attempt++) {
    const f = game.get().fair;
    const fs = await floats(f.serverSeed, f.clientSeed, f.nonce, count);
    let stale = false;
    const r = act((s, now) => {
      if (s.fair.serverSeed !== f.serverSeed || s.fair.nonce !== f.nonce) {
        stale = true;
        return undefined;
      }
      const out = fn(s, fs, { nonce: f.nonce, clientSeed: f.clientSeed, serverSeedHash: f.serverSeedHash }, now);
      s.fair.nonce++;
      return out;
    });
    if (!stale) return r;
  }
  return undefined;
}

export const playDice = (inp: E.DiceInput) => withFloats(1, (s, fs, m, now) => E.betDice(s, inp, fs, m, now));
export const playLimbo = (inp: { amount: number; target: number }) => withFloats(1, (s, fs, m, now) => E.betLimbo(s, inp, fs, m, now));
export const playPlinko = (inp: Parameters<typeof E.betPlinko>[1]) => withFloats(16, (s, fs, m, now) => E.betPlinko(s, inp, fs, m, now));
export const playKeno = (inp: Parameters<typeof E.betKeno>[1]) => withFloats(10, (s, fs, m, now) => E.betKeno(s, inp, fs, m, now));
export const startMines = (inp: { amount: number; mines: number }) => withFloats(24, (s, fs, m, now) => E.startMines(s, inp, fs, m, now));
export const startHilo = (amount: number) => withFloats(1, (s, fs, m, now) => E.startHilo(s, amount, fs, m, now));
export const playMoles = (inp: { amount: number; moles: number; picks: number[] }) => withFloats(8, (s, fs, m, now) => E.betMoles(s, inp, fs, m, now));
export const startChicken = (inp: { amount: number; level: import('./games').ChickenLevel }) => withFloats(24, (s, fs, m, now) => E.startChicken(s, inp, fs, m, now));
export const startFlip = (amount: number) => withFloats(20, (s, fs, m, now) => E.startFlip(s, amount, fs, m, now));
export const startCrash = (inp: { amount: number; autoCashout?: number }) => withFloats(1, (s, fs, m, now) => E.startCrash(s, inp, fs, m, now));

/** 하이로 다음 카드: 같은 nonce 의 다음 float. 진행 중 게임은 자기 시드로 계산 */
export async function guessHilo(guess: HiloGuess) {
  const s = game.get();
  const g = s.active.hilo;
  if (!g) return;
  const seed = seedFor(s.fair, g.serverSeedHash);
  if (!seed) {
    toast({ kind: 'danger', text: '시드 정보를 찾을 수 없어요.' });
    return;
  }
  const fs = await floats(seed, g.clientSeed, g.nonce, g.cursor + 2);
  const next = hiloCard(fs[g.cursor + 1]);
  const r = act((d, now) => {
    if (!d.active.hilo || d.active.hilo.cursor !== g.cursor) throw new GameError('이미 처리된 선택이에요.');
    return E.guessHilo(d, guess, next, now);
  });
  return r && { ...r, cards: [...g.cards, next], guesses: [...g.guesses, guess] };
}

function seedFor(f: FairState, hash: string) {
  if (f.serverSeedHash === hash) return f.serverSeed;
  if (f.previous?.serverSeedHash === hash) return f.previous.serverSeed;
  return null;
}

/** 시드 교체 (진행 중인 게임이 있으면 불가) */
export async function rotateSeed(clientSeed?: string) {
  await ensureFair();
  const s = game.get();
  if (Object.values(s.active).some(Boolean)) {
    toast({ kind: 'danger', text: '진행 중인 게임을 끝낸 뒤 시드를 바꿀 수 있어요.' });
    return;
  }
  const next = await rotate(s.fair, clientSeed?.trim() || undefined);
  act((d) => {
    d.fair = next;
    return { kind: 'success' as const, text: '시드를 교체했어요. 이전 서버 시드가 공개됐어요.' };
  });
}
