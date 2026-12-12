import { describe, expect, it } from 'vitest';
import * as G from './game';
import { HOUR } from './config';
import { migrate } from './migrate';

const FAIR = { serverSeed: 'a'.repeat(64), serverSeedHash: 'h', clientSeed: 'c', nonce: 0 };

const T0 = Date.UTC(2026, 11, 5, 3, 0, 0); // 2026-12-05 12:00 KST

function rich(balance = 10_000) {
  const s = G.newGame(T0, FAIR);
  s.balance = balance;
  return s;
}

describe('trading', () => {
  it('opens and closes a long, paying a 0.01% margin fee on close', () => {
    const s = rich();
    G.placeOrder(s, { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 1000, leverage: 10 }, 100, T0);
    expect(s.balance).toBeCloseTo(9900);
    G.closePosition(s, 'BTCUSDT', 1, 110, T0);
    // 증거금 100 × 10배 × 0.01% = 0.1
    expect(s.balance).toBeCloseTo(10_099.9);
    expect(s.trades[0].fee).toBeCloseTo(0.1);
    expect(s.xp).toBeCloseTo(10);
    expect(s.positions.BTCUSDT).toBeUndefined();
  });

  it('charges no margin fee on liquidation', () => {
    const s = rich();
    G.placeOrder(s, { symbol: 'X', side: 'long', type: 'market', notional: 1000, leverage: 10 }, 100, T0);
    G.processPrices(s, { X: { last: 89, mark: 89 } }, T0);
    expect(s.positions.X).toBeUndefined();
    expect(s.balance).toBeCloseTo(9900);
    expect(s.trades[0].fee).toBeUndefined();
    expect(s.xp ?? 0).toBe(0);
  });

  it('levels up and opens a level box', () => {
    const s = rich();
    expect(G.addXp(s, 'dice', 499, T0)).toBe(0);
    expect(G.addXp(s, 'dice', 1, T0)).toBe(1);
    // 보상은 직접 받아야 한다
    expect(s.balance).toBe(10_000);
    expect(G.levelPending(s)).toEqual({ count: 1, total: 12.5 });
    const r = G.claimLevels(s, T0, undefined, () => 0);
    expect(r.boxes).toEqual([{ level: 2, amount: 5, tier: 0 }]);
    expect(s.balance).toBeCloseTo(10_005);
    expect(s.ledger[0].kind).toBe('level');
    expect(() => G.claimLevels(s, T0, undefined, () => 0)).toThrow();
    s.xpBoost = { dice: 80 };
    G.addXp(s, 'dice', 100, T0); // 상한 50%
    expect(s.xp).toBeCloseTo(650);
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
      G.placeOrder(s, { symbol: 'X', side: 'long', type: 'market', notional: 700_000, leverage: 125 }, 100, T0),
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
    expect(s.balance).toBeCloseTo(9949.9);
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

});

describe('rewards', () => {
  it('daily attendance once per KST day', () => {
    const s = G.newGame(T0, FAIR);
    G.claimAttendance(s, T0);
    expect(s.balance).toBe(100);
    expect(() => G.claimAttendance(s, T0 + HOUR)).toThrow();
    G.claimAttendance(s, T0 + 13 * HOUR); // 다음날 01:00 KST
    expect(s.balance).toBe(200);
  });

  it('boxes: start 2, bankrupt only, 20m recharge up to 3, 5 per day', () => {
    const s = G.newGame(T0, FAIR);
    expect(s.boxes).toBe(2);
    s.balance = 100;
    expect(() => G.openBox(s, T0, 0.1)).toThrow();
    s.balance = 5;
    const { amount } = G.openBox(s, T0, 0.1);
    expect(amount).toBe(20);
    expect(s.boxes).toBe(1);
    G.refillBoxes(s, T0 + 19 * 60_000);
    expect(s.boxes).toBe(1);
    G.refillBoxes(s, T0 + 20 * 60_000);
    expect(s.boxes).toBe(2);
    G.refillBoxes(s, T0 + 3 * HOUR);
    expect(s.boxes).toBe(3);
    expect(s.nextBoxAt).toBeNull();
    // 같은 날 5개까지
    let t = T0 + 3 * HOUR;
    for (let i = 1; i < 5; i++) {
      s.balance = 5;
      G.refillBoxes(s, (t += HOUR));
      G.openBox(s, t, 0.1);
    }
    s.balance = 5;
    G.refillBoxes(s, (t += HOUR));
    expect(s.boxes).toBeGreaterThan(0);
    expect(G.canOpenBox(s, t)).toBe(false);
    expect(() => G.openBox(s, t, 0.1)).toThrow(/하루/);
    expect(G.canOpenBox(s, T0 + 24 * HOUR)).toBe(true);
  });

  it('money box collects sub-cent change; withdraw at 20 with +5 bonus', () => {
    const s = G.newGame(T0, FAIR);
    s.balance = 10.123456;
    expect(G.settleCents(s, T0)).toBeNull();
    expect(s.balance).toBe(10.12);
    expect(s.moneyBox).toBeCloseTo(0.003456, 9);
    // 부동소수 오차로 9.9999999 가 되어도 10.00 으로
    s.balance = 9.999999999;
    G.settleCents(s, T0);
    expect(s.balance).toBe(10);
    s.moneyBox = 19.999;
    s.balance = 1.0055;
    // 가득 차도 자동 지급하지 않는다
    expect(G.settleCents(s, T0)).toBeNull();
    expect(s.balance).toBeCloseTo(1, 9);
    expect(s.moneyBox).toBeCloseTo(20.0045, 9);
    // 직접 인출하면 모인 만큼 + 보너스 5
    G.withdrawMoneyBox(s, T0);
    expect(s.balance).toBeCloseTo(26, 9);
    expect(s.moneyBox).toBeCloseTo(0.0045, 9);
    expect(s.ledger[0].kind).toBe('moneybox');
    expect(() => G.withdrawMoneyBox(s, T0)).toThrow(/20/);
    // 넘치게 모여도 보너스는 5 뿐
    s.moneyBox = 33.5;
    G.withdrawMoneyBox(s, T0);
    expect(s.balance).toBeCloseTo(26 + 33.5 + 5, 9);
    expect(s.moneyBox).toBeCloseTo(0, 9);
    // 0.01 아래 베팅은 불가
    expect(() => G.debit(s, 1.005)).toThrow(/둘째/);
    expect(() => G.debit(s, 1.01)).not.toThrow();
  });

  it('bankruptcy counts active casino rounds and binaries', () => {
    const s = G.newGame(T0, FAIR);
    s.balance = 3;
    expect(G.isBankrupt(s)).toBe(true);
    s.binary.push({ id: 'b', symbol: 'X', direction: 'up', amount: 2, payout: 3.9, strike: 1, openedAt: T0, expiresAt: T0 + 60_000 });
    expect(G.isBankrupt(s)).toBe(false);
  });
});

describe('migration v1 -> v2', () => {
  it('keeps balance and positions, refunds unloaned assets, forgives debt', () => {
    const v1 = {
      version: 1, createdAt: T0, balance: 500, debt: 9999, positions: {}, orders: [], leverage: { BTCUSDT: 10 },
      assets: [{ price: 1000 }, { price: 5000, loan: { principal: 10000 } }], lastAttendDay: '2026-12-04', boxes: 3, nextBoxAt: null,
      trades: [{ id: 't', debtPaid: 1, symbol: 'X' }], ledger: [{ kind: 'debt_add', amount: 1 }, { kind: 'box', amount: 200 }],
      lastSeen: T0, stats: { realized: 5, liquidations: 1, boxesOpened: 2, bestTrade: 3 },
    };
    const s = migrate(v1, T0, FAIR);
    expect(s.version).toBe(2);
    expect(s.balance).toBe(1500);
    expect(s.leverage.BTCUSDT).toBe(10);
    expect(s.boxes).toBe(3);
    expect('debt' in s).toBe(false);
    expect(s.ledger[0].kind).toBe('migration');
    expect(s.ledger.some((l) => (l.kind as string) === 'debt_add')).toBe(false);
    expect(s.stats.wagered).toBe(0);
    expect(s.stats.realized).toBe(5);
  });
});

describe('level box', () => {
  it('averages 2.5% of the level XP and has no level cap', async () => {
    const { LEVEL_BOX, levelBoxPrize, levelBoxValue, levelOf, xpForLevel } = await import('./level');
    const w = LEVEL_BOX.reduce((a, b) => a + b.weight, 0);
    expect(w).toBeCloseTo(100);
    const ev = LEVEL_BOX.reduce((a, b) => a + (b.weight / w) * b.mult, 0);
    expect(ev).toBeGreaterThan(0.98);
    expect(ev).toBeLessThan(1.01);
    expect(levelBoxValue(1)).toBeCloseTo(12.5);
    expect(levelBoxPrize(1, 0.999).tier).toBe(4);
    expect(levelBoxPrize(1, 0.999).amount).toBeCloseTo(187.5);
    let xp = 0;
    for (let l = 1; l < 120; l++) xp += xpForLevel(l);
    expect(levelOf(xp).level).toBe(120);
  });
});
