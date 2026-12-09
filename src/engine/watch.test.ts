import { describe, expect, it } from 'vitest';
import { newGame, openWatchBox, watchTick, WATCH_TICK_MS } from './game';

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
    expect(s.watchBoxes ?? 0).toBe(0);
  });
  it('gives one box at 60 minutes that survives the day and opens once', () => {
    const s = newGame(T0, FAIR);
    s.balance = 0;
    let t = T0;
    watchTick(s, t);
    for (let i = 0; i < 200; i++) watchTick(s, (t += WATCH_TICK_MS));
    expect(s.watch!.sec).toBe(3600);
    expect(s.watchBoxes).toBe(1);
    watchTick(s, t + 86_400_000); // 다음 날에도 상자는 남는다
    expect(s.watchBoxes).toBe(1);
    const r = openWatchBox(s, t, 0.5);
    expect(r.amount).toBe(20);
    expect(s.balance).toBe(50);
    expect(s.watchBoxes).toBe(0);
    expect(() => openWatchBox(s, t, 0.5)).toThrow();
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

import { attendKey, canAttend, claimAttendance, nightBonus, nextAttendAt } from './game';
describe('attendance 22:00 and night bonus', () => {
  const kst = (d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h - 9, m);
  it('attendance resets at 22:00 KST', () => {
    const s = newGame(kst(8, 10), FAIR);
    claimAttendance(s, kst(8, 10));
    expect(canAttend(s, kst(8, 21, 59))).toBe(false);
    expect(canAttend(s, kst(8, 22, 0))).toBe(true);
    expect(nextAttendAt(kst(8, 10))).toBe(kst(8, 22));
    expect(nextAttendAt(kst(8, 23))).toBe(kst(9, 22));
    expect(attendKey(kst(8, 22))).toBe(attendKey(kst(9, 21)));
  });
  it('night bonus once between 01:00 and 05:00 KST', () => {
    const s = newGame(kst(8, 10), FAIR);
    const b0 = s.balance;
    expect(nightBonus(s, kst(9, 0, 59))).toBeNull();
    expect(nightBonus(s, kst(9, 1, 0))).not.toBeNull();
    expect(nightBonus(s, kst(9, 4, 59))).toBeNull();
    expect(nightBonus(s, kst(9, 5, 0))).toBeNull();
    expect(nightBonus(s, kst(10, 3))).not.toBeNull();
    expect(s.balance).toBe(b0 + 20);
  });
});
