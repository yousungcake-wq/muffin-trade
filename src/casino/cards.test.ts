import { describe, expect, it } from 'vitest';
import * as K from './cards';
import * as E from './engine';
import { newGame } from '../engine/game';
import type { Card } from './cards';

const T0 = Date.UTC(2026, 11, 8, 3);
const META = { nonce: 0, clientSeed: 'c', serverSeedHash: 'h' };
const rich = () => {
  const s = newGame(T0, { serverSeed: 's', serverSeedHash: 'h', clientSeed: 'c', nonce: 0 });
  s.balance = 100_000;
  return s;
};
/** rank → 그 카드가 나오는 float */
const f = (rank: number) => (rank - 1 + 0.5) / 52;
const c = (rank: number): Card => ({ rank, suit: 0 });

/** 무한 덱: 점수 1..10 의 확률 (10 은 10 · J · Q · K) */
const P = Array.from({ length: 11 }, (_, v) => (v === 0 ? 0 : v === 10 ? 4 / 13 : 1 / 13));

describe('baccarat', () => {
  // 13^6 가지 순서를 정확히 계산 (카드 점수만 중요)
  const odds = (() => {
    const w = { player: 0, banker: 0, tie: 0 };
    const idx = [0, 0, 0, 0, 0, 0];
    const total = 13 ** 6;
    for (let n = 0; n < total; n++) {
      let x = n;
      for (let i = 0; i < 6; i++) {
        idx[i] = x % 13;
        x = Math.floor(x / 13);
      }
      const r = K.baccaratDeal(idx.map((i) => f(i + 1)));
      w[r.winner]++;
    }
    return { player: w.player / total, banker: w.banker / total, tie: w.tie / total };
  })();

  it('matches known infinite-deck odds', () => {
    expect(odds.player).toBeCloseTo(0.4462, 3);
    expect(odds.banker).toBeCloseTo(0.4586, 3);
    expect(odds.tie).toBeCloseTo(0.0952, 3);
  });

  it('player / banker RTP within 98–99%, tie pays 10x', () => {
    const rtp = (side: K.BacSide) => odds.player * K.baccaratMultiplier(side, 'player') + odds.banker * K.baccaratMultiplier(side, 'banker') + odds.tie * K.baccaratMultiplier(side, 'tie');
    expect(rtp('player')).toBeGreaterThan(0.98);
    expect(rtp('player')).toBeLessThan(0.99);
    expect(rtp('banker')).toBeGreaterThan(0.98);
    expect(rtp('banker')).toBeLessThan(0.99);
    // 타이 10배 (사용자 결정): 약 95.2%
    expect(rtp('tie')).toBeGreaterThan(0.94);
    expect(rtp('tie')).toBeLessThan(0.96);
  });

  it('third-card rules', () => {
    // P: 2+3=5 → 받음(4), B: 1+2=3 → p3=4 이면 받음
    const r = K.baccaratDeal([f(2), f(1), f(3), f(2), f(4), f(5)]);
    expect(r.player).toHaveLength(3);
    expect(r.banker).toHaveLength(3);
    expect(r.pt).toBe(9);
    expect(r.bt).toBe(8);
    // 내추럴: 8 이면 아무도 안 받음
    const n = K.baccaratDeal([f(4), f(1), f(4), f(1), f(9), f(9)]);
    expect(n.player).toHaveLength(2);
    expect(n.banker).toHaveLength(2);
  });

  it('settles a bet, pushes player bet on tie', () => {
    const s = rich();
    // P 3+4=7, B 3+4=7 → 둘 다 멈춤 · 타이
    const r = E.betBaccarat(s, { amount: 10, side: 'player' }, [f(3), f(3), f(4), f(4), f(1), f(1)], META, T0);
    expect(r.winner).toBe('tie');
    expect(r.rec.payout).toBe(10);
    expect(s.balance).toBe(100_000);
    const t = E.betBaccarat(s, { amount: 10, side: 'tie' }, [f(3), f(3), f(4), f(4), f(1), f(1)], META, T0);
    expect(t.rec.payout).toBe(100);
  });
});

describe('blackjack', () => {
  it('totals with soft aces', () => {
    expect(K.bjTotal([c(1), c(6)])).toEqual({ total: 17, soft: true });
    expect(K.bjTotal([c(1), c(6), c(10)])).toEqual({ total: 17, soft: false });
    expect(K.isBlackjack([c(1), c(13)])).toBe(true);
    expect(K.dealerStands([c(1), c(6)])).toBe(true); // S17
  });

  it('pays 3:2 on blackjack immediately', () => {
    const s = rich();
    const deck = [f(1), f(5), f(13), f(9), ...Array(48).fill(f(2))];
    const r = E.startBlackjack(s, 10, deck, META, T0);
    expect(r.rec?.payout).toBe(25);
    expect(s.active.blackjack).toBeUndefined();
  });

  it('dealer peek ends the round', () => {
    const s = rich();
    const r = E.startBlackjack(s, 10, [f(10), f(1), f(9), f(13), ...Array(48).fill(f(2))], META, T0);
    expect(r.rec?.payout).toBe(0);
  });

  it('double and split', () => {
    const s = rich();
    // 나 8,8 · 딜러 6, 10
    E.startBlackjack(s, 10, [f(8), f(6), f(8), f(10), f(3), f(2), f(10), f(9), f(10), ...Array(43).fill(f(10))], META, T0);
    expect(s.active.blackjack).toBeDefined();
    E.actBlackjack(s, 'split', T0);
    const g = s.active.blackjack!;
    expect(g.hands).toHaveLength(2);
    expect(g.hands[0].cards.map((x) => x.rank)).toEqual([8, 3]);
    expect(g.hands[1].cards.map((x) => x.rank)).toEqual([8, 2]);
    expect(s.balance).toBe(100_000 - 20);
    E.actBlackjack(s, 'double', T0); // 11 + 10 = 21
    expect(() => E.actBlackjack(s, 'split', T0)).toThrow();
    const r = E.actBlackjack(s, 'stand', T0); // 10 → 딜러 16 → 9 받아 25 버스트
    expect(r.rec).toBeDefined();
    expect(r.rec!.amount).toBe(30);
    expect(r.rec!.payout).toBe(60);
    expect(s.balance).toBe(100_000 + 30);
    expect(s.active.blackjack).toBeUndefined();
  });

  it('split aces get one card each', () => {
    const s = rich();
    E.startBlackjack(s, 10, [f(1), f(6), f(1), f(10), f(13), f(9), ...Array(46).fill(f(10))], META, T0);
    const r = E.actBlackjack(s, 'split', T0);
    // 둘 다 자동으로 끝 · 딜러 16 → 10 받아 버스트 · 스플릿 21 은 블랙잭이 아니라 2배
    expect(r.rec).toBeDefined();
    expect(r.rec!.payout).toBe(40);
  });

  it('house edge with optimal play is small but positive (exact, infinite deck)', () => {
    // 딜러 최종 분포 (오픈 카드 u, 블랙잭 아님이 확인된 뒤)
    const dealerDist = (u: number) => {
      const out = new Map<number, number>(); // 17..21, 22 = 버스트
      const go = (hard: number, ace: boolean, p: number) => {
        const t = ace && hard + 10 <= 21 ? hard + 10 : hard;
        if (t >= 17) {
          const k = t > 21 ? 22 : t;
          out.set(k, (out.get(k) ?? 0) + p);
          return;
        }
        for (let v = 1; v <= 10; v++) go(hard + v, ace || v === 1, p * P[v]);
      };
      // 히든 카드: 블랙잭이 되는 카드는 빼고 다시 정규화
      let norm = 0;
      for (let v = 1; v <= 10; v++) if (!((u === 1 && v === 10) || (u === 10 && v === 1))) norm += P[v];
      for (let v = 1; v <= 10; v++) {
        if ((u === 1 && v === 10) || (u === 10 && v === 1)) continue;
        go(u + v, u === 1 || v === 1, P[v] / norm);
      }
      return out;
    };
    let edge = 0;
    for (let u = 1; u <= 10; u++) {
      const dd = dealerDist(u);
      const stand = (t: number) => {
        let e = 0;
        for (const [d, p] of dd) e += p * (d === 22 || t > d ? 1 : t === d ? 0 : -1);
        return e;
      };
      const memo = new Map<string, number>();
      const tot = (hard: number, ace: boolean) => (ace && hard + 10 <= 21 ? hard + 10 : hard);
      const best = (hard: number, ace: boolean): number => {
        const key = hard + ':' + ace;
        if (memo.has(key)) return memo.get(key)!;
        let hit = 0;
        for (let v = 1; v <= 10; v++) {
          const h = hard + v;
          hit += P[v] * (h > 21 ? -1 : best(h, ace || v === 1));
        }
        const r = Math.max(stand(tot(hard, ace)), hit);
        memo.set(key, r);
        return r;
      };
      const dbl = (hard: number, ace: boolean) => {
        let e = 0;
        for (let v = 1; v <= 10; v++) {
          const h = hard + v;
          e += P[v] * (h > 21 ? -1 : stand(tot(h, ace || v === 1)));
        }
        return 2 * e;
      };
      // 스플릿 후 손 하나 (재스플릿 없음 · 더블 가능 · 에이스는 한 장)
      const splitHand = (v0: number) => {
        let e = 0;
        for (let v = 1; v <= 10; v++) {
          const hard = v0 + v;
          const ace = v0 === 1 || v === 1;
          e += P[v] * (v0 === 1 ? stand(tot(hard, ace)) : Math.max(best(hard, ace), dbl(hard, ace)));
        }
        return e;
      };
      const pDealerBJ = u === 1 ? P[10] : u === 10 ? P[1] : 0;
      const pPlayerBJ = 2 * P[1] * P[10];
      let ev = 0;
      for (let a = 1; a <= 10; a++)
        for (let b = 1; b <= 10; b++) {
          const p = P[a] * P[b];
          const ace = a === 1 || b === 1;
          if (ace && a + b === 11) continue;
          let e = Math.max(best(a + b, ace), dbl(a + b, ace));
          if (a === b) e = Math.max(e, 2 * splitHand(a));
          ev += p * e;
        }
      const evU = pDealerBJ * (pPlayerBJ * 0 + (1 - pPlayerBJ) * -1) + (1 - pDealerBJ) * (pPlayerBJ * 1.5 + ev);
      edge += P[u] * evU;
    }
    // 최적 전략으로도 플레이어가 지는 게임 (약 -0.5%)
    expect(edge).toBeLessThan(0);
    expect(edge).toBeGreaterThan(-0.01);
  });
});
