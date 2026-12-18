import { describe, expect, it } from 'vitest';
import * as T from './trio';
import * as E from './engine';
import { newGame } from '../engine/game';

const T0 = Date.UTC(2026, 0, 1);
const meta = { nonce: 0, clientSeed: 'c', serverSeedHash: 'h' };
const fresh = () => {
  const s = newGame(T0, { serverSeed: 's', serverSeedHash: 'h', clientSeed: 'c', nonce: 0 });
  s.balance = 1000;
  return s;
};

describe('booster', () => {
  it('card weights cover exactly one million and map floats to the right tier', () => {
    expect(T.BOOSTER_TIERS.reduce((a, t) => a + t.ppm * t.cards.length, 0)).toBe(1_000_000);
    expect(T.boosterCard(0)).toEqual({ tier: 0, idx: 0, mult: 0.02 });
    expect(T.boosterCard(0.999999)).toEqual({ tier: 5, idx: 0, mult: 500 });
    expect(T.boosterCard(0.99996).tier).toBe(5);
    expect(T.boosterCard(0.99995999).tier).toBe(4);
    expect(T.boosterRtp()).toBeCloseTo(0.9862, 4);
    expect(T.BOOSTER_MAX).toBe(2500);
  });
  it('pays the sum of five cards', () => {
    const s = fresh();
    const r = E.betBooster(s, { amount: 10 }, [0, 0.999999, 0.8, 0.8, 0.8], meta, T0);
    expect(r.cards.map((c) => c.mult)).toEqual([0.02, 500, 0.2, 0.2, 0.2]);
    expect(r.rec.multiplier).toBe(500.62);
    expect(s.balance).toBeCloseTo(1000 - 10 + 5006.2);
    expect(r.rec.max).toBe(true);
  });
});

describe('gems', () => {
  it('classifies hands with the exact combinatorial counts', () => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 7 ** 5; i++) {
      const g: number[] = [];
      for (let k = 0, x = i; k < 5; k++, x = Math.floor(x / 7)) g.push(x % 7);
      const h = T.gemHand(g);
      n[h] = (n[h] ?? 0) + 1;
    }
    expect(n).toEqual({ five: 7, four: 210, full: 420, three: 2100, twopair: 3150, pair: 8400, none: 2520 });
    expect(T.gemsRtp()).toBeCloseTo(16527 / 16807, 10);
  });
  it('settles a full house at 4x', () => {
    const s = fresh();
    const f = (c: number) => (c + 0.5) / 7;
    const r = E.betGems(s, { amount: 10 }, [f(5), f(2), f(5), f(2), f(5)], meta, T0);
    expect(r.hand).toBe('full');
    expect(r.rec.payout).toBe(40);
    expect(T.gemMatched(r.gems)).toEqual([true, true, true, true, true]);
    expect(T.gemMatched([0, 0, 1, 2, 3])).toEqual([true, true, false, false, false]);
  });
});

describe('dig', () => {
  it('pays the target only when the chosen drill reaches it', () => {
    const s = fresh();
    // 깊이: f=0.5 → 1.98×, f=0.9 → 9.9×, f=0 → 1×
    const r = E.betDig(s, { amount: 10, target: 2, drill: 1 }, [0.5, 0.9, 0], meta, T0);
    expect(r.depths).toEqual([1.98, 9.9, 1]);
    expect(r.win).toBe(true);
    expect(r.rec.payout).toBe(20);
    const r2 = E.betDig(s, { amount: 10, target: 2, drill: 0 }, [0.5, 0.9, 0], meta, T0);
    expect(r2.win).toBe(false);
    expect(() => E.betDig(s, { amount: 10, target: 2, drill: 3 }, [0.5, 0.9, 0], meta, T0)).toThrow();
    expect(() => E.betDig(s, { amount: 10, target: 1, drill: 0 }, [0.5, 0.9, 0], meta, T0)).toThrow();
  });
  it('has 99% RTP at every target', () => {
    for (const t of [1.01, 2, 50, 1e6]) expect(T.digRtp(t)).toBeCloseTo(0.99, 12);
  });
});
