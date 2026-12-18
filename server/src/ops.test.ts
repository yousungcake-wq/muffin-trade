import { describe, expect, it } from 'vitest';
import { newGame, placeOrder, pruneLeverage } from '../../src/engine/game';
import { MAX_BINARY, MAX_LEVERAGE_KEYS, MAX_ORDERS, MAX_SYMBOLS } from '../../src/engine/config';
import { market } from './market';
import { GameError } from '../../src/engine/game';
import { newFair } from '../../src/casino/fair';
import type { GameState } from '../../src/engine/types';
import { OPS, SEED_EPOCH, getOp, refreshSeed } from './ops';
import { viewState } from './view';
import { advanceFutures } from './tick';
import type { Market } from './market';

const mk: Market = {
  price: async () => 100,
  mark: async () => 100,
  priceAt: async () => 100,
  range: async () => [],
  trades: async () => [],
  listed: async (s) => s !== 'ZZZZUSDT',
};

async function fresh(balance = 100): Promise<GameState> {
  const s = newGame(Date.now(), await newFair());
  s.balance = balance;
  return s;
}
const run = async (s: GameState, op: string, args?: unknown) => OPS[op](s, args, { now: Date.now(), mk });

describe('server ops', () => {
  it('프로토타입 이름으로는 처리 함수를 찾을 수 없다 (서버 시드 유출 방지)', () => {
    for (const name of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', '__defineGetter__', 'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString']) {
      expect(getOp(name)).toBeUndefined();
      expect((OPS as Record<string, unknown>)[name]).toBeUndefined();
    }
    expect(getOp(123)).toBeUndefined();
    expect(getOp('dice')).toBeTypeOf('function');
    expect(Object.isFrozen(OPS)).toBe(true);
  });

  it('유출됐을 수 있는 시드는 진행 중 게임이 없을 때 한 번만 강제로 바뀐다', async () => {
    const s = await fresh();
    const old = s.fair.serverSeed;
    await run(s, 'startMines', { amount: 1, mines: 3 });
    expect(await refreshSeed(s)).toBe(false); // 진행 중이면 미룸
    expect(s.fair.serverSeed).toBe(old);
    await run(s, 'cashoutMines').catch(() => run(s, 'revealMine', 0));
    if (s.active.mines) s.active.mines = undefined;
    expect(await refreshSeed(s)).toBe(true);
    expect(s.fair.serverSeed).not.toBe(old);
    expect(s.fair.previous?.serverSeed).toBe(old); // 이전 시드는 공개되어 검증 가능
    expect(s.fair.epoch).toBe(SEED_EPOCH);
    expect(await refreshSeed(s)).toBe(false); // 한 번만
  });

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
    // 24개면 0번 칸이 안전할 확률 1/25 → 지뢰를 밟을 때까지 새 판
    let r: { hit: boolean; layout?: number[] };
    do {
      const s = await fresh();
      await run(s, 'startMines', { amount: 1, mines: 24 });
      r = (await run(s, 'revealMine', 0)) as typeof r;
    } while (!r.hit);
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

  it('요트: 남은 주사위는 끝날 때까지 가려지고, 끝나면 전부 공개된다', async () => {
    const s = await fresh(1000);
    const n0 = s.fair.nonce;
    const r = (await run(s, 'startYacht', { amount: 10 })) as { round: { pool: number[]; faces: number[] } };
    expect(r.round.pool).toEqual([]);
    expect(r.round.faces.every((x) => x >= 1 && x <= 6)).toBe(true);
    expect(s.active.yacht!.pool).toHaveLength(180);
    expect(viewState(s).active.yacht!.pool).toEqual([]);
    expect(s.fair.nonce).toBe(n0 + 1);
    await expect(run(s, 'rollYacht', { held: [true, true] })).rejects.toThrow(GameError);
    await expect(run(s, 'rollYacht', { held: [1, 0, 0, 0, 0] })).rejects.toThrow(GameError);
    await expect(run(s, 'scoreYacht', { cat: 'toString' })).rejects.toThrow(GameError);
    const rr = (await run(s, 'rollYacht', { held: [true, false, false, false, false] })) as { round: { pool: number[]; roll: number } };
    expect(rr.round.pool).toEqual([]);
    expect(rr.round.roll).toBe(2);
    expect(s.fair.nonce).toBe(n0 + 1); // 이어 가는 요청은 nonce 를 쓰지 않는다
    const cats = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes', 'choice', 'four', 'full', 'small', 'large', 'yacht'];
    let last: { rec?: { amount: number }; pool?: number[]; round?: { pool: number[] } } = {};
    for (const cat of cats) {
      last = (await run(s, 'scoreYacht', { cat })) as typeof last;
      if (!last.rec) expect(last.round!.pool).toEqual([]);
    }
    expect(last.rec!.amount).toBe(10);
    expect(last.pool).toHaveLength(180);
    expect(s.active.yacht).toBeUndefined();
  });

  it('슬롯: 스핀은 nonce 를 하나 쓰고, 보너스 구매는 거절한다', async () => {
    const s = await fresh(1000);
    const n = s.fair.nonce;
    const r = (await run(s, 'slot', { amount: 1 })) as { rec: { amount: number; payout: number } };
    expect(r.rec.amount).toBe(1);
    expect(s.fair.nonce).toBe(n + 1);
    expect(s.balance).toBeCloseTo(999 + r.rec.payout, 6);
    await expect(run(s, 'slot', { amount: 1, buy: true })).rejects.toThrow();
  });

  it('Booster · Gems · Dig: 한 판에 nonce 하나, 잘못된 인자는 거절', async () => {
    const s = await fresh(1000);
    const n = s.fair.nonce;
    const b = (await run(s, 'booster', { amount: 1 })) as { rec: { amount: number }; cards: unknown[] };
    expect(b.cards).toHaveLength(5);
    const g = (await run(s, 'gems', { amount: 1 })) as { gems: number[]; hand: string };
    expect(g.gems).toHaveLength(5);
    const d = (await run(s, 'dig', { amount: 1, target: 2, drill: 2 })) as { depths: number[]; result: number };
    expect(d.depths).toHaveLength(3);
    expect(d.result).toBe(d.depths[2]);
    expect(s.fair.nonce).toBe(n + 3);
    await expect(run(s, 'dig', { amount: 1, target: 2, drill: 1.5 })).rejects.toThrow();
    await expect(run(s, 'dig', { amount: 1, target: 0.5, drill: 0 })).rejects.toThrow();
    await expect(run(s, 'gems', { amount: -1 })).rejects.toThrow();
    expect(s.fair.nonce).toBe(n + 3);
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

  it('지정가 주문 수·종목 수에 상한이 있다 (응답 증폭 방지)', async () => {
    const s = await fresh(1e7);
    // 지정가는 앱에서 없앴지만 엔진 상한은 그대로 검사 (예전에 걸린 주문 · 상태 크기)
    const lim = async (symbol: string) => placeOrder(s, { symbol, side: 'long', type: 'limit', notional: 10, price: 50, leverage: 1 }, 100, Date.now());
    for (let i = 0; i < MAX_SYMBOLS; i++) await lim(`S${String.fromCharCode(65 + (i % 26))}${i}USDT`);
    await expect(lim('NEWCOINUSDT')).rejects.toThrow(GameError);
    while (s.orders.length < MAX_ORDERS) await lim('SA0USDT');
    await expect(lim('SA0USDT')).rejects.toThrow(GameError);
    expect(s.orders).toHaveLength(MAX_ORDERS);
  });

  it('새 지정가 주문은 받지 않는다 (시장가만)', async () => {
    const s = await fresh(1000);
    await expect(run(s, 'placeOrder', { symbol: 'BTCUSDT', side: 'long', type: 'limit', notional: 10, price: 50, leverage: 1 })).rejects.toThrow('지정가');
  });

  it('청산 요청은 시세 확인 없이 청산가로 정리된다', async () => {
    const s = await fresh(1000);
    await run(s, 'placeOrder', { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 100, leverage: 10 });
    const bal = s.balance;
    const ev = await run(s, 'liquidate', { symbol: 'BTCUSDT' });
    expect(ev).toMatchObject({ kind: 'danger' });
    expect(s.positions.BTCUSDT).toBeUndefined();
    expect(s.balance).toBeCloseTo(bal, 6); // 증거금 10 전부 잃음
    expect(s.stats.liquidations).toBe(1);
    expect(await run(s, 'liquidate', { symbol: 'BTCUSDT' })).toBeUndefined(); // 두 번째는 아무 일 없음
  });

  it('바이너리 동시 진행 수에 상한이 있다', async () => {
    const s = await fresh(1e6);
    const open = () => run(s, 'openBinary', { symbol: 'BTCUSDT', direction: 'up', amount: 1, durationMs: 60_000 });
    for (let i = 0; i < MAX_BINARY; i++) await open();
    await expect(open()).rejects.toThrow(GameError);
  });

  it('레버리지 설정은 오래된 것부터 정리된다', async () => {
    const s = await fresh();
    for (let i = 0; i < 200; i++) s.leverage[`X${i}USDT`] = 5;
    pruneLeverage(s);
    expect(Object.keys(s.leverage).length).toBeLessThanOrEqual(MAX_LEVERAGE_KEYS);
    await run(s, 'setLeverage', { symbol: 'BTCUSDT', leverage: 7 });
    expect(s.leverage.BTCUSDT).toBe(7);
    expect(Object.keys(s.leverage).length).toBeLessThanOrEqual(MAX_LEVERAGE_KEYS);
  });

  it('상장되지 않은 심볼은 500 이 아니라 안내 오류로 막힌다', async () => {
    const s = await fresh();
    await expect(run(s, 'placeOrder', { symbol: 'ZZZZUSDT', side: 'long', type: 'market', notional: 10, leverage: 1 })).rejects.toThrow(GameError);
    await expect(run(s, 'setLeverage', { symbol: 'ZZZZUSDT', leverage: 3 })).rejects.toThrow(GameError);
    await expect(run(s, 'openBinary', { symbol: 'ZZZZUSDT', direction: 'up', amount: 1, durationMs: 60_000 })).rejects.toThrow(GameError);
    expect(s.leverage.ZZZZUSDT).toBeUndefined();
  });

  it('거래소 응답이 실패해도 GameError 로 바뀐다', async () => {
    const orig = globalThis.fetch;
    try {
      globalThis.fetch = (async () => new Response('nope', { status: 400 })) as typeof fetch;
      await expect(market.price('QQQQUSDT')).rejects.toThrow(GameError);
      globalThis.fetch = (async () => { throw new Error('down'); }) as typeof fetch;
      await expect(market.price('QQQQUSDT')).rejects.toThrow(GameError);
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('진입 전 가격으로 청산되지 않는다 (진입 37분 · 청산 36분 버그)', async () => {
    const s = await fresh(1000);
    const t0 = Date.UTC(2026, 11, 9, 9, 30);
    s.lastSeen = t0; // 포지션 없이 접속해 있던 시각 (예전엔 이 값이 그대로 남았다)
    const open = t0 + 7 * 60_000 + 20_000; // 37분 20초 진입
    s.positions.EDENUSDT = { symbol: 'EDENUSDT', side: 'long', qty: 60, entry: 0.10369, leverage: 125, margin: 0.05, openedAt: open };
    const candle = (min: number, low: number) => ({ time: (t0 + min * 60_000) / 1000, open: 0.1037, high: 0.1038, low, close: 0.1037, volume: 1 });
    // 36분 캔들에 청산가 아래 저가가 있었고, 진입 뒤에는 없었다
    const range = async () => [candle(6, 0.1028), candle(7, 0.1036), candle(8, 0.1036)];
    const ev: unknown[] = [];
    await advanceFutures(s, t0 + 9 * 60_000, { ...mk, range: range as unknown as Market['range'] }, ev as never);
    expect(s.positions.EDENUSDT).toBeDefined();
    expect(s.stats.liquidations).toBe(0);
    // 진입 뒤 캔들에서 실제로 내려가면 청산된다
    const range2 = async () => [candle(9, 0.1028)];
    await advanceFutures(s, t0 + 11 * 60_000, { ...mk, range: range2 as unknown as Market['range'] }, ev as never);
    expect(s.positions.EDENUSDT).toBeUndefined();
  });
});
