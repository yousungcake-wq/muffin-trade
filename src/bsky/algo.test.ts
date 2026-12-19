import { describe, expect, it } from 'vitest';
import { adultCap, excluded, isAdult, isSpam, langOf, mixTake, newMix, rankBucket, rawScore, replyAllowed, tasteMult, toCand, wordsOf, type Cand, type FeedItem } from './algo';
import { withOpenLabels } from './prefs';
import { DEFAULT_SETTINGS, sharesOf } from './settings';

const NOW = Date.parse('2026-12-19T12:00:00Z');
let n = 0;
function item(o: { author?: string; likes?: number; hoursAgo?: number; labels?: string[]; following?: boolean; reply?: { parent: string; following?: boolean }; text?: string; langs?: string[]; facets?: unknown[]; external?: boolean } = {}): FeedItem {
  const at = new Date(NOW - (o.hoursAgo ?? 1) * 3_600_000).toISOString();
  const author = o.author ?? 'did:a' + n;
  return {
    post: {
      uri: 'at://p/' + n++,
      cid: 'c',
      author: { did: author, handle: 'h', viewer: o.following ? { following: 'f' } : {} },
      record: { text: o.text ?? '', createdAt: at, ...(o.langs ? { langs: o.langs } : {}), ...(o.facets ? { facets: o.facets } : {}), ...(o.reply ? { reply: {} } : {}) },
      ...(o.external ? { embed: { $type: 'app.bsky.embed.external#view', external: { uri: 'https://x.y', title: '' } } } : {}),
      indexedAt: at,
      likeCount: o.likes ?? 0,
      labels: (o.labels ?? []).map((val) => ({ val, src: 'did:x', uri: '', cts: at })),
    },
    ...(o.reply ? { reply: { root: {}, parent: { author: { did: o.reply.parent, viewer: o.reply.following ? { following: 'f' } : {} } } } } : {}),
  } as unknown as FeedItem;
}
const none = () => 0;

describe('bsky algo', () => {
  it('detects adult labels (server and self labels)', () => {
    expect(isAdult(item({ labels: ['porn'] }).post)).toBe(true);
    expect(isAdult(item({ labels: ['spam'] }).post)).toBe(false);
    const self = item();
    (self.post.record as Record<string, unknown>).labels = { values: [{ val: 'nudity' }] };
    expect(isAdult(self.post)).toBe(true);
  });

  it('newer and more popular posts score higher; freshness raises time decay', () => {
    const fresh = { eng: 10, at: NOW - 3_600_000 };
    const old = { eng: 10, at: NOW - 48 * 3_600_000 };
    expect(rawScore(fresh, 50, NOW)).toBeGreaterThan(rawScore(old, 50, NOW));
    expect(rawScore({ eng: 100, at: fresh.at }, 50, NOW)).toBeGreaterThan(rawScore(fresh, 50, NOW));
    const ratio = (f: number) => rawScore(fresh, f, NOW) / rawScore(old, f, NOW);
    expect(ratio(100)).toBeGreaterThan(ratio(0));
  });

  it('adult level: exclude at 0, boost at 3', () => {
    const cands = [toCand(item({ labels: ['porn'] }), 's', 0), toCand(item(), 's', 1)];
    expect(rankBucket(cands, { ...DEFAULT_SETTINGS, adult: 0 }, none, NOW).every((c) => !c.adult)).toBe(true);
    const boosted = rankBucket([toCand(item(), 's', 0), toCand(item({ labels: ['sexual'] }), 's', 1)], { ...DEFAULT_SETTINGS, adult: 3, keepOrder: 100 }, none, NOW);
    expect(boosted[0].adult).toBe(true);
  });

  it('keepOrder 100 keeps the source order; follow boost lifts followed authors', () => {
    const cands = [0, 1, 2].map((i) => toCand(item({ likes: i * 100 }), 's', i));
    expect(rankBucket(cands, { ...DEFAULT_SETTINGS, keepOrder: 100 }, none, NOW).map((c) => c.rank)).toEqual([0, 1, 2]);
    expect(rankBucket(cands, { ...DEFAULT_SETTINGS, keepOrder: 0 }, none, NOW)[0].rank).toBe(2);
    const f = [toCand(item(), 's', 0), toCand(item({ following: true }), 's', 1)];
    expect(rankBucket(f, { ...DEFAULT_SETTINGS, keepOrder: 100, followBoost: 100 }, none, NOW)[0].followed).toBe(true);
  });

  it('mixes sources by weight without duplicates or same author back to back', () => {
    const mk = (src: string, k: number, author?: (i: number) => string) => Array.from({ length: k }, (_, i) => toCand(item({ author: author?.(i) }), src, i));
    const a = mk('a', 40);
    const b = mk('b', 40);
    b[0] = { ...a[0], src: 'b' } as Cand; // 같은 글이 두 소스에
    const out = mixTake(newMix(), { a, b }, { a: 3, b: 1 }, 20);
    expect(out).toHaveLength(20);
    expect(new Set(out.map((c) => c.key)).size).toBe(20);
    const na = out.filter((c) => c.src === 'a').length;
    expect(na).toBe(15);
    const same = mk('s', 10, (i) => (i < 5 ? 'did:same' : 'did:o' + i));
    const out2 = mixTake(newMix(), { s: same }, { s: 1 }, 6);
    for (let i = 1; i < out2.length; i++) if (out2[i].author === 'did:same') expect(out2[i - 1].author).not.toBe('did:same');
  });

  it('continues the mix across pages', () => {
    const st = newMix();
    const buckets = { a: Array.from({ length: 10 }, (_, i) => toCand(item(), 'a', i)), b: Array.from({ length: 10 }, (_, i) => toCand(item(), 'b', i)) };
    const p1 = mixTake(st, buckets, { a: 1, b: 1 }, 5);
    const p2 = mixTake(st, buckets, { a: 1, b: 1 }, 5);
    expect([...p1, ...p2].filter((c) => c.src === 'a')).toHaveLength(5);
  });

  it('reply rules', () => {
    expect(replyAllowed(item({ reply: { parent: 'did:x' } }), 'follow')).toBe(false);
    expect(replyAllowed(item({ reply: { parent: 'did:x', following: true } }), 'follow')).toBe(true);
    expect(replyAllowed(item({ author: 'did:me', reply: { parent: 'did:me' } }), 'follow')).toBe(true);
    expect(replyAllowed(item({ reply: { parent: 'did:x' } }), 'none')).toBe(false);
    expect(replyAllowed(item(), 'none')).toBe(true);
  });

  it('shares in percent', () => {
    const sh = sharesOf(DEFAULT_SETTINGS.sources);
    expect(sh.follow).toBe(33);
    expect(sh.discover).toBe(8);
    expect(Object.values(sh).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(99);
  });
});

describe('adult share (auto)', () => {
  it('starts rare, grows with interest, shrinks without', () => {
    expect(adultCap(1, 0)).toBeCloseTo(0.08);
    expect(adultCap(1, 0, 1)).toBeCloseTo(0.03);
    expect(adultCap(1, 0.05)).toBeCloseTo(0.116, 2);
    expect(adultCap(1, 0.5)).toBeCloseTo(0.44);
    expect(adultCap(1, 1)).toBeCloseTo(0.8);
    expect(adultCap(0, 1)).toBe(0);
    expect(adultCap(3, 0)).toBe(0.9);
  });

  it('keeps adult posts under the cap even when a source is all adult', () => {
    const adult = Array.from({ length: 40 }, (_, i) => toCand(item({ labels: ['porn'], author: 'did:x' + i }), 'a', i));
    const normal = Array.from({ length: 60 }, (_, i) => toCand(item({ author: 'did:n' + i }), 'n', i));
    const st = newMix();
    const out = [...mixTake(st, { a: adult, n: normal }, { a: 5, n: 1 }, 25, 3, 0.1), ...mixTake(st, { a: adult, n: normal }, { a: 5, n: 1 }, 25, 3, 0.1)];
    expect(out).toHaveLength(50);
    expect(out.filter((c) => c.adult).length).toBeLessThanOrEqual(5);
    expect(out.filter((c) => c.adult).length).toBeGreaterThanOrEqual(3);
    // 첫 글은 성인 글이 아니다
    expect(out[0].adult).toBe(false);
    // 상한이 없으면 비중대로
    const free = mixTake(newMix(), { a: adult.slice(), n: normal.slice() }, { a: 5, n: 1 }, 24, 3, 1);
    expect(free.filter((c) => c.adult).length).toBe(20);
  });
});

describe('language · words · spam · keywords', () => {
  it('detects Korean by langs or Hangul', () => {
    expect(langOf(item({ text: 'hello', langs: ['ko'] }).post)).toBe('ko');
    expect(langOf(item({ text: '안녕하세요', langs: ['en'] }).post)).toBe('ko');
    expect(langOf(item({ text: 'hello world', langs: ['en'] }).post)).toBe('other');
    expect(langOf(item({ text: '오늘 날씨' }).post)).toBe('ko');
    expect(langOf(item({ text: '' }).post)).toBe('none');
  });

  it('splits words and strips Korean particles', () => {
    expect(wordsOf('고양이가 집에서 사진을 찍었다 https://a.b/c 2024')).toEqual(['고양이', '집에서', '사진', '찍었다']);
    expect(wordsOf('The cats and dogs')).toEqual(['cats', 'dogs']);
  });

  it('flags link + keyword stuffing as spam, not normal link posts', () => {
    const tags = '#a #b #c #d #e #f';
    expect(isSpam(item({ text: '여기 보세요 ' + tags, external: true }).post)).toBe(true);
    expect(isSpam(item({ text: '무료 무료 무료 무료 이벤트 참여 링크 클릭 지금 바로', external: true }).post)).toBe(true);
    expect(isSpam(item({ text: '오늘 다녀온 카페 후기 남겨요. 분위기가 좋았어요', external: true }).post)).toBe(false);
    expect(isSpam(item({ text: tags }).post)).toBe(false); // 링크 없음
  });

  it('applies language mode and keywords', () => {
    const ko = toCand(item({ text: '고양이 사진' }), 's', 0);
    const en = toCand(item({ text: 'cat photo', langs: ['en'] }), 's', 1);
    expect(excluded(en, { ...DEFAULT_SETTINGS, lang: 'ko' })).toBe(true);
    expect(excluded(ko, { ...DEFAULT_SETTINGS, lang: 'ko' })).toBe(false);
    const s = { ...DEFAULT_SETTINGS, lang: 'koFirst' as const };
    expect(tasteMult(ko, s)).toBeGreaterThan(tasteMult(en, s));
    const liked = { ...DEFAULT_SETTINGS, lang: 'any' as const, likeWords: [{ w: '고양이', n: 2 }] };
    expect(tasteMult(ko, liked)).toBe(2);
    const less = { ...DEFAULT_SETTINGS, lang: 'any' as const, lessWords: [{ w: '고양이', n: 5 }] };
    expect(excluded(ko, less)).toBe(true);
    const ranked = rankBucket([en, ko], { ...s, keepOrder: 100 }, none, NOW);
    expect(ranked[0].lang).toBe('ko');
  });

  it('negative learning pushes a post down', () => {
    const a = toCand(item({ author: 'did:bad' }), 's', 0);
    const b = toCand(item({ author: 'did:ok' }), 's', 1);
    const aff = (author: string) => (author === 'did:bad' ? -0.8 : 0);
    expect(rankBucket([a, b], { ...DEFAULT_SETTINGS, keepOrder: 100, lang: 'any' }, aff, NOW)[0].author).toBe('did:ok');
  });
});

describe('open labels', () => {
  const T = 'app.bsky.actor.defs#';
  it('enables adult content and sets every label to ignore, once', () => {
    const prefs = [
      { $type: T + 'adultContentPref', enabled: false },
      { $type: T + 'contentLabelPref', label: 'porn', visibility: 'hide' },
      { $type: T + 'savedFeedsPrefV2', items: [] },
    ];
    const next = withOpenLabels(prefs, [{ val: 'porn' }, { val: 'nudity' }, { val: 'rude', did: 'did:l' }, { val: '!hide', did: 'did:l' }])!;
    expect(next.find((p) => p.$type === T + 'adultContentPref')!.enabled).toBe(true);
    const labels = next.filter((p) => p.$type === T + 'contentLabelPref');
    expect(labels).toHaveLength(3);
    expect(labels.every((p) => p.visibility === 'ignore')).toBe(true);
    expect(labels.find((p) => p.label === 'rude')!.labelerDid).toBe('did:l');
    expect(next.some((p) => p.$type === T + 'savedFeedsPrefV2')).toBe(true);
    expect(prefs[0].enabled).toBe(false); // 원본은 그대로
    expect(withOpenLabels(next, [{ val: 'porn' }, { val: 'rude', did: 'did:l' }])).toBeNull();
  });
});
