import { describe, expect, it } from 'vitest';
import { newGame } from '../engine/game';
import type { GameState } from '../engine/types';
import * as C from './engine';
import * as R from './games';

// KST 02:00 (= UTC 17:00 전날)
const T = Date.UTC(2026, 11, 8, 17, 0);
const meta = { nonce: 0, clientSeed: 'c', serverSeedHash: 'h' };

function fresh(balance = 1000): GameState {
  const s = newGame(T, { serverSeed: 's', serverSeedHash: 'h', clientSeed: 'c', nonce: 0 } as never);
  s.balance = balance;
  return s;
}
/** 판마다 [공포탄 수, 실탄 위치] 를 정해 floats 로 만든다 */
function fsFor(rounds: [number, number][]): number[] {
  const fs: number[] = [];
  for (let r = 0; r < R.DL_ROUNDS; r++) {
    const [b, live] = rounds[r] ?? [6, 6];
    fs.push((b - 4 + 0.5) / 3, (live + 0.5) / (b + 1));
  }
  return fs;
}

describe('DEADLOCK', () => {
  it('every action is a fair bet (EV of next multiplier = 1)', () => {
    for (let b = 1; b <= 6; b++) {
      const n = b + 1;
      expect((b / n) * R.dlSelf(b)).toBeCloseTo(1, 12);
      expect((1 / n) * R.dlKill(b) + (b / n) * ((b - 1) / b) * R.DL_MISS).toBeCloseTo(1, 12);
    }
    expect(R.dlKill(0)).toBe(1);
    expect(R.dlKill(6)).toBeCloseTo(3, 12);
    expect(R.dlKill(4)).toBeCloseTo(2.6, 12);
  });

  it('chamber decoding covers 4/5/6 blanks and every live position', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const c = R.dlChamber([Math.random(), Math.random()], 0);
      expect([4, 5, 6]).toContain(c.blanks);
      expect(c.live).toBeGreaterThanOrEqual(0);
      expect(c.live).toBeLessThanOrEqual(c.blanks);
      seen.add(c.blanks + ':' + c.live);
    }
    expect(seen.size).toBe(5 + 6 + 7);
  });

  it('opens only 01–04 KST, once a day', () => {
    const s = fresh();
    const noon = Date.UTC(2026, 11, 8, 3, 0); // KST 12:00
    expect(() => C.startDeadlock(s, { amount: 1 }, fsFor([]), meta, noon)).toThrow(/새벽/);
    expect(() => C.startDeadlock(s, { amount: 1 }, fsFor([]), meta, Date.UTC(2026, 11, 8, 19, 0))).toThrow(/새벽/); // KST 04:00
    C.startDeadlock(s, { amount: 1 }, fsFor([[4, 0]]), meta, T);
    C.shootDeadlock(s, 'self', T); // 실탄 → 사망
    expect(s.active.deadlock).toBeUndefined();
    expect(() => C.startDeadlock(s, { amount: 1 }, fsFor([]), meta, T + 3600_000)).toThrow(/오늘/);
    // 다음 날 새벽엔 다시
    expect(() => C.startDeadlock(s, { amount: 1 }, fsFor([]), meta, T + 86_400_000)).not.toThrow();
  });

  it('plays a round: self blank, dealer miss → dealer shoots, kill, next round, cashout', () => {
    const s = fresh();
    // 1판: 공포탄 6, 실탄은 4번째 발 (0,1,2,3 공포탄 / 4 실탄)
    C.startDeadlock(s, { amount: 10 }, fsFor([[6, 4], [5, 0]]), meta, T);
    const a = C.shootDeadlock(s, 'self', T); // 0: 공포탄 ×7/6
    expect(a.dead).toBe(false);
    expect(a.mult).toBeCloseTo(7 / 6, 6);
    expect(a.left).toBe(5);
    const b = C.shootDeadlock(s, 'dealer', T); // 1: 공포탄 ×0.8, 딜러가 2번째 발: 공포탄
    expect(b.shots.map((x) => x.by + x.at + (x.live ? '!' : ''))).toEqual(['pd', 'dp']);
    expect(b.mult).toBeCloseTo((7 / 6) * 0.8, 6);
    expect(b.left).toBe(3);
    const c = C.shootDeadlock(s, 'self', T); // 3: 공포탄 ×4/3
    expect(c.mult).toBeCloseTo((7 / 6) * 0.8 * (4 / 3), 6);
    const d = C.shootDeadlock(s, 'dealer', T); // 4: 실탄 → 딜러 사망 ×kill(2)
    expect(d.phase).toBe('won');
    expect(d.mult).toBeCloseTo((7 / 6) * 0.8 * (4 / 3) * R.dlKill(2), 6);
    expect(() => C.shootDeadlock(s, 'self', T)).toThrow();
    const n = C.nextDeadlock(s, T);
    expect(n.blanks).toBe(5);
    const bal = s.balance;
    const rec = C.cashoutDeadlock(s, T);
    expect(rec.multiplier).toBe(R.dlPay(d.mult));
    expect(s.balance).toBeCloseTo(bal + rec.payout, 6);
  });

  it('dealer kills you when only the live round is left for him', () => {
    const s = fresh();
    C.startDeadlock(s, { amount: 1 }, fsFor([[4, 4]]), meta, T);
    for (let i = 0; i < 3; i++) C.shootDeadlock(s, 'self', T);
    expect(s.active.deadlock!.left).toBe(1);
    const r = C.shootDeadlock(s, 'dealer', T); // 공포탄 → 딜러 차례엔 실탄뿐
    expect(r.dead).toBe(true);
    expect(r.rec!.payout).toBe(0);
  });

  it('cannot shoot yourself with only the live round left', () => {
    const s = fresh();
    C.startDeadlock(s, { amount: 1 }, fsFor([[4, 4]]), meta, T);
    for (let i = 0; i < 4; i++) C.shootDeadlock(s, 'self', T);
    expect(() => C.shootDeadlock(s, 'self', T)).toThrow(/실탄/);
    const r = C.shootDeadlock(s, 'dealer', T);
    expect(r.phase).toBe('won');
    expect(r.mult).toBeCloseTo(5, 6); // 5/4·4/3·3/2·2/1·1
  });

  it('dealer vanishes at the 10,000× line (auto cashout at the cap)', () => {
    const s = fresh();
    C.startDeadlock(s, { amount: 1 }, fsFor([[6, 6]]), meta, T);
    s.active.deadlock!.mult = 9_000;
    const r = C.shootDeadlock(s, 'self', T); // ×7/6 → 10,500 × 0.99 > 10,000
    expect(r.vanished).toBe(true);
    expect(r.rec!.multiplier).toBe(R.DL_CAP);
    expect(r.rec!.payout).toBe(10_000);
    expect(s.active.deadlock).toBeUndefined();
  });

  it('random cash-out strategies return ~99%', () => {
    let bet = 0;
    let paid = 0;
    const N = 60_000;
    for (let i = 0; i < N; i++) {
      const s = fresh(10);
      s.deadlockDay = undefined;
      const fs = Array.from({ length: R.DL_ROUNDS * 2 }, () => Math.random());
      C.startDeadlock(s, { amount: 1 }, fs, meta, T);
      bet += 1;
      const pSelf = Math.random();
      const pStop = 0.15 + Math.random() * 0.5;
      for (let step = 0; step < 200; step++) {
        const g = s.active.deadlock;
        if (!g) break;
        if (g.shots > 0 && Math.random() < pStop) {
          paid += C.cashoutDeadlock(s, T).payout;
          break;
        }
        if (g.phase === 'won') {
          C.nextDeadlock(s, T);
          continue;
        }
        const r = C.shootDeadlock(s, g.left > 0 && Math.random() < pSelf ? 'self' : 'dealer', T);
        if (r.rec) paid += r.rec.payout;
      }
    }
    const rtp = paid / bet;
    expect(rtp).toBeGreaterThan(0.95);
    expect(rtp).toBeLessThan(1.02);
  });
});
