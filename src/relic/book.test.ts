import { describe, expect, it } from 'vitest';
import { RelicBook, relicDay } from './book';
import { BACKDROPS, MATERIALS, SYMBOLS, TYPES, bgTier, modelTier, moodOf, moodPcts, relicOdds, relicTop, symTier, tierOfCum, RELIC_DAILY, RELIC_PER_USER, RELIC_RESALE_LOCK, RELIC_SYS_MAX, RELIC_SYS_MIN, SYSTEM_SELLER, collection, showcaseSet, sellerGets } from './catalog';

// KST 2026-12-09 12:00
const T = Date.UTC(2026, 11, 9, 3, 0);
const DAY = 86_400_000;
let seed = 1;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe('Relic book', () => {
  it('daily limit: 20 overall, 4 per user', () => {
    const b = new RelicBook();
    for (let i = 0; i < RELIC_PER_USER; i++) b.draw('a', T, rnd);
    expect(() => b.draw('a', T, rnd)).toThrow(/4번/);
    for (let u = 0; u < 4; u++) for (let i = 0; i < 4; i++) b.draw('u' + u, T, rnd);
    expect(b.status('zz', T).left).toBe(0);
    expect(() => b.draw('zz', T, rnd)).toThrow(/모두/);
    expect(b.relics.size).toBe(RELIC_DAILY);
    // 종류별 번호는 1부터 이어진다
    const byType = new Map<number, number[]>();
    for (const r of b.relics.values()) byType.set(r.type, [...(byType.get(r.type) ?? []), r.no]);
    for (const nos of byType.values()) expect(nos.sort((x, y) => x - y)).toEqual(nos.map((_, i) => i + 1));
  });

  it('leftovers are drawn by the system at midnight KST and listed at 400–1000', () => {
    const b = new RelicBook();
    b.draw('a', T, rnd);
    b.draw('a', T, rnd);
    const tomorrow = Date.UTC(2026, 11, 9, 15, 0); // KST 12-10 00:00
    expect(relicDay(tomorrow)).toBe('2026-12-10');
    b.rollover(tomorrow, rnd);
    const sys = [...b.relics.values()].filter((r) => r.owner === SYSTEM_SELLER);
    expect(sys.length).toBe(RELIC_DAILY - 2);
    for (const r of sys) {
      expect(r.price).toBeGreaterThanOrEqual(RELIC_SYS_MIN);
      expect(r.price).toBeLessThanOrEqual(RELIC_SYS_MAX);
      expect(Number.isInteger(r.price)).toBe(true);
    }
    expect(b.status('a', tomorrow).mine).toBe(0);
    expect(b.status('a', tomorrow).left).toBe(RELIC_DAILY);
    // 며칠 비어 있어도 최근 3일치까지만
    b.rollover(tomorrow + 10 * DAY, rnd);
    expect([...b.relics.values()].filter((r) => r.owner === SYSTEM_SELLER).length).toBe(RELIC_DAILY - 2 + 3 * RELIC_DAILY);
  });

  it('list → buy: ownership moves, seller credit = 75%, resale lock, showcase cleaned', () => {
    const b = new RelicBook();
    const r = b.draw('alice', T, rnd);
    b.setAvatar('alice', r.id);
    b.setShowcase('alice', [r.id]);
    expect(() => b.list('bob', r.id, 500, T)).toThrow(/내 유물/);
    expect(() => b.list('alice', r.id, 0.5, T)).toThrow();
    expect(() => b.list('alice', r.id, 10.001, T)).toThrow();
    b.list('alice', r.id, 500, T);
    expect(() => b.buy('alice', r.id, 500, T)).toThrow(/내가/);
    expect(() => b.buy('bob', r.id, 400, T)).toThrow(/바뀌었/);
    const res = b.buy('bob', r.id, 500, T);
    expect(res.relic.owner).toBe('bob');
    expect(res.credit!.amount).toBe(375);
    expect(sellerGets(999.99)).toBe(749.99);
    expect(b.profiles.get('alice')!.avatar).toBeUndefined();
    expect(b.profiles.get('alice')!.show[0]).toBeNull();
    expect(() => b.buy('carol', r.id, 500, T)).toThrow(/팔렸/);
    expect(() => b.list('bob', r.id, 900, T + 1000)).toThrow(/24시간/);
    expect(() => b.list('bob', r.id, 900, T + RELIC_RESALE_LOCK)).not.toThrow();
    // 대금: 판매자만 가져가고 ack 하면 사라진다
    expect(b.pending('alice').map((c) => c.amount)).toEqual([375]);
    b.ack('bob', [res.credit!.id]);
    expect(b.pending('alice').length).toBe(1);
    b.ack('alice', [res.credit!.id]);
    expect(b.pending('alice').length).toBe(0);
  });

  it('system listings pay nobody', () => {
    const b = new RelicBook();
    b.rollover(T, rnd);
    b.rollover(T + DAY, rnd);
    const r = [...b.relics.values()].find((x) => x.owner === SYSTEM_SELLER)!;
    const res = b.buy('bob', r.id, r.price!, T + DAY);
    expect(res.credit).toBeUndefined();
    expect(b.credits.size).toBe(0);
  });

  it('hidden relics are private and cannot be showcased', () => {
    const b = new RelicBook();
    const r = b.draw('a', T, rnd);
    b.setHidden('a', r.id, true);
    expect(b.profile('b', 'a').relics.length).toBe(0);
    expect(b.profile('a', 'a').relics.length).toBe(1);
    expect(() => b.setShowcase('a', [r.id])).toThrow(/숨긴/);
  });

  it('grind: 5 of mine → 1 free relic, outside the daily limits, keeps resale lock', () => {
    const b = new RelicBook();
    // 4명이 4개씩 + a 가 4개 → 오늘 수량 끝
    for (let u = 0; u < 4; u++) for (let i = 0; i < 4; i++) b.draw('u' + u, T, rnd);
    const mine = Array.from({ length: 4 }, () => b.draw('a', T, rnd));
    expect(b.status('a', T).left).toBe(0);
    // 다섯 번째는 사서 채운다 (잠금 걸림)
    const other = [...b.relics.values()].find((r) => r.owner === 'u0')!;
    b.list('u0', other.id, 5, T);
    b.buy('a', other.id, 5, T);
    b.setAvatar('a', mine[0].id);
    b.setShowcase('a', [mine[1].id, null, null, null, null, null]);
    const ids = [...mine.map((r) => r.id), other.id];
    expect(() => b.grind('a', ids.slice(0, 4), T, rnd)).toThrow(/5개/);
    expect(() => b.grind('a', [...ids.slice(0, 4), ids[0]], T, rnd)).toThrow(/5개/);
    expect(() => b.grind('u1', ids, T, rnd)).toThrow(/내 유물/);
    b.list('a', mine[2].id, 100, T);
    expect(() => b.grind('a', ids, T, rnd)).toThrow(/판매 중/);
    b.unlist('a', mine[2].id);
    const before = b.relics.size;
    const r = b.grind('a', ids, T + 1000, rnd);
    expect(r.owner).toBe('a');
    expect(r.via).toBe('grind');
    expect(b.relics.size).toBe(before - 4);
    for (const id of ids) expect(b.relics.has(id)).toBe(false);
    expect(r.lockUntil).toBe(T + RELIC_RESALE_LOCK);
    const p = b.profile('a', 'a');
    expect(p.avatar).toBeUndefined();
    expect(p.show.every((x) => x === null)).toBe(true);
    expect(b.status('a', T).mine).toBe(4);
    expect(b.dirty.has('r:' + ids[0])).toBe(true);
  });

  it('survives a snapshot round trip', () => {
    const b = new RelicBook();
    const r = b.draw('a', T, rnd);
    b.list('a', r.id, 777, T);
    const b2 = new RelicBook({ relics: [...b.relics.values()], ...b.meta(), profiles: Object.fromEntries(b.profiles), credits: [...b.credits.values()] });
    expect(b2.market({}).items[0].price).toBe(777);
    expect(b2.search('a')).toEqual(['a']);
    expect(b2.status('a', T).mine).toBe(1);
  });

  it('collection and showcase sets', () => {
    const rs = Array.from({ length: 8 }, (_, m) => ({ type: 2, model: m, bg: 0, sym: 0 }));
    const c = collection(rs);
    expect(c.done).toBe(1);
    expect(c.sets[2].size).toBe(8);
    expect(showcaseSet(rs.slice(0, 6))?.key).toBe('lineage');
    expect(showcaseSet(Array.from({ length: 6 }, (_, t) => ({ type: t, model: 0, bg: t, sym: t })))?.key).toBe('material');
    expect(showcaseSet(Array.from({ length: 6 }, (_, t) => ({ type: t, model: t % 3, bg: t, sym: t })))?.key).toBe('six');
    expect(showcaseSet(rs.slice(0, 5))).toBeNull();
  });

  it('attribute tiers come from each list’s own rarity', () => {
    expect([1, 5, 12, 26, 50, 51].map(tierOfCum)).toEqual([5, 4, 3, 2, 1, 0]);
    // 모델은 예전 등급 구분과 같다: 청동·은 일반 … 공허 신화
    expect(MATERIALS.map((_, i) => modelTier(i))).toEqual([0, 0, 1, 2, 3, 4, 4, 5]);
    expect(bgTier(0)).toBe(0);
    expect(bgTier(BACKDROPS.length - 1)).toBe(5);
    expect(symTier(0)).toBe(0);
    expect(symTier(SYMBOLS.length - 1)).toBe(5);
  });

  it('mood: overall rarity of the whole combination', () => {
    const pcts = moodPcts();
    expect(pcts.reduce((a, x) => a + x, 0)).toBeCloseTo(100, 6);
    // 목표 50 · 24 · 14 · 7 · 4 · 1 % 근처 (조합이 계단식이라 약간 어긋남)
    [50, 24, 14, 7, 4, 1].forEach((t, i) => expect(Math.abs(pcts[i] - t)).toBeLessThan(2));
    const common = { type: 0, model: 0, bg: 0, sym: 0 };
    const rarest = { type: 0, model: MATERIALS.length - 1, bg: BACKDROPS.length - 1, sym: SYMBOLS.length - 1 };
    expect(moodOf(common)).toBe(0);
    expect(moodOf(rarest)).toBe(5);
    expect(relicTop(rarest)).toBeLessThan(0.001);
    expect(relicTop(common)).toBeCloseTo(100, 6);
    // 흔한 모델이라도 배경 · 문양이 아주 드물면 무드가 높다
    expect(moodOf({ type: 0, model: 0, bg: BACKDROPS.length - 1, sym: SYMBOLS.length - 1 })).toBeGreaterThanOrEqual(4);
    // 종류 확률도 곱해진다
    expect(relicOdds(common)).toBeCloseTo((1 / TYPES.length) * 0.25 * 0.11 * (SYMBOLS[0].w / SYMBOLS.reduce((a, x) => a + x.w, 0)), 12);
  });

  it('market rare sort follows the whole-combination odds', () => {
    const b = new RelicBook();
    for (let i = 0; i < 20; i++) b.draw('u' + (i >> 2), T, rnd);
    for (const r of b.relics.values()) b.list(r.owner, r.id, 10, T);
    const items = b.market({ sort: 'rare' }).items;
    for (let i = 1; i < items.length; i++) expect(relicOdds(items[i - 1])).toBeLessThanOrEqual(relicOdds(items[i]));
  });
});
