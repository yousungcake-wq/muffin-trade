import { describe, expect, it } from 'vitest';
import { newGame, watchTick, WATCH_TICK_MS } from './game';

const FAIR = { serverSeed: 's', serverSeedHash: 'h', clientSeed: 'c', nonce: 0 };
// 2026-12-08 10:00 KST
const T0 = Date.UTC(2026, 11, 8, 1);

describe('watch bonus', () => {
  it('pays 10 USDT at 10, 20 and 30 minutes, then stops', () => {
    const s = newGame(T0, FAIR);
    s.balance = 0;
    let t = T0;
    watchTick(s, t);
    const events: string[] = [];
    for (let i = 0; i < 80; i++) {
      t += WATCH_TICK_MS;
      const r = watchTick(s, t);
      if ('text' in r) events.push(r.text);
    }
    expect(s.balance).toBe(30);
    expect(events).toHaveLength(3);
    expect(s.watch!.paid).toBe(3);
    expect(s.ledger.filter((l) => l.kind === 'watch')).toHaveLength(3);
  });
  it('ignores long gaps and caps each tick', () => {
    const s = newGame(T0, FAIR);
    watchTick(s, T0);
    watchTick(s, T0 + 10 * 60_000); // 10분 끊김 → 0
    expect(s.watch!.sec).toBe(0);
    watchTick(s, T0 + 10 * 60_000 + 40_000); // 40초 → 35초까지만
    expect(s.watch!.sec).toBe(35);
  });
  it('resets on a new KST day', () => {
    const s = newGame(T0, FAIR);
    s.watch = { day: '2026-12-07', sec: 1800, paid: 3, at: T0 - 1000 };
    watchTick(s, T0);
    expect(s.watch).toMatchObject({ sec: 0, paid: 0 });
  });
});
