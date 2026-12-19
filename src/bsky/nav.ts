/**
 * 피드 안의 화면 이동 (MuffinX 해시 라우터와 별개 — 피드는 #/feed 한 화면)
 *
 *  - 루트 탭: 홈 · 검색 · 메시지 · 프로필 (하단 메뉴). 홈이 아닌 탭 = 한 단계
 *  - 스택: 루트 위에 글 · 프로필 · 해시태그 · 설정 · 대화방이 쌓인다
 *  - 겹쳐 뜨는 것: 드로어 · 글쓰기 · 사진 보기
 *
 * 열 때마다 브라우저 기록(history.pushState)을 하나씩 쌓고, 닫는 건 모두 history.back() → popstate 에서 처리한다.
 * 그래서 휴대폰 뒤로가기(웹 · 앱 모두)가 피드 안에서 먼저 한 단계씩 닫고, 다 닫혀 있을 때만 MuffinX 로 나간다.
 */
import { createStore } from '../lib/store';
import type { PostView } from './algo';
import type { AppBskyEmbedImages } from '@atproto/api';

export type Root = 'home' | 'search' | 'chat' | 'me';
export type Screen =
  | { k: 'thread'; uri: string }
  | { k: 'profile'; actor: string }
  | { k: 'tag'; tag: string }
  | { k: 'settings' }
  | { k: 'convo'; convo: string }
  | { k: 'newchat' }
  | { k: 'follows'; actor: string; which: 'followers' | 'follows'; name: string };

export interface Lightbox {
  images: AppBskyEmbedImages.ViewImage[];
  index: number;
  post?: PostView;
}
export interface Player {
  playlist: string;
  thumb?: string;
  ratio: number;
  post?: PostView;
  /** 목록에서 보던 위치(초)부터 */
  start?: number;
}
export interface Compose {
  reply?: PostView;
  quote?: PostView;
}

interface NavState {
  root: Root;
  /** 한 번 연 루트 (살려 두고 스크롤 유지) */
  visited: Root[];
  stack: (Screen & { id: number })[];
  drawer: boolean;
  lightbox: Lightbox | null;
  compose: Compose | null;
  /** 글의 '…' 메뉴 */
  sheet: PostView | null;
  /** 영상 전용 재생기 */
  player: Player | null;
  /** 아래로 스크롤하면 위·아래 막대를 숨긴다 (모바일) */
  chromeHidden: boolean;
  /** 홈 상단 탭: mix | following | discover | 피드 주소 */
  tab: string;
  /** 설정을 바꾼 뒤 맞춤 피드를 다시 받을지 */
  dirty: boolean;
}

let seq = 1;
export const nav = createStore<NavState>({
  root: 'home',
  visited: ['home'],
  stack: [],
  drawer: false,
  lightbox: null,
  compose: null,
  sheet: null,
  player: null,
  chromeHidden: false,
  tab: localStorage.getItem('mx-bsky:tab') || 'mix',
  dirty: false,
});

/** 지금 열려 있는 단계 수 = 쌓아 둔 기록 수 */
export function depth(n = nav.get()) {
  return (n.root !== 'home' ? 1 : 0) + n.stack.length + (n.drawer ? 1 : 0) + (n.compose ? 1 : 0) + (n.lightbox ? 1 : 0) + (n.sheet ? 1 : 0) + (n.player ? 1 : 0);
}

const record = (mode: 'push' | 'replace') => {
  const state = { ...(history.state ?? {}), fd: depth() };
  if (mode === 'push') history.pushState(state, '');
  else history.replaceState(state, '');
};
/** 한 단계 닫기 요청: 기록이 있으면 history.back() (실제로 닫는 건 popstate) */
function requestBack() {
  if (depth() > 0) history.back();
}

const MAX = 14;
export function push(s: Screen) {
  const n = nav.get();
  const top = n.stack[n.stack.length - 1];
  if (top && JSON.stringify({ ...top, id: 0 }) === JSON.stringify({ ...s, id: 0 })) return n.drawer ? requestBack() : undefined;
  const fromDrawer = n.drawer;
  nav.set((x) => {
    const stack = [...x.stack, { ...s, id: seq++ }];
    if (stack.length > MAX) stack.shift();
    return { ...x, stack, drawer: false, chromeHidden: false };
  });
  // 드로어에서 열면 드로어 자리를 그대로 쓴다
  record(fromDrawer ? 'replace' : 'push');
}

/** 화면의 ← 버튼 */
export const pop = () => requestBack();

let pendingRoot: Root | null = null;
/** 하단 탭 이동: 겹친 것·스택을 닫고 그 루트로 (홈이 아닌 탭은 기록 한 칸) */
export function switchRoot(r: Root) {
  const n = nav.get();
  const target = r === 'home' ? 0 : 1;
  const cur = depth(n);
  const apply = () =>
    nav.set((x) => ({
      ...x,
      root: r,
      visited: x.visited.includes(r) ? x.visited : [...x.visited, r],
      stack: [],
      drawer: false,
      compose: null,
      lightbox: null,
      sheet: null,
      player: null,
      chromeHidden: false,
    }));
  if (cur === target) {
    apply();
    record('replace');
  } else if (cur < target) {
    apply();
    record('push');
  } else {
    pendingRoot = r;
    history.go(target - cur);
  }
}
export const home = () => switchRoot('home');

export function setTab(tab: string) {
  localStorage.setItem('mx-bsky:tab', tab);
  nav.set((n) => ({ ...n, tab, chromeHidden: false }));
}

function open(p: Partial<NavState>) {
  nav.set((n) => ({ ...n, ...p }));
  record('push');
}
export function openDrawer(v: boolean) {
  if (v === nav.get().drawer) return;
  if (v) open({ drawer: true });
  else requestBack();
}
export function openLightbox(lb: Lightbox | null) {
  if (lb && nav.get().lightbox) return nav.set((n) => ({ ...n, lightbox: lb })); // 넘기기
  if (lb) open({ lightbox: lb });
  else if (nav.get().lightbox) requestBack();
}
export function openCompose(c: Compose | null) {
  if (c) open({ compose: c });
  else if (nav.get().compose) requestBack();
}
export function openSheet(p: PostView | null) {
  if (p) open({ sheet: p });
  else if (nav.get().sheet) requestBack();
}
export function openPlayer(pl: Player | null) {
  if (pl) open({ player: pl });
  else if (nav.get().player) requestBack();
}
export const setChrome = (hidden: boolean) => nav.set((n) => (n.chromeHidden === hidden ? n : { ...n, chromeHidden: hidden }));
export const markDirty = (v: boolean) => nav.set((n) => ({ ...n, dirty: v }));

/** 실제로 한 단계 닫기: 사진 → 글쓰기 → 드로어 → 스택 → 루트(홈으로). 닫을 게 없으면 false */
function closeOne(): boolean {
  const n = nav.get();
  if (n.sheet) nav.set((x) => ({ ...x, sheet: null }));
  else if (n.lightbox) nav.set((x) => ({ ...x, lightbox: null }));
  else if (n.player) nav.set((x) => ({ ...x, player: null }));
  else if (n.compose) nav.set((x) => ({ ...x, compose: null }));
  else if (n.drawer) nav.set((x) => ({ ...x, drawer: false }));
  else if (n.stack.length) nav.set((x) => ({ ...x, stack: x.stack.slice(0, -1), chromeHidden: false }));
  else if (n.root !== 'home') nav.set((x) => ({ ...x, root: 'home', chromeHidden: false }));
  else return false;
  return true;
}

function onPop(e: PopStateEvent) {
  const target = typeof e.state?.fd === 'number' ? e.state.fd : 0;
  if (pendingRoot) {
    const r = pendingRoot;
    pendingRoot = null;
    nav.set((x) => ({ ...x, root: r, visited: x.visited.includes(r) ? x.visited : [...x.visited, r], stack: [], drawer: false, compose: null, lightbox: null, sheet: null, player: null, chromeHidden: false }));
    return;
  }
  while (depth() > target && closeOne()) {
    /* 목표 단계까지 닫기 */
  }
}

/** 피드가 화면에 붙을 때: 깨끗한 홈에서 시작하고 뒤로가기를 듣는다 */
export function attachHistory() {
  nav.set((x) => ({ ...x, root: 'home', stack: [], drawer: false, compose: null, lightbox: null, sheet: null, player: null, chromeHidden: false }));
  pendingRoot = null;
  record('replace');
  window.addEventListener('popstate', onPop);
  return () => window.removeEventListener('popstate', onPop);
}

/** 안드로이드 뒤로가기 버튼: 피드 안에서 닫을 게 있으면 한 단계 (true) */
export function backInside(): boolean {
  if (depth() === 0) return false;
  history.back();
  return true;
}

/** bsky.app 링크를 앱 안 화면으로 (https://bsky.app/profile/{actor}/post/{rkey}) */
export function internalScreen(url: string): Screen | null {
  const m = url.match(/^https?:\/\/(?:www\.)?bsky\.app\/profile\/([^/?#]+)(?:\/post\/([^/?#]+))?/);
  if (!m) return null;
  const actor = decodeURIComponent(m[1]);
  if (m[2]) return { k: 'thread', uri: `at://${actor}/app.bsky.feed.post/${m[2]}` }; // 핸들이면 스레드 화면이 DID 로 바꾼다
  return { k: 'profile', actor };
}
