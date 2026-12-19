/**
 * 맞춤 피드 알고리즘 (순수 함수 — algo.test.ts)
 *
 * 1. 소스마다 글을 받아 후보(Cand)로 만든다. 소스가 준 순서 = rank (Discover 등은 Bluesky 자체 순위)
 * 2. 소스 안에서 점수: Bluesky 순위(keepOrder %)와 우리 점수(인기 ÷ 시간^중력)를 섞고
 *    팔로우 · 성인 라벨 · 좋아한 작성자/태그 가산을 곱한다. 성인 '빼기'면 0 → 제외
 * 3. 소스 비중대로 번갈아 뽑는다 (stride scheduling) — 같은 글 중복, 같은 작성자 연속을 피한다
 */
import type { AppBskyFeedDefs } from '@atproto/api';
import { ADULT_MULT, type AlgoSettings } from './settings';

export type FeedItem = AppBskyFeedDefs.FeedViewPost;
export type PostView = AppBskyFeedDefs.PostView;

export interface Cand {
  /** 중복 판정 (같은 글의 리포스트도 하나로) */
  key: string;
  src: string;
  rank: number;
  item: FeedItem;
  author: string;
  adult: boolean;
  followed: boolean;
  at: number;
  eng: number;
  tags: string[];
  score: number;
}

const ADULT = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);

export function isAdult(post: PostView): boolean {
  if (post.labels?.some((l) => ADULT.has(l.val) && !l.neg)) return true;
  const self = (post.record as { labels?: { values?: { val: string }[] } }).labels?.values;
  return !!self?.some((v) => ADULT.has(v.val));
}

export function tagsOf(post: PostView): string[] {
  const rec = post.record as { tags?: string[]; facets?: { features: { $type: string; tag?: string }[] }[] };
  const out = new Set<string>();
  for (const t of rec.tags ?? []) out.add(t.toLowerCase());
  for (const f of rec.facets ?? []) for (const x of f.features) if (x.tag) out.add(x.tag.toLowerCase());
  return [...out];
}

export function engagement(post: PostView) {
  return (post.likeCount ?? 0) + 2 * (post.repostCount ?? 0) + 1.5 * (post.replyCount ?? 0) + (post.quoteCount ?? 0);
}

export function toCand(item: FeedItem, src: string, rank: number): Cand {
  const p = item.post;
  const created = Date.parse((p.record as { createdAt?: string }).createdAt ?? p.indexedAt);
  const at = Math.min(Number.isFinite(created) ? created : Date.parse(p.indexedAt), Date.parse(p.indexedAt) || Infinity);
  return {
    key: p.uri,
    src,
    rank,
    item,
    author: p.author.did,
    adult: isAdult(p),
    followed: !!p.author.viewer?.following,
    at: Number.isFinite(at) ? at : Date.now(),
    eng: engagement(p),
    tags: tagsOf(p),
    score: 0,
  };
}

/** 시간 중력: 최신 위주일수록 오래된 글이 빨리 가라앉는다 (0.5–2.0) */
export const gravityOf = (freshness: number) => 0.5 + 1.5 * (Math.min(100, Math.max(0, freshness)) / 100);

/** 우리 점수 (정규화 전) */
export function rawScore(c: Pick<Cand, 'eng' | 'at'>, freshness: number, now: number) {
  const ageH = Math.max(0, (now - c.at) / 3_600_000);
  return (Math.log1p(c.eng) + 1) / Math.pow(ageH + 2, gravityOf(freshness));
}

export type Affinity = (author: string, tags: string[]) => number;

/** 한 소스 안의 후보에 점수를 매기고 높은 순으로 (성인 '빼기'면 제외) */
export function rankBucket(cands: Cand[], s: AlgoSettings, aff: Affinity, now: number): Cand[] {
  const raws = cands.map((c) => rawScore(c, s.freshness, now));
  const max = Math.max(1e-9, ...raws);
  const k = Math.min(100, Math.max(0, s.keepOrder)) / 100;
  const out: Cand[] = [];
  cands.forEach((c, i) => {
    const adultMult = c.adult ? ADULT_MULT[s.adult] : 1;
    if (adultMult === 0) return;
    const orig = 1 / (1 + c.rank / 15);
    const blended = k * orig + (1 - k) * (raws[i] / max);
    const follow = c.followed ? 1 + s.followBoost / 100 : 1;
    const learned = s.learn ? 1 + Math.min(1, Math.max(0, aff(c.author, c.tags))) : 1;
    out.push({ ...c, score: blended * follow * adultMult * learned });
  });
  return out.sort((a, b) => b.score - a.score);
}

export interface MixState {
  pass: Record<string, number>;
  used: Set<string>;
  recent: string[];
}
export const newMix = (): MixState => ({ pass: {}, used: new Set(), recent: [] });

/**
 * 비중대로 번갈아 n개 뽑기. buckets 는 높은 점수 순이고, 뽑힌 것은 앞에서 빠진다(제자리 수정).
 * 같은 작성자는 최근 authorGap 개 안에 다시 나오지 않게 (앞쪽 6개 안에서 대신할 글을 찾는다).
 */
export function mixTake(st: MixState, buckets: Record<string, Cand[]>, weights: Record<string, number>, n: number, authorGap = 3): Cand[] {
  const out: Cand[] = [];
  const live = () => Object.keys(buckets).filter((id) => (weights[id] ?? 0) > 0 && buckets[id].some((c) => !st.used.has(c.key)));
  // 새로 들어온 소스는 지금 가장 앞선 소스와 같은 출발선에서
  const passes = Object.values(st.pass);
  const floor = passes.length ? Math.min(...passes) : 0;
  for (const id of Object.keys(buckets)) if (st.pass[id] === undefined) st.pass[id] = floor;
  while (out.length < n) {
    const ids = live();
    if (!ids.length) break;
    ids.sort((a, b) => st.pass[a] - st.pass[b] || weights[b] - weights[a] || (a < b ? -1 : 1));
    const id = ids[0];
    const b = buckets[id];
    while (b.length && st.used.has(b[0].key)) b.shift();
    const recent = st.recent.slice(-authorGap);
    let pick = b.slice(0, 6).findIndex((c) => !st.used.has(c.key) && !recent.includes(c.author));
    if (pick < 0) pick = b.findIndex((c) => !st.used.has(c.key));
    const [c] = b.splice(pick, 1);
    st.used.add(c.key);
    st.recent.push(c.author);
    if (st.recent.length > 20) st.recent.shift();
    st.pass[id] += 1 / weights[id];
    out.push(c);
  }
  return out;
}

/** 답글 표시 규칙: none = 답글 빼기 · follow = 팔로우한 사람(또는 자기 글)에게 단 답글만 · all = 모두 */
export function replyAllowed(item: FeedItem, mode: 'none' | 'follow' | 'all'): boolean {
  const isReply = !!(item.post.record as { reply?: unknown }).reply;
  if (!isReply || mode === 'all') return true;
  if (mode === 'none') return false;
  const parent = item.reply?.parent as { author?: { did: string; viewer?: { following?: string } } } | undefined;
  if (!parent?.author) return false;
  return parent.author.did === item.post.author.did || !!parent.author.viewer?.following;
}
