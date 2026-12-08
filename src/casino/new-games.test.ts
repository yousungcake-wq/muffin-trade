import { describe, expect, it } from 'vitest';
import * as R from './games';
import * as E from './engine';
import * as S from './slot';
import { floats, floatsAt } from './fair';
import { newGame } from '../engine/game';

const T0 = Date.UTC(2026, 11, 8, 3);
const FAIR = { serverSeed: 's', serverSeedHash: 'h', clientSeed: 'c', nonce: 0 };
const META = { nonce: 0, clientSeed: 'c', serverSeedHash: 'h' };
const rich = () => {
  const s = newGame(T0, FAIR);
  s.balance = 100_000;
  return s;
};

/** 결정적 난수 (테스트 재현용) */
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('floatsAt', () => {
  it('matches floats() rounds', async () => {
    const all = await floats('seed', 'c', 3, 64);
    expect(await floatsAt('seed', 'c', 3, 0, 64)).toEqual(all);
    expect(await floatsAt('seed', 'c', 3, 2, 16)).toEqual(all.slice(16, 32));
  });
});

describe('viper', () => {
  it('every pattern averages exactly 1 → EV 0.99 from any tile', () => {
    // 2d6 합의 mod 6 분포는 균등
    const cnt = Array(6).fill(0);
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) cnt[(a + b) % 6]++;
    expect(cnt).toEqual([6, 6, 6, 6, 6, 6]);
    for (const l of R.VIPER_LEVELS) {
      const board = R.viperBoard(l);
      expect(board).toHaveLength(R.VIPER_TILES);
      for (let pos = 0; pos < R.VIPER_TILES; pos++) {
        let ev = 0;
        for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) ev += board[(pos + a + b) % R.VIPER_TILES] / 36;
        expect(ev).toBeCloseTo(1, 12);
      }
    }
  });
  it('engine: roll, cashout, snake', () => {
    const s = rich();
    // 주사위 1+1 = 2칸 → 보통 무늬 [1,1.5,0,…] 의 2번 칸 = 뱀
    const fs = Array(R.VIPER_ROLLS * 2).fill(0.01);
    E.startViper(s, { amount: 10, level: 'medium' }, fs, META, T0);
    const r = E.rollViper(s, T0);
    expect(r.dead).toBe(true);
    expect(r.rec!.payout).toBe(0);
    expect(s.active.viper).toBeUndefined();
    // 1+6 = 7 → 7번 칸 = 패턴[1] = 1.5
    const fs2 = Array(R.VIPER_ROLLS * 2).fill(0.01);
    fs2[1] = 0.99;
    E.startViper(s, { amount: 10, level: 'medium' }, fs2, META, T0);
    const r2 = E.rollViper(s, T0);
    expect(r2).toMatchObject({ dice: [1, 6], pos: 7, prod: 1.5, dead: false });
    const rec = E.cashoutViper(s, T0);
    expect(rec.multiplier).toBe(1.48);
    expect(rec.payout).toBeCloseTo(14.8, 8);
  });
  it('simulated RTP ≈ 0.99 for a fixed strategy', () => {
    const rnd = mulberry(7);
    for (const l of R.VIPER_LEVELS) {
      let paid = 0;
      const N = 200_000;
      for (let i = 0; i < N; i++) {
        const dice = Array.from({ length: 6 }, () => 1 + Math.floor(rnd() * 6));
        paid += R.viperMultiplier(R.viperWalk(l, dice, 3).prod);
      }
      expect(paid / N).toBeGreaterThan(0.955);
      expect(paid / N).toBeLessThan(1.025);
    }
  });
});

describe('balloon', () => {
  it('cashout EV is 99% at every pump', () => {
    for (const l of R.BALLOON_LEVELS) {
      const { pins } = R.BALLOON[l];
      let alive = 1;
      for (let n = 1; n <= R.balloonMax(l); n++) {
        alive *= (R.BALLOON_SLOTS - pins - (n - 1)) / (R.BALLOON_SLOTS - (n - 1));
        const ev = alive * R.balloonMultiplier(l, n);
        expect(ev).toBeLessThanOrEqual(0.99 + 1e-9);
        expect(ev).toBeGreaterThan(0.95);
      }
    }
  });
  it('pop follows floats and engine settles', () => {
    expect(R.balloonPop(Array(24).fill(0.999), 'medium')).toBe(R.balloonMax('medium'));
    const fs = Array(24).fill(0.999);
    fs[2] = 0.01;
    expect(R.balloonPop(fs, 'medium')).toBe(2);
    const s = rich();
    E.startBalloon(s, { amount: 5, level: 'medium' }, fs, META, T0);
    expect(E.pumpBalloon(s, T0).popped).toBe(false);
    expect(E.pumpBalloon(s, T0).popped).toBe(false);
    const r = E.pumpBalloon(s, T0);
    expect(r.popped).toBe(true);
    expect(r.rec!.payout).toBe(0);
    E.startBalloon(s, { amount: 5, level: 'easy' }, Array(24).fill(0.999), META, T0);
    E.pumpBalloon(s, T0);
    const rec = E.cashoutBalloon(s, T0);
    expect(rec.multiplier).toBe(R.balloonMultiplier('easy', 1));
  });
});

describe('muffin blast slot', () => {
  it('is deterministic for the same floats', async () => {
    const f = (j: number) => floatsAt('seed', 'client', 1, j * S.SPIN_ROUNDS, S.SPIN_FLOATS);
    const a = await S.playSlot(true, f);
    const b = await S.playSlot(true, f);
    expect(a).toEqual(b);
    expect(a.free.length).toBeGreaterThanOrEqual(S.FS_START);
  });
  it('tumbles remove winning cells and fallMap keeps survivors', () => {
    const rnd = mulberry(3);
    let checked = 0;
    for (let i = 0; i < 2000 && checked < 50; i++) {
      const sp = S.spinOnce(Array.from({ length: S.SPIN_FLOATS }, rnd), 'base');
      for (let k = 0; k + 1 < sp.steps.length; k++) {
        const st = sp.steps[k];
        const next = sp.steps[k + 1];
        const map = S.fallMap(st);
        map.forEach((from, idx) => {
          if (from >= 0) expect(next.grid[idx]).toEqual(st.grid[from]);
        });
        const gone = new Set(st.wins.flatMap((w) => w.cells));
        expect(map.filter((x) => x < 0)).toHaveLength(gone.size);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
  it('simulated RTP ≈ 97% (spin) and buy ≈ 97%', async () => {
    const rnd = mulberry(11);
    const gen = () => Array.from({ length: S.SPIN_FLOATS }, rnd);
    let total = 0;
    const N = 150_000;
    for (let i = 0; i < N; i++) total += (await S.playSlot(false, gen)).win;
    let buy = 0;
    const B = 6_000;
    for (let i = 0; i < B; i++) buy += (await S.playSlot(true, gen)).win;
    // 변동성이 커서 범위를 넓게 잡는다 (정밀 보정은 scratch 시뮬레이션 수백만 회로)
    expect(total / N).toBeGreaterThan(0.85);
    expect(total / N).toBeLessThan(1.1);
    expect(buy / B / S.BUY_COST).toBeGreaterThan(0.85);
    expect(buy / B / S.BUY_COST).toBeLessThan(1.1);
  }, 120_000);
  it('engine charges 100× for buy and pays win × bet', async () => {
    const s = rich();
    const res = await S.playSlot(true, (j) => floatsAt('x', 'y', 0, j * S.SPIN_ROUNDS, S.SPIN_FLOATS));
    const before = s.balance;
    const { rec } = E.betSlot(s, { amount: 0.5, buy: true }, res, META, T0);
    expect(rec.amount).toBe(50);
    expect(rec.payout).toBeCloseTo(0.5 * res.win, 6);
    expect(s.balance).toBeCloseTo(before - 50 + rec.payout, 6);
    expect(() => E.betSlot({ ...rich(), balance: 10 }, { amount: 0.5, buy: true }, res, META, T0)).toThrow();
  });
  it('never exceeds max win', async () => {
    const rnd = mulberry(5);
    for (let i = 0; i < 2000; i++) {
      const r = await S.playSlot(true, () => Array.from({ length: S.SPIN_FLOATS }, rnd));
      expect(r.win).toBeLessThanOrEqual(S.MAX_WIN);
    }
  }, 60_000);
});
