import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as Y from './yacht';
import * as E from './engine';
import { newGame } from '../engine/game';
import { adviseYacht, decodeYachtTable } from './yachtHint';

const T0 = Date.UTC(2026, 11, 12, 3);
const META = { nonce: 0, clientSeed: 'c', serverSeedHash: 'h' };
const rich = () => {
  const s = newGame(T0, { serverSeed: 's', serverSeedHash: 'h', clientSeed: 'c', nonce: 0 });
  s.balance = 100_000;
  return s;
};
/** 눈 → 그 눈이 나오는 float */
const f = (face: number) => (face - 0.5) / 6;
/** 앞에서부터 이 눈들, 나머지는 1 */
const pool = (faces: number[]) => Array.from({ length: Y.YACHT_POOL }, (_, i) => f(faces[i] ?? 1));

describe('yacht scoring', () => {
  const sc = (cat: Y.YachtCat, d: number[]) => Y.yachtScore(cat, d);
  it('upper section', () => {
    expect(sc('ones', [1, 1, 2, 3, 1])).toBe(3);
    expect(sc('sixes', [6, 6, 6, 2, 6])).toBe(24);
    expect(sc('fours', [1, 2, 3, 5, 6])).toBe(0);
  });
  it('choice, four of a kind, full house', () => {
    expect(sc('choice', [1, 2, 3, 4, 6])).toBe(16);
    expect(sc('four', [5, 5, 5, 5, 2])).toBe(22);
    expect(sc('four', [5, 5, 5, 2, 2])).toBe(0);
    expect(sc('four', [3, 3, 3, 3, 3])).toBe(15);
    expect(sc('full', [2, 2, 6, 6, 6])).toBe(22);
    expect(sc('full', [4, 4, 4, 4, 4])).toBe(20);
    expect(sc('full', [2, 2, 6, 6, 5])).toBe(0);
  });
  it('straights and yacht', () => {
    expect(sc('small', [3, 4, 5, 6, 6])).toBe(15);
    expect(sc('small', [1, 2, 3, 4, 6])).toBe(15);
    expect(sc('small', [1, 2, 3, 5, 6])).toBe(0);
    expect(sc('large', [2, 3, 4, 5, 6])).toBe(30);
    expect(sc('small', [2, 3, 4, 5, 6])).toBe(15);
    expect(sc('large', [1, 2, 3, 4, 6])).toBe(0);
    expect(sc('yacht', [6, 6, 6, 6, 6])).toBe(50);
    expect(sc('yacht', [6, 6, 6, 6, 5])).toBe(0);
  });
  it('totals and bonus', () => {
    const card: Y.YachtCard = [3, 6, 9, 12, 15, 18, null, null, null, null, null, 50];
    expect(Y.yachtTotals(card)).toEqual({ upper: 63, lower: 50, bonus: 35, total: 148 });
    card[0] = 2;
    expect(Y.yachtTotals(card).bonus).toBe(0);
  });
  it('multiplier tiers are increasing', () => {
    expect(Y.yachtMultiplier(159)).toBe(0);
    expect(Y.yachtMultiplier(160)).toBe(0.3);
    expect(Y.yachtMultiplier(200)).toBe(1);
    expect(Y.yachtMultiplier(325)).toBe(100);
    for (let i = 1; i < Y.YACHT_PAY.length; i++) {
      expect(Y.YACHT_PAY[i][0]).toBeGreaterThan(Y.YACHT_PAY[i - 1][0]);
      expect(Y.YACHT_PAY[i][1]).toBeGreaterThan(Y.YACHT_PAY[i - 1][1]);
    }
    expect(Y.yachtNextTier(205)).toEqual({ at: 210, mult: 1.2 });
    expect(Y.yachtNextTier(300)).toBeNull();
  });
});

describe('yacht RTP (tools/yacht)', () => {
  it('payout table matches the one the solver checked (완전 최적 98.87%)', () => {
    const solver = readFileSync(new URL('../../tools/yacht/pay.txt', import.meta.url), 'utf8')
      .trim()
      .split('\n')
      .map((l) => l.split(' ').map(Number));
    expect(solver).toEqual(Y.YACHT_PAY.map(([a, b]) => [a, b]));
  });
  it('score-maximising strategy: exact distribution → RTP 95.86%', () => {
    const dist = readFileSync(new URL('../../tools/yacht/dist.txt', import.meta.url), 'utf8')
      .trim()
      .split('\n')
      .map((l) => l.split(' ').map(Number));
    let p = 0;
    let mean = 0;
    let rtp = 0;
    for (const [score, q] of dist) {
      p += q;
      mean += score * q;
      rtp += q * Y.yachtMultiplier(score);
    }
    expect(p).toBeCloseTo(1, 9);
    expect(mean).toBeCloseTo(191.774, 2);
    expect(rtp).toBeCloseTo(0.9586, 3);
  });
});

describe('yacht engine', () => {
  it('start rolls five dice from the pool and takes the bet', () => {
    const s = rich();
    const g = E.startYacht(s, 10, pool([2, 3, 4, 5, 6]), META, T0);
    expect(s.balance).toBe(99_990);
    expect(g.faces).toEqual([2, 3, 4, 5, 6]);
    expect(g.roll).toBe(1);
    expect(g.turn).toBe(0);
    expect(() => E.startYacht(s, 10, pool([]), META, T0)).toThrow();
  });

  it('re-rolls only free dice, left to right, at most 3 times', () => {
    const s = rich();
    E.startYacht(s, 10, pool([6, 2, 6, 3, 6, 6, 5, 4]), META, T0);
    const g = E.rollYacht(s, [true, false, true, false, true]);
    expect(g.faces).toEqual([6, 6, 6, 5, 6]);
    E.rollYacht(s, [true, true, true, false, true]);
    expect(g.faces).toEqual([6, 6, 6, 4, 6]);
    expect(g.roll).toBe(3);
    expect(() => E.rollYacht(s, [false, false, false, false, false])).toThrow();
    expect(() => E.scoreYacht(s, 'sixes', T0)).not.toThrow();
    expect(g.card[5]).toBe(24);
    // 다음 턴 첫 굴림 (잡은 것 풀림)
    expect(g.roll).toBe(1);
    expect(g.held).toEqual([false, false, false, false, false]);
    expect(() => E.rollYacht(s, [true, true, true, true, true])).toThrow();
    expect(() => E.scoreYacht(s, 'sixes', T0)).toThrow();
  });

  it('settles after 12 turns by score tier', () => {
    const s = rich();
    // 턴마다 요트(6 6 6 6 6) → 굴림 없이 적기만
    E.startYacht(s, 10, pool(Array(Y.YACHT_POOL).fill(6)), META, T0);
    let rec;
    for (const cat of Y.YACHT_CATS) rec = E.scoreYacht(s, cat, T0).rec;
    expect(s.active.yacht).toBeUndefined();
    // 30·6 (위쪽 30 + 보너스 없음: 0+0+0+0+0+30=30) + 초이스 30 + 포카 30 + 풀 30 + 0 + 0 + 50
    expect(rec!.detail).toContain('170점');
    expect(rec!.multiplier).toBe(0.3);
    expect(s.balance).toBe(99_990 + 3);
  });
});

describe('yacht hints (optimal strategy table)', () => {
  const V = decodeYachtTable(new Uint8Array(readFileSync(new URL('./yacht-v.dat', import.meta.url))));
  const empty = (): Y.YachtCard => Y.YACHT_CATS.map(() => null);
  it('decodes to the exact expected score', () => {
    expect(V[0]).toBeCloseTo(191.77, 2);
  });
  it('scores a yacht right away', () => {
    expect(adviseYacht(V, empty(), [4, 4, 4, 4, 4], 1)).toEqual({ hold: null, cat: 'yacht' });
  });
  it('keeps the large straight', () => {
    expect(adviseYacht(V, empty(), [2, 3, 4, 5, 6], 1).hold ?? 'score').toBe('score');
  });
  it('keeps the three of a kind', () => {
    const a = adviseYacht(V, empty(), [5, 1, 5, 3, 5], 1);
    expect(a.hold).toEqual([true, false, true, false, true]);
  });
  it('last roll: picks a category', () => {
    const a = adviseYacht(V, empty(), [1, 1, 2, 3, 6], 3);
    expect(a.hold).toBeNull();
    expect(Y.YACHT_CATS).toContain(a.cat);
  });
});
