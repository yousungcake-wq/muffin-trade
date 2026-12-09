import { describe, expect, it } from 'vitest';
import * as R from './games';
import * as E from './engine';
import { floats, newFair, rotate, sha256 } from './fair';
import { newGame } from '../engine/game';

const T0 = Date.UTC(2026, 11, 5, 3);
const FAIR = { serverSeed: 's', serverSeedHash: 'h', clientSeed: 'c', nonce: 0 };
const META = { nonce: 0, clientSeed: 'c', serverSeedHash: 'h' };
const rich = () => {
  const s = newGame(T0, FAIR);
  s.balance = 1000;
  return s;
};

describe('provably fair', () => {
  it('is deterministic and in [0,1)', async () => {
    const a = await floats('seed', 'client', 7, 20);
    const b = await floats('seed', 'client', 7, 20);
    expect(a).toEqual(b);
    expect(a).toHaveLength(20);
    expect(a.every((f) => f >= 0 && f < 1)).toBe(true);
    expect(await floats('seed', 'client', 8, 1)).not.toEqual(a.slice(0, 1));
  });
  it('rotation reveals the previous seed matching its hash', async () => {
    const f = await newFair('me');
    const g = await rotate({ ...f, nonce: 12 });
    expect(g.previous!.serverSeed).toBe(f.serverSeed);
    expect(await sha256(g.previous!.serverSeed)).toBe(f.serverSeedHash);
    expect(g.nonce).toBe(0);
    expect(g.clientSeed).toBe('me');
  });
});

describe('payout math (RTP 99%)', () => {
  it('dice', () => {
    expect(R.diceRoll(0)).toBe(0);
    expect(R.diceRoll(0.99999999)).toBe(100);
    expect(R.diceMultiplier(50)).toBe(1.98);
    expect(R.diceMultiplier(R.diceChance(50.5, true))).toBe(2);
  });
  it('limbo / crash distribution P(>=x) = 0.99/x', () => {
    expect(R.limboResult(0)).toBe(1);
    expect(R.limboResult(0.5)).toBe(1.98);
    // 정확한 생존 확률: f >= 1 - 0.99/x
    const p = (x: number) => 1 - (1 - 0.99 / x);
    expect(p(2)).toBeCloseTo(0.495);
    expect(R.limboResult(1 - 0.99 / 2)).toBe(2);
    expect(R.limboResult(1 - 0.99 / 2 - 1e-9)).toBeLessThan(2);
  });
  it('mines multipliers', () => {
    expect(R.minesMultiplier(1, 1)).toBeCloseTo(1.03125, 3);
    expect(R.minesMultiplier(3, 0)).toBe(1);
    expect(R.minesMultiplier(24, 1)).toBeCloseTo(24.75, 2);
    const layout = R.minesLayout([0.1, 0.5, 0.9], 3);
    expect(new Set(layout).size).toBe(3);
  });
  it('hilo options sum and step RTP', () => {
    for (let r = 1; r <= 13; r++) for (const o of R.hiloOptions(r)) expect(o.p * R.hiloStepMultiplier(o.p)).toBeCloseTo(0.99);
  });
  it('plinko tables are symmetric with RTP within 98-99.5%', () => {
    for (const rows of R.PLINKO_ROWS)
      for (const risk of ['low', 'medium', 'high'] as const) {
        const t = R.plinkoTable(rows, risk);
        expect(t).toEqual([...t].reverse());
        const rtp = R.plinkoRtp(rows, risk);
        expect(rtp).toBeGreaterThan(0.98);
        expect(rtp).toBeLessThan(0.995);
      }
  });
  it('keno tables RTP within 98-99.5%', () => {
    for (let n = 1; n <= 10; n++)
      for (const risk of ['classic', 'low', 'medium', 'high'] as const) {
        const rtp = R.kenoRtp(n, risk);
        expect(rtp).toBeGreaterThan(0.98);
        expect(rtp).toBeLessThan(0.995);
      }
    const d = R.kenoDraw(Array.from({ length: 10 }, (_, i) => i / 10));
    expect(new Set(d).size).toBe(10);
  });
  it('crash curve', () => {
    expect(R.crashMultiplierAt(0)).toBe(1);
    expect(R.crashMultiplierAt(R.crashTimeFor(2) + 1)).toBe(2);
  });
});

describe('casino state', () => {
  it('dice win pays out and records', () => {
    const s = rich();
    const { rec, win } = E.betDice(s, { amount: 100, target: 50, over: false }, [0.1], META, T0);
    expect(win).toBe(true);
    expect(rec.payout).toBe(198);
    expect(s.balance).toBe(1098);
    expect(s.bets).toHaveLength(1);
    expect(s.stats.wagered).toBe(100);
  });
  it('rejects bets over balance', () => {
    const s = rich();
    expect(() => E.betLimbo(s, { amount: 2000, target: 2 }, [0.9], META, T0)).toThrow();
  });
  it('mines: cashout and explode', () => {
    const s = rich();
    E.startMines(s, { amount: 100, mines: 3 }, [0, 0, 0], META, T0); // 지뢰 0,1,2
    expect(s.active.mines!.layout).toEqual([0, 1, 2]);
    expect(s.balance).toBe(900);
    expect(() => E.startMines(s, { amount: 10, mines: 3 }, [0, 0, 0], META, T0)).toThrow();
    expect(E.revealMine(s, 5, T0).hit).toBe(false);
    const rec = E.cashoutMines(s, T0);
    expect(rec.multiplier).toBeCloseTo(R.minesMultiplier(3, 1));
    E.startMines(s, { amount: 100, mines: 3 }, [0, 0, 0], META, T0);
    const r = E.revealMine(s, 1, T0);
    expect(r.hit).toBe(true);
    expect(r.rec!.payout).toBe(0);
    expect(s.active.mines).toBeUndefined();
  });
  it('hilo: correct guesses multiply, wrong loses', () => {
    const s = rich();
    E.startHilo(s, 100, [0.2], META, T0);
    const first = s.active.hilo!.cards[0];
    const opt = R.hiloOptions(first.rank)[0];
    const winCard = opt.guess === 'lower' ? { rank: 1, suit: 0 } : { rank: 13, suit: 0 };
    expect(E.guessHilo(s, opt.guess, winCard, T0).correct).toBe(true);
    expect(s.active.hilo!.multiplier).toBeGreaterThan(1);
    const rec = E.cashoutHilo(s, T0);
    expect(rec.payout).toBeGreaterThan(100);
  });
  it('crash: auto cashout resolves by time', () => {
    const s = rich();
    E.startCrash(s, { amount: 100, autoCashout: 2 }, [0.9], META, T0); // crash point 9.9x
    expect(s.active.crash!.crashPoint).toBe(9.9);
    expect(E.resolveCrash(s, T0 + 1000)).toBeUndefined();
    const rec = E.resolveCrash(s, T0 + E.CRASH_DELAY + R.crashTimeFor(2) + 50)!;
    expect(rec.multiplier).toBe(2);
    expect(s.balance).toBe(1100);
  });
  it('crash: busts without cashout', () => {
    const s = rich();
    E.startCrash(s, { amount: 100 }, [0.5], META, T0); // 1.98x
    expect(() => E.cashoutCrash(s, T0 + E.CRASH_DELAY + R.crashTimeFor(3))).not.toThrow();
    expect(s.bets[0].payout).toBe(0);
  });
  it('binary settles win, loss and tie', () => {
    const s = rich();
    // 정해진 만기만 (15초도 가능)
    expect(() => E.openBinary(structuredClone(s), { symbol: 'BTCUSDT', direction: 'up', amount: 1, durationMs: 15_000 }, 100, T0)).not.toThrow();
    expect(() => E.openBinary(structuredClone(s), { symbol: 'BTCUSDT', direction: 'up', amount: 1, durationMs: 20_000 }, 100, T0)).toThrow();
    // 바이너리 종목 8개 밖은 거절
    expect(() => E.openBinary(structuredClone(s), { symbol: 'ASTERUSDT', direction: 'up', amount: 1, durationMs: 15_000 }, 100, T0)).not.toThrow();
    expect(() => E.openBinary(structuredClone(s), { symbol: 'GRAMUSDT', direction: 'up', amount: 1, durationMs: 15_000 }, 100, T0)).toThrow();
    const a = E.openBinary(s, { symbol: 'BTCUSDT', direction: 'up', amount: 100, durationMs: 60_000 }, 100, T0);
    const b = E.openBinary(s, { symbol: 'BTCUSDT', direction: 'down', amount: 100, durationMs: 60_000 }, 100, T0);
    const c = E.openBinary(s, { symbol: 'BTCUSDT', direction: 'down', amount: 100, durationMs: 60_000 }, 100, T0);
    expect(s.balance).toBe(700);
    expect(E.settleBinary(s, a.id, 101, T0).payout).toBe(195);
    expect(E.settleBinary(s, b.id, 101, T0).payout).toBe(0);
    expect(E.settleBinary(s, c.id, 100, T0).payout).toBe(100);
    expect(s.balance).toBe(995);
  });
});

describe('chicken · moles · flip', () => {
  it('chicken cashout EV is 99% at every step', () => {
    for (const l of R.CHICKEN_LEVELS) {
      const { cars, lanes } = R.CHICKEN[l];
      for (let k = 1; k <= lanes; k++) {
        const ev = ((25 - cars) / 25) ** k * R.chickenMultiplier(l, k);
        expect(ev).toBeLessThanOrEqual(0.99 + 1e-9);
        expect(ev).toBeGreaterThan(0.98);
      }
    }
  });
  it('chicken death lane follows floats', () => {
    expect(R.chickenDeath([0.5, 0.01, 0.9], 'easy')).toBe(1);
    expect(R.chickenDeath(Array(24).fill(0.99), 'easy')).toBe(24);
    expect(R.chickenDeath([0.39], 'expert')).toBe(0);
  });
  it('chicken engine: step, cashout, crash', () => {
    const s = rich();
    E.startChicken(s, { amount: 10, level: 'medium' }, [0.9, 0.9, 0.01, ...Array(21).fill(0.9)], META, T0);
    expect(s.balance).toBe(990);
    expect(E.stepChicken(s, T0).dead).toBe(false);
    expect(E.stepChicken(s, T0).dead).toBe(false);
    const r = E.stepChicken(s, T0);
    expect(r.dead).toBe(true);
    expect(r.rec!.payout).toBe(0);
    E.startChicken(s, { amount: 10, level: 'medium' }, Array(24).fill(0.9), META, T0);
    E.stepChicken(s, T0);
    const c = E.cashoutChicken(s, T0);
    expect(c.multiplier).toBe(R.chickenMultiplier('medium', 1));
    expect(s.active.chicken).toBeUndefined();
  });
  it('moles EV is 99% for every combination', () => {
    const C = (n: number, k: number) => {
      let r = 1;
      for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
      return r;
    };
    for (let m = 1; m <= 8; m++)
      for (let n = 1; n <= m; n++) {
        const ev = (C(m, n) / C(9, n)) * R.molesMultiplier(m, n);
        expect(ev).toBeLessThanOrEqual(0.99 + 1e-9);
        expect(ev).toBeGreaterThan(0.985);
      }
    expect(R.molesMultiplier(3, 4)).toBe(0);
  });
  it('moles engine wins only when every pick has a mole', () => {
    const s = rich();
    const fs = [0, 0, 0, 0, 0, 0, 0, 0]; // 두더지 0,1,2
    expect(E.betMoles(s, { amount: 10, moles: 3, picks: [0, 2] }, fs, META, T0).win).toBe(true);
    expect(E.betMoles(s, { amount: 10, moles: 3, picks: [0, 5] }, fs, META, T0).win).toBe(false);
    expect(() => E.betMoles(s, { amount: 10, moles: 2, picks: [0, 1, 2] }, fs, META, T0)).toThrow();
  });
  it('flip doubles and loses on a wrong call', () => {
    expect(R.flipMultiplier(1)).toBe(1.98);
    for (let k = 1; k <= R.FLIP_MAX; k++) expect(0.5 ** k * R.flipMultiplier(k)).toBeLessThanOrEqual(0.99 + 1e-9);
    const s = rich();
    E.startFlip(s, 10, [0.1, 0.9, 0.2, ...Array(17).fill(0.5)], META, T0);
    expect(E.pickFlip(s, 0, T0).correct).toBe(true);
    expect(E.pickFlip(s, 1, T0).correct).toBe(true);
    const rec = E.cashoutFlip(s, T0);
    expect(rec.multiplier).toBe(3.96);
    E.startFlip(s, 10, Array(20).fill(0.1), META, T0);
    expect(E.pickFlip(s, 1, T0).rec!.payout).toBe(0);
  });
});
