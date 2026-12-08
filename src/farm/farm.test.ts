import { describe, expect, it } from 'vitest';
import * as G from '../engine/game';
import { HOUR } from '../engine/config';
import * as F from './farm';

const FAIR = { serverSeed: 'a'.repeat(64), serverSeedHash: 'h', clientSeed: 'c', nonce: 0 };
const T0 = Date.UTC(2026, 11, 5, 3, 0, 0); // 12:00 KST

function game() {
  const s = G.newGame(T0, FAIR);
  s.balance = 0;
  s.farm = F.newFarm(T0);
  return s;
}
const slotOf = (s: ReturnType<typeof game>, g: number, item: F.ItemId) => s.farm!.gardens[g].inv.findIndex((x) => x?.item === item);
const SOIL = 5; // 첫 정원의 처음 일궈진 칸 (0행 5열)

describe('farm', () => {
  it('starts with soil, tools and seeds', () => {
    const s = game();
    const f = s.farm!;
    expect(f.gold).toBe(F.START_GOLD);
    expect(f.gardens[0].tiles[SOIL].k).toBe('soil');
    expect(f.gardens[0].tiles[0].k).toBe('wild');
    expect(slotOf(s, 0, 'radish')).toBeGreaterThanOrEqual(0);
  });

  it('grows one stage per watering and dries after each stage', () => {
    const s = game();
    F.useItem(s, 0, slotOf(s, 0, 'radish'), SOIL, T0);
    const t = () => F.viewTile(s.farm!.gardens[0].tiles[SOIL], T0 + 10 * HOUR);
    expect(t().stage).toBe(0); // 물을 안 줘서 그대로
    F.useItem(s, 0, slotOf(s, 0, 'can'), SOIL, T0 + HOUR);
    const v = F.viewTile(s.farm!.gardens[0].tiles[SOIL], T0 + 2 * HOUR);
    expect(v.stage).toBe(1);
    expect(v.wetAt).toBeNull();
    expect(F.needsWater(v)).toBe(true);
    F.useItem(s, 0, slotOf(s, 0, 'can'), SOIL, T0 + 3 * HOUR);
    expect(F.isRipe(F.viewTile(s.farm!.gardens[0].tiles[SOIL], T0 + 4 * HOUR))).toBe(true);
  });

  it('harvest pays gold and USDT with no daily cap', () => {
    const s = game();
    const f = s.farm!;
    f.gardens[0].tiles[SOIL] = { k: 'soil', crop: 'pumpkin', stage: 3, wetAt: null };
    const r = F.harvest(s, 0, [SOIL], T0);
    expect(r.gold).toBe(28);
    expect(r.usdt).toBe(0.08);
    expect(s.balance).toBe(0.08);
    expect(s.ledger[0].kind).toBe('farm');
    f.todayUsdt = 5000;
    f.gardens[0].tiles[SOIL] = { k: 'soil', crop: 'pumpkin', stage: 3, wetAt: null };
    expect(F.harvest(s, 0, [SOIL], T0 + HOUR).usdt).toBe(0.08);
  });

  it('theoretical max is about 70 USDT a day', () => {
    const max = [0, 1, 2].reduce((a, g) => a + Math.max(...F.CROPS.filter((c) => c.garden === g).map((c) => c.usdt / (c.stages * c.hours))) * 24 * F.TILES * F.fertMult(4), 0);
    expect(max).toBeGreaterThan(65);
    expect(max).toBeLessThan(72);
  });

  it('hoe clears wild, weeds and stones (stones take two)', () => {
    const s = game();
    const f = s.farm!;
    f.gold = 100;
    F.buy(s, 0, 'hoe', 3, T0);
    const stone = f.gardens[0].tiles.findIndex((t) => t.k === 'stone');
    F.useItem(s, 0, slotOf(s, 0, 'hoe'), stone, T0);
    expect(f.gardens[0].tiles[stone].k).toBe('stone');
    F.useItem(s, 0, slotOf(s, 0, 'hoe'), stone, T0);
    expect(f.gardens[0].tiles[stone].k).toBe('soil');
    F.useItem(s, 0, slotOf(s, 0, 'hoe'), 0, T0);
    expect(f.gardens[0].tiles[0].k).toBe('soil');
    expect(slotOf(s, 0, 'hoe')).toBe(-1);
  });

  it('hoes get pricier, bag has limited slots', () => {
    const s = game();
    const f = s.farm!;
    f.gold = 10_000;
    expect(F.costOf(f, 0, 'hoe', 4)).toBe(3 + 3 + 4 + 4);
    for (const id of ['hoe', 'bucket', 'carrot', 'pumpkin', 'radish'] as F.ItemId[]) F.buy(s, 0, id, 1, T0);
    F.buy(s, 0, 'radish', 5, T0); // 같은 칸에 쌓임
    expect(() => F.buy(s, 1, 'frostbean', 1, T0)).toThrow(/열지 않은/);
    // 남은 칸: 9 - (물뿌리개, 무, 괭이, 물통, 당근, 호박) = 3 → 채우고 넘치면 실패
    expect(() => F.buy(s, 0, 'carrot', 99, T0)).toThrow(/자리/);
  });

  it('bucket waters a 3×2 area; tool prices double per garden', () => {
    const s = game();
    const f = s.farm!;
    for (let i = 0; i < F.TILES; i++) f.gardens[0].tiles[i] = { k: 'soil', idleAt: T0 };
    f.gold = 50;
    F.buy(s, 0, 'bucket', 1, T0);
    const r = F.useItem(s, 0, slotOf(s, 0, 'bucket'), 6, T0);
    expect(r.count).toBe(6);
    expect(f.gardens[0].tiles[F.COLS + 7].wetAt).toBe(T0);
    expect(f.gardens[0].tiles[8].wetAt).toBeUndefined();
    expect([0, 1, 2].map((g) => F.priceOf(f, g, 'can'))).toEqual([1, 2, 4]);
    expect([0, 1, 2].map((g) => F.priceOf(f, g, 'bucket'))).toEqual([4, 8, 16]);
  });

  it('idle soil grows weeds, gardens unlock, fertility boosts USDT', () => {
    const s = game();
    const f = s.farm!;
    expect(F.viewTile(f.gardens[0].tiles[SOIL], T0 + F.WEED_AFTER).k).toBe('weed');
    f.gold = 600 + 800;
    F.unlockGarden(s, T0);
    expect(f.gardens).toHaveLength(2);
    expect(() => F.buy(s, 0, 'frostbean', 1, T0)).toThrow(/팔지 않/);
    F.upgradeFert(s, 1, T0);
    f.gardens[1].tiles[5] = { k: 'soil', crop: 'frostbean', stage: 3, wetAt: null };
    expect(F.harvest(s, 1, [5], T0).usdt).toBeCloseTo(Math.round(0.19 * 1.25 * 100) / 100);
  });

  it('attendance gives a watering can and gold', () => {
    const s = game();
    s.lastAttendDay = null;
    const before = s.farm!.gardens[0].inv[slotOf(s, 0, 'can')]!.n;
    G.claimAttendance(s, T0);
    expect(s.farm!.gardens[0].inv[slotOf(s, 0, 'can')]!.n).toBe(before + 1);
    expect(s.farm!.gold).toBe(F.START_GOLD + 2);
  });
});
