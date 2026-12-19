/**
 * 피드 실행부
 *  - 맞춤(mix): 설정의 소스들을 받아 algo.ts 로 점수 → 비중대로 섞기. 아래로 내리면 모자란 소스만 더 받는다
 *  - 원본 탭(팔로잉 · Discover · 고정 피드): Bluesky 가 준 순서 그대로
 *  - 좋아요 · 리포스트 · 팔로우 상태 (바로 반영 후 서버로)
 */
import { moderatePost, type AppBskyFeedDefs } from '@atproto/api';
import { createStore, type Store } from '../lib/store';
import { bsky } from './auth';
import { moderation } from './prefs';
import { mixTake, newMix, rankBucket, replyAllowed, toCand, tagsOf, type Cand, type FeedItem, type MixState, type PostView } from './algo';
import { algo, DISCOVER, type AlgoSettings, type Source } from './settings';
import { affinity, isSeen, learn, topAuthors } from './memory';

const PAGE = 25;

export interface FeedView {
  items: Cand[];
  loading: boolean;
  /** 더 받을 게 없음 */
  end: boolean;
  error: string;
  /** 새로고침할 때마다 +1 (스크롤 맨 위로) */
  gen: number;
}
const empty = (): FeedView => ({ items: [], loading: false, end: false, error: '', gen: 0 });

/** 검열: 숨김(filter) 판정이면 뺀다. 라벨을 모두 '표시'로 열어 둬서 보통은 시스템 라벨(!hide 등)만 걸린다 */
export function hidden(post: PostView) {
  if (!moderation) return false;
  try {
    return moderatePost(post, moderation).ui('contentList').filter;
  } catch {
    return false;
  }
}

function errText(e: unknown) {
  const s = e instanceof Error ? e.message : String(e);
  if (/fetch|network/i.test(s)) return '네트워크 연결을 확인해 주세요.';
  return '피드를 불러오지 못했어요.';
}

// ---------------------------------------------------------------- 소스 받기

interface SrcState {
  cursor?: string;
  done: boolean;
  buf: Cand[];
  rank: number;
}

const since = () => new Date(Date.now() - 3 * 86_400_000).toISOString();

async function fetchSource(src: Source, st: SrcState): Promise<FeedItem[]> {
  const a = bsky();
  switch (src.kind) {
    case 'follow': {
      const r = await a.getTimeline({ limit: 50, cursor: st.cursor });
      st.cursor = r.data.cursor;
      st.done = !r.data.cursor || !r.data.feed.length;
      return r.data.feed;
    }
    case 'discover':
    case 'feed': {
      const r = await a.app.bsky.feed.getFeed({ feed: src.kind === 'discover' ? DISCOVER : src.uri!, limit: 50, cursor: st.cursor });
      st.cursor = r.data.cursor;
      st.done = !r.data.cursor || !r.data.feed.length;
      return r.data.feed;
    }
    case 'search': {
      const r = await a.app.bsky.feed.searchPosts({ q: src.q!, sort: 'top', limit: 40, cursor: st.cursor, since: since() });
      st.cursor = r.data.cursor;
      st.done = !r.data.cursor || !r.data.posts.length;
      return r.data.posts.map((post) => ({ post }));
    }
    case 'liked': {
      st.done = true; // 한 번에 받는다
      const who = topAuthors(6);
      const lists = await Promise.all(who.map((actor) => a.getAuthorFeed({ actor, limit: 8, filter: 'posts_no_replies' }).then((r) => r.data.feed, () => [])));
      return lists.flat().filter((x) => !x.reason);
    }
  }
}

function keep(item: FeedItem, s: AlgoSettings, raw: boolean) {
  if (hidden(item.post)) return false;
  if (raw) return true;
  if (item.reason && !s.reposts) return false;
  if (!replyAllowed(item, s.replies)) return false;
  if (s.hideSeen && isSeen(item.post.uri)) return false;
  return true;
}

// ---------------------------------------------------------------- 맞춤 피드

export const mix: Store<FeedView> = createStore(empty());
let mixState: MixState = newMix();
let srcStates: Record<string, SrcState> = {};
let mixBusy = false;

async function topUp(sources: Source[], s: AlgoSettings, low: number) {
  const now = Date.now();
  await Promise.all(
    sources.map(async (src) => {
      const st = (srcStates[src.id] ??= { done: false, buf: [], rank: 0 });
      if (st.done || st.buf.length >= low || src.weight <= 0) return;
      try {
        const items = await fetchSource(src, st);
        const cands = items.filter((it) => keep(it, s, false)).map((it) => toCand(it, src.id, st.rank++));
        st.buf = rankBucket([...st.buf, ...cands], s, affinity, now);
      } catch (e) {
        console.warn('[bsky] source', src.id, e);
        st.done = true;
      }
    }),
  );
}

async function takeMore(reset: boolean) {
  if (mixBusy) return;
  mixBusy = true;
  const s = algo.get();
  const sources = s.sources.filter((x) => x.weight > 0);
  if (reset) {
    mixState = newMix();
    srcStates = {};
  }
  mix.set((v) => ({ ...v, loading: true, error: '', ...(reset ? { items: [], end: false } : {}) }));
  try {
    await topUp(sources, s, PAGE);
    const buckets: Record<string, Cand[]> = {};
    const weights: Record<string, number> = {};
    for (const src of sources) {
      buckets[src.id] = srcStates[src.id]?.buf ?? [];
      weights[src.id] = src.weight;
    }
    const got = mixTake(mixState, buckets, weights, PAGE);
    const end = !got.length && sources.every((x) => srcStates[x.id]?.done);
    mix.set((v) => ({ items: reset ? got : [...v.items, ...got], loading: false, end, error: '', gen: v.gen + (reset ? 1 : 0) }));
    if (!got.length && !end) {
      mixBusy = false;
      return takeMore(false);
    }
  } catch (e) {
    mix.set((v) => ({ ...v, loading: false, error: errText(e) }));
  }
  mixBusy = false;
}

export const refreshMix = () => takeMore(true);
export const moreMix = () => takeMore(false);

// ---------------------------------------------------------------- 원본 탭

interface Raw {
  store: Store<FeedView>;
  st: SrcState;
  busy: boolean;
}
const raws = new Map<string, Raw>();

/** tab: 'following' | 'discover' | 피드 at:// 주소 */
export function rawFeed(tab: string): Store<FeedView> {
  let r = raws.get(tab);
  if (!r) {
    r = { store: createStore(empty()), st: { done: false, buf: [], rank: 0 }, busy: false };
    raws.set(tab, r);
  }
  return r.store;
}

export async function loadRaw(tab: string, reset: boolean) {
  rawFeed(tab);
  const r = raws.get(tab)!;
  if (r.busy || (!reset && r.st.done)) return;
  r.busy = true;
  if (reset) r.st = { done: false, buf: [], rank: 0 };
  const src: Source =
    tab === 'following'
      ? { id: tab, kind: 'follow', label: '', weight: 1 }
      : tab === 'discover'
        ? { id: tab, kind: 'discover', label: '', weight: 1 }
        : { id: tab, kind: 'feed', label: '', weight: 1, uri: tab };
  r.store.set((v) => ({ ...v, loading: true, error: '', ...(reset ? { items: [], end: false } : {}) }));
  try {
    const items = await fetchSource(src, r.st);
    const s = algo.get();
    const cands = items.filter((it) => keep(it, s, true)).map((it) => toCand(it, tab, r.st.rank++));
    const seenKeys = new Set(reset ? [] : r.store.get().items.map((c) => c.key + (c.item.reason ? ':r' : '')));
    const fresh = cands.filter((c) => !seenKeys.has(c.key + (c.item.reason ? ':r' : '')));
    r.store.set((v) => ({ items: reset ? fresh : [...v.items, ...fresh], loading: false, end: r.st.done, error: '', gen: v.gen + (reset ? 1 : 0) }));
  } catch (e) {
    r.store.set((v) => ({ ...v, loading: false, error: errText(e) }));
  }
  r.busy = false;
}

// ---------------------------------------------------------------- 프로필 · 해시태그 같은 목록

export interface Pager {
  store: Store<FeedView>;
  load: (reset: boolean) => Promise<void>;
}
/** 커서로 넘기는 목록 하나 (fetchPage 가 cursor 를 받아 글과 다음 cursor 를 준다) */
export function makePager(fetchPage: (cursor?: string) => Promise<{ items: FeedItem[]; cursor?: string }>): Pager {
  const store = createStore(empty());
  let cursor: string | undefined;
  let busy = false;
  let rank = 0;
  return {
    store,
    async load(reset) {
      if (busy || (!reset && store.get().end)) return;
      busy = true;
      if (reset) (cursor = undefined), (rank = 0);
      store.set((v) => ({ ...v, loading: true, error: '', ...(reset ? { items: [], end: false } : {}) }));
      try {
        const r = await fetchPage(cursor);
        cursor = r.cursor;
        const have = new Set(reset ? [] : store.get().items.map((c) => c.key));
        const cands = r.items.filter((it) => !hidden(it.post)).map((it) => toCand(it, 'list', rank++)).filter((c) => !have.has(c.key) || !!c.item.reason);
        store.set((v) => ({ items: reset ? cands : [...v.items, ...cands], loading: false, end: !r.cursor || !r.items.length, error: '', gen: v.gen + (reset ? 1 : 0) }));
      } catch (e) {
        store.set((v) => ({ ...v, loading: false, error: errText(e) }));
      }
      busy = false;
    },
  };
}

// ---------------------------------------------------------------- 좋아요 · 리포스트 · 팔로우

export interface PostState {
  like?: string;
  repost?: string;
  likes: number;
  reposts: number;
}
export const postStates = createStore<Record<string, PostState>>({});

export function stateOf(p: PostView, all: Record<string, PostState>): PostState {
  return all[p.uri] ?? { like: p.viewer?.like, repost: p.viewer?.repost, likes: p.likeCount ?? 0, reposts: p.repostCount ?? 0 };
}

function patch(uri: string, next: PostState) {
  postStates.set((m) => ({ ...m, [uri]: next }));
}

export async function toggleLike(p: PostView) {
  const cur = stateOf(p, postStates.get());
  const a = bsky();
  if (cur.like === 'pending') return;
  if (cur.like) {
    patch(p.uri, { ...cur, like: undefined, likes: Math.max(0, cur.likes - 1) });
    learn(p.author.did, tagsOf(p), -1);
    try {
      await a.deleteLike(cur.like);
    } catch {
      patch(p.uri, cur);
    }
  } else {
    patch(p.uri, { ...cur, like: 'pending', likes: cur.likes + 1 });
    learn(p.author.did, tagsOf(p), 1);
    try {
      const r = await a.like(p.uri, p.cid);
      patch(p.uri, { ...postStates.get()[p.uri], like: r.uri });
    } catch {
      patch(p.uri, cur);
    }
  }
}

export async function toggleRepost(p: PostView) {
  const cur = stateOf(p, postStates.get());
  const a = bsky();
  if (cur.repost === 'pending') return;
  if (cur.repost) {
    patch(p.uri, { ...cur, repost: undefined, reposts: Math.max(0, cur.reposts - 1) });
    learn(p.author.did, tagsOf(p), -1.5);
    try {
      await a.deleteRepost(cur.repost);
    } catch {
      patch(p.uri, cur);
    }
  } else {
    patch(p.uri, { ...cur, repost: 'pending', reposts: cur.reposts + 1 });
    learn(p.author.did, tagsOf(p), 1.5);
    try {
      const r = await a.repost(p.uri, p.cid);
      patch(p.uri, { ...postStates.get()[p.uri], repost: r.uri });
    } catch {
      patch(p.uri, cur);
    }
  }
}

/** 팔로우 상태: did → follow 레코드 주소 (빈 문자열 = 안 함) */
export const follows = createStore<Record<string, string>>({});
export async function toggleFollow(did: string, current: string | undefined) {
  const a = bsky();
  if (current === 'pending') return;
  if (current) {
    follows.set((m) => ({ ...m, [did]: '' }));
    try {
      await a.deleteFollow(current);
    } catch {
      follows.set((m) => ({ ...m, [did]: current }));
    }
  } else {
    follows.set((m) => ({ ...m, [did]: 'pending' }));
    try {
      const r = await a.follow(did);
      follows.set((m) => ({ ...m, [did]: r.uri }));
    } catch {
      follows.set((m) => ({ ...m, [did]: '' }));
    }
  }
}

export type { AppBskyFeedDefs };
