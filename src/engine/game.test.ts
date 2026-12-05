import { describe, expect, it } from 'vitest';
import * as G from './game';
import { HOUR } from './config';

const T0 = Date.UTC(2026, 11, 5, 3, 0, 0); // 2026-12-05 12:00 KST

function rich(balance = 10_000) {
  const s = G.newGame(T0);
  s.balance = balance;
  return s;
}

describe('trading', () => {
  it('opens and closes a long with no fees', () => {
    const s = rich();
    G.placeOrder(s, { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 1000, leverage: 10 }, 100, T0);
    expect(s.balance).toBeCloseTo(9900);
    G.closePosition(s, 'BTCUSDT', 1, 110, T0);
    expect(s.balance).toBeCloseTo(10_100);
    expect(s.positions.BTCUSDT).toBeUndefined();
  });

  it('liquidates only when mark strictly crosses the liquidation price', () => {
    const s = rich();
    G.placeOrder(s, { symbol: 'X', side: 'long', type: 'market', notional: 1000, leverage: 10 }, 100, T0);
    expect(G.liqPrice(s.positions.X)).toBeCloseTo(90);
    G.processPrices(s, { X: { last: 90, mark: 90 } }, T0);
    expect(s.positions.X).toBeDefined();
    const ev = G.processPrices(s, { X: { last: 89.99, mark: 89.99 } }, T0);
    expect(s.positions.X).toBeUndefined();
    expect(ev[0].kind).toBe('danger');
    expect(s.balance).toBeCloseTo(9900);
  });

  it('enforces leverage brackets but not at 5x or below', () => {
    const s = rich(10_000_000);
    expect(() =>
      G.placeOrder(s, { symbol: 'X', side: 'long', type: 'market', notional: 60_000, leverage: 125 }, 100, T0),
    ).toThrow();
    G.placeOrder(s, { symbol: 'Y', side: 'long', type: 'market', notional: 50_000_000, leverage: 5 }, 100, T0);
    expect(s.positions.Y.qty).toBeCloseTo(500_000);
  });

  it('rejects orders under 5 USDT', () => {
    const s = rich();
    expect(() => G.placeOrder(s, { symbol: 'X', side: 'long', type: 'market', notional: 4, leverage: 1 }, 100, T0)).toThrow();
  });

  it('flips position with an opposite larger order', () => {
    const s = rich();
    G.placeOrder(s, { symbol: 'X', side: 'long', type: 'market', notional: 1000, leverage: 10 }, 100, T0);
    G.placeOrder(s, { symbol: 'X', side: 'short', type: 'market', notional: 1500, leverage: 10 }, 100, T0);
    expect(s.positions.X.side).toBe('short');
    expect(s.positions.X.qty).toBeCloseTo(5);
    expect(s.balance).toBeCloseTo(9950);
  });

  it('fills limit orders and refunds on cancel', () => {
    const s = rich();
    G.placeOrder(s, { symbol: 'X', side: 'long', type: 'limit', price: 95, notional: 950, leverage: 10 }, 100, T0);
    expect(s.balance).toBeCloseTo(9905);
    G.processPrices(s, { X: { last: 96, mark: 96 } }, T0);
    expect(s.orders.length).toBe(1);
    G.processPrices(s, { X: { last: 94.5, mark: 94.5 } }, T0);
    expect(s.orders.length).toBe(0);
    expect(s.positions.X.entry).toBe(95);
    expect(s.balance).toBeCloseTo(9905);
  });

  it('takes 15% of profit for debt', () => {
    const s = rich();
    s.debt = 1000;
    G.placeOrder(s, { symbol: 'X', side: 'long', type: 'market', notional: 1000, leverage: 10 }, 100, T0);
    G.closePosition(s, 'X', 1, 110, T0); // +100
    expect(s.debt).toBeCloseTo(985);
    expect(s.balance).toBeCloseTo(10_085);
  });
});

describe('rewards', () => {
  it('daily attendance once per KST day', () => {
    const s = G.newGame(T0);
    G.claimAttendance(s, T0);
    expect(s.balance).toBe(1000);
    expect(() => G.claimAttendance(s, T0 + HOUR)).toThrow();
    G.claimAttendance(s, T0 + 13 * HOUR); // 다음날 01:00 KST
    expect(s.balance).toBe(2000);
  });

  it('boxes only when bankrupt and recharge every 8h up to 5', () => {
    const s = G.newGame(T0);
    s.balance = 100;
    expect(() => G.openBox(s, T0, 0.1)).toThrow();
    s.balance = 5;
    const { amount } = G.openBox(s, T0, 0.1);
    expect(amount).toBe(200);
    expect(s.boxes).toBe(0);
    G.refillBoxes(s, T0 + 100 * HOUR);
    expect(s.boxes).toBe(5);
    expect(s.nextBoxAt).toBeNull();
  });

  it('debt adjust 10% with min 100, once per day', () => {
    const s = G.newGame(T0);
    s.debt = 500;
    G.adjustDebt(s, T0);
    expect(s.debt).toBe(400);
    expect(() => G.adjustDebt(s, T0)).toThrow();
    s.debt = 10_000;
    G.adjustDebt(s, T0 + 24 * HOUR);
    expect(s.debt).toBe(9000);
  });
});

describe('assets & loans', () => {
  const item = { id: '', catalogId: 'house', name: '주택', emoji: '🏡', grade: 'B' as const, price: 10_000_000, cycleHours: 4, gainHours: 4, maxHours: 16 };

  it('matures and lends multiplier = hours/2, collects at due and pushes shortfall to debt', () => {
    const s = rich(10_000_000);
    G.buyAsset(s, { ...item, id: '2026-12-05#0' }, T0);
    const a = s.assets[0];
    expect(G.assetHours(a, T0 + 3 * HOUR)).toBe(0);
    expect(G.assetHours(a, T0 + 16 * HOUR)).toBe(16);
    expect(G.assetHours(a, T0 + 40 * HOUR)).toBe(16);
    G.takeLoan(s, a.uid, T0 + 16 * HOUR);
    expect(s.balance).toBe(80_000_000);
    s.balance = 70_000_000; // 10M 잃었다고 가정
    G.processTime(s, {}, T0 + 33 * HOUR);
    expect(s.assets.length).toBe(0);
    expect(s.balance).toBe(0);
    expect(s.debt).toBe(10_000_000);
  });

  it('force-closes positions at maturity before creating debt', () => {
    const s = rich(10_000_000);
    G.buyAsset(s, { ...item, id: '2026-12-05#0' }, T0);
    G.takeLoan(s, s.assets[0].uid, T0 + 4 * HOUR); // 4h, 2x → 20M
    G.placeOrder(s, { symbol: 'X', side: 'long', type: 'market', notional: 100_000_000, leverage: 5 }, 100, T0 + 4 * HOUR);
    expect(s.balance).toBe(0);
    G.processTime(s, { X: { mark: 100, last: 100 } }, T0 + 9 * HOUR);
    expect(s.positions.X).toBeUndefined();
    expect(s.debt).toBe(0);
    expect(s.balance).toBe(0);
  });

  it('shop is deterministic per day', () => {
    expect(G.shopForDay('2026-12-05')).toEqual(G.shopForDay('2026-12-05'));
    expect(G.shopForDay('2026-12-05')).toHaveLength(6);
  });
});
