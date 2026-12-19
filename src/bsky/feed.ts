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
import { adultCap, excluded, isAdult, isSpam, mixTake, newMix, rankBucket, replyAllowed, toCand, tagsOf, wordsOf, type Cand, type FeedItem, type MixState, type PostView } from './algo';
import { algo, DISCOVER, KO_ADULT, type AlgoSettings, type Source } from './settings';
import { adultColdness, adultInterest, adultSignal, affinity, dismissed, isSeen, learn, lessAuthors, topAuthors } from './memory';
import { logAct } from '../records/activity';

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
      const feed = src.kind === 'discover' ? DISCOVER : src.uri!;
      const r = await a.app.bsky.feed.getFeed({ feed, limit: 50, cursor: st.cursor });
      remember(r.data.feed, feed);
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

/** 어느 피드에서 온 글인지 (관심 없음 신호를 그 피드에 보낸다) */
const origin = new Map<string, { feed: string; ctx?: string }>();
function remember(items: FeedItem[], feed: string) {
  for (const it of items) origin.set(it.post.uri, { feed, ctx: it.feedContext });
  if (origin.size > 4000) for (const k of [...origin.keys()].slice(0, 1000)) origin.delete(k);
}

function keep(item: FeedItem, s: AlgoSettings, raw: boolean) {
  if (hidden(item.post)) return false;
  if (raw && !s.filterRaw) return true;
  if (dismissed.get()[item.post.uri]) return false;
  if (s.spam && isSpam(item.post)) return false;
  if (raw) return !excluded(toCand(item, '', 0), s);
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
        st.buf = rankBucket([...st.buf, ...cands], s, affinity, now, adultInterest());
      } catch (e) {
        console.warn('[bsky] source', src.id, e);
        st.done = true;
      }
    }),
  );
}

/**
 * 성인 글 자동 소스: '자동'이면 관심도가 30% 를 넘었을 때부터 관심도만큼 비중을 준다 (비율 상한은 그대로).
 * '많이' · '아주 많이'는 처음부터.
 */
function adultSources(s: AlgoSettings): Source[] {
  const i = adultInterest();
  const w = s.adult === 1 ? (i > 0.3 ? Math.round(1 + i * 6) : 0) : s.adult === 2 ? 3 : s.adult === 3 ? 6 : 0;
  if (!w || s.sources.some((x) => x.uri === KO_ADULT)) return [];
  return [{ id: 'auto:adult', kind: 'feed', label: '성인 관심 (자동)', weight: w, uri: KO_ADULT }];
}

async function takeMore(reset: boolean) {
  if (mixBusy) return;
  mixBusy = true;
  const s = algo.get();
  const sources = [...s.sources.filter((x) => x.weight > 0), ...adultSources(s)];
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
    const got = mixTake(mixState, buckets, weights, PAGE, s.authorGap ?? 3, adultCap(s.adult, adultInterest(), adultColdness()));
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

export const wordsOfPost = (p: PostView) => [...new Set(wordsOf((p.record as { text?: string }).text ?? ''))];
/** 사용 기록용 글 정보 (작성자 · 주소 · 본문 앞부분) */
export function postInfo(p: PostView) {
  const rkey = p.uri.split('/').pop();
  return { handle: p.author.handle, url: `https://bsky.app/profile/${p.author.handle}/post/${rkey}`, text: ((p.record as { text?: string }).text ?? '').slice(0, 140) };
}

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
    learn(p.author.did, tagsOf(p), -1, wordsOfPost(p));
    if (isAdult(p)) adultSignal('unlike');
    try {
      await a.deleteLike(cur.like);
    } catch {
      patch(p.uri, cur);
    }
  } else {
    patch(p.uri, { ...cur, like: 'pending', likes: cur.likes + 1 });
    learn(p.author.did, tagsOf(p), 1, wordsOfPost(p));
    if (isAdult(p)) adultSignal('like');
    logAct('bsky-like', postInfo(p));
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
    learn(p.author.did, tagsOf(p), -1.5, wordsOfPost(p));
    try {
      await a.deleteRepost(cur.repost);
    } catch {
      patch(p.uri, cur);
    }
  } else {
    patch(p.uri, { ...cur, repost: 'pending', reposts: cur.reposts + 1 });
    learn(p.author.did, tagsOf(p), 1.5, wordsOfPost(p));
    if (isAdult(p)) adultSignal('repost');
    logAct('bsky-repost', postInfo(p));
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

// ---------------------------------------------------------------- 관심 없음 · 덜 보기 · 숨기기 · 뮤트 · 차단

const genCache = new Map<string, { did: string; accepts: boolean } | null>();
async function genOf(feed: string) {
  if (genCache.has(feed)) return genCache.get(feed)!;
  let v: { did: string; accepts: boolean } | null = null;
  try {
    const r = await bsky().app.bsky.feed.getFeedGenerator({ feed });
    v = { did: r.data.view.did, accepts: !!r.data.view.acceptsInteractions };
  } catch {
    /* 모름 */
  }
  genCache.set(feed, v);
  return v;
}

/** 피드 생성기에 '이런 글 덜/더' 신호 (받는 피드만) */
async function feedSignal(uri: string, event: 'requestLess' | 'requestMore') {
  const o = origin.get(uri);
  if (!o) return;
  const g = await genOf(o.feed);
  if (!g?.accepts) return;
  try {
    await bsky()
      .withProxy('bsky_fg', g.did)
      .app.bsky.feed.sendInteractions({ interactions: [{ item: uri, event: 'app.bsky.feed.defs#' + event, feedContext: o.ctx }] });
  } catch {
    /* 신호는 실패해도 그만 */
  }
}

/** 관심 없음: 접고, 작성자·태그·단어 점수를 깎고, 피드에 덜 보기 신호 */
export function dismiss(p: PostView) {
  dismissed.set((m) => ({ ...m, [p.uri]: Date.now() }));
  learn(p.author.did, tagsOf(p), -3, wordsOfPost(p));
  if (isAdult(p)) adultSignal('dismiss');
  logAct('bsky-dismiss', postInfo(p));
  void feedSignal(p.uri, 'requestLess');
}
export function undoDismiss(p: PostView) {
  dismissed.set((m) => {
    const n = { ...m };
    delete n[p.uri];
    return n;
  });
  learn(p.author.did, tagsOf(p), 3, wordsOfPost(p));
}

/** 이 계정 덜 보기 (맞춤에서 크게 깎음, 목록은 설정에서 풀기) */
export function lessOf(did: string, name: string) {
  lessAuthors.set((m) => ({ ...m, [did]: name }));
  learn(did, [], -8);
}
export function unlessOf(did: string) {
  lessAuthors.set((m) => {
    const n = { ...m };
    delete n[did];
    return n;
  });
  learn(did, [], 8);
}

/** Bluesky 계정 설정의 '숨긴 글' (공식 앱에서도 숨겨짐) */
export async function hideForever(p: PostView) {
  dismissed.set((m) => ({ ...m, [p.uri]: Date.now() }));
  await bsky().hidePost(p.uri);
}
export const muteActor = (did: string) => bsky().mute(did);
export const unmuteActor = (did: string) => bsky().unmute(did);
export async function blockActor(did: string) {
  const a = bsky();
  return a.app.bsky.graph.block.create({ repo: a.assertDid }, { subject: did, createdAt: new Date().toISOString() });
}
export async function muteThread(p: PostView) {
  const root = (p.record as { reply?: { root?: { uri: string } } }).reply?.root?.uri ?? p.uri;
  await bsky().app.bsky.graph.muteThread({ root });
}

export type { AppBskyFeedDefs };
