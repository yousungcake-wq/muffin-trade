import { describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/game';
import { newFair } from '../../src/casino/fair';
import type { GameState } from '../../src/engine/types';
import { OPS } from './ops';
import { viewState } from './view';
import type { Market } from './market';

const mk: Market = {
  price: async () => 100,
  mark: async () => 100,
  priceAt: async () => 100,
  range: async () => [],
  trades: async () => [],
};

async function fresh(balance = 100): Promise<GameState> {
  const s = newGame(Date.now(), await newFair());
  s.balance = balance;
  return s;
}
const run = async (s: GameState, op: string, args?: unknown) => OPS[op](s, args, { now: Date.now(), mk });

describe('server ops', () => {
  it('진행 중 라운드의 비밀값은 보기 상태·응답에서 가려진다', async () => {
    const s = await fresh();
    const r = (await run(s, 'startMines', { amount: 1, mines: 3 })) as { layout: number[] };
    expect(r.layout).toEqual([]);
    expect(s.active.mines!.layout).toHaveLength(3);
    const v = viewState(s);
    expect(v.active.mines!.layout).toEqual([]);
    expect(v.fair.serverSeed).toBe('');
    expect(s.fair.serverSeed).not.toBe('');
  });

  it('끝난 라운드는 배치를 공개한다', async () => {
    const s = await fresh();
    await run(s, 'startMines', { amount: 1, mines: 24 });
    const r = (await run(s, 'revealMine', 0)) as { hit: boolean; layout?: number[] };
    expect(r.hit).toBe(true);
    expect(r.layout).toHaveLength(24);
  });

  it('바이퍼 · 풍선: 남은 주사위와 터지는 펌프는 끝날 때까지 가려진다', async () => {
    const s = await fresh();
    const v = (await run(s, 'startViper', { amount: 1, level: 'easy' })) as { dice: number[] };
    expect(v.dice).toEqual([]);
    expect(s.active.viper!.dice).toHaveLength(200);
    const r = (await run(s, 'rollViper')) as { dice: number[]; rec?: unknown; all?: number[] };
    expect(viewState(s).active.viper?.dice.length ?? 0).toBeLessThanOrEqual(2);
    if (!r.rec) {
      const c = (await run(s, 'cashoutViper')) as { all: number[] };
      expect(c.all).toHaveLength(200);
    } else expect(r.all).toHaveLength(200);
    const b = (await run(s, 'startBalloon', { amount: 1, level: 'medium' })) as { pop: number };
    expect(b.pop).toBe(-1);
    expect(viewState(s).active.balloon!.pop).toBe(-1);
    expect(s.active.balloon!.pop).toBeGreaterThanOrEqual(0);
  });

  it('슬롯: 구매는 100배를 받고 nonce 를 하나 쓴다', async () => {
    const s = await fresh(1000);
    const n = s.fair.nonce;
    const r = (await run(s, 'slot', { amount: 1, buy: true })) as { rec: { amount: number; payout: number }; res: { free: unknown[] } };
    expect(r.rec.amount).toBe(100);
    expect(r.res.free.length).toBeGreaterThanOrEqual(10);
    expect(s.fair.nonce).toBe(n + 1);
    expect(s.balance).toBeCloseTo(900 + r.rec.payout, 6);
    await expect(run(s, 'slot', { amount: 100, buy: true })).rejects.toThrow();
  });

  it('잘못된 인자는 거절한다', async () => {
    const s = await fresh();
    await expect(run(s, 'dice', { amount: '1', target: 50, over: true })).rejects.toThrow();
    await expect(run(s, 'dice', { amount: 1.001, target: 50, over: true })).rejects.toThrow();
    await expect(run(s, 'farmBuy', { g: 0, item: 'radish', qty: -3 })).rejects.toThrow();
    await expect(run(s, 'placeOrder', { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 50, leverage: 1000 })).rejects.toThrow();
    expect(s.balance).toBe(100);
  });

  it('시장가 체결과 함께 현재가보다 불리하지 않은 손절가는 거절', async () => {
    const s = await fresh();
    await expect(run(s, 'placeOrder', { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 50, leverage: 10, sl: 150 })).rejects.toThrow();
  });

  it('nonce 는 요청마다 하나씩 오른다', async () => {
    const s = await fresh();
    for (let i = 0; i < 5; i++) await run(s, 'dice', { amount: 1, target: 50, over: true });
    expect(s.fair.nonce).toBe(5);
    expect(new Set(s.bets.map((b) => b.nonce)).size).toBe(5);
  });
});
