/**
 * 피드 안의 화면 이동 (MuffinX 해시 라우터와 별개 — 피드는 #/feed 한 화면)
 *  - 스택: 홈 위에 글 · 프로필 · 해시태그 · 설정이 쌓인다. 뒤로가기 = 하나 빼기, 홈에서 뒤로가기 = MuffinX 로
 *  - 겹쳐 뜨는 것: 드로어 · 글쓰기 · 사진 보기
 */
import { createStore } from '../lib/store';
import type { PostView } from './algo';
import type { AppBskyEmbedImages } from '@atproto/api';

export type Screen =
  | { k: 'home' }
  | { k: 'thread'; uri: string }
  | { k: 'profile'; actor: string }
  | { k: 'tag'; tag: string }
  | { k: 'settings' };

export interface Lightbox {
  images: AppBskyEmbedImages.ViewImage[];
  index: number;
}
export interface Compose {
  reply?: PostView;
  quote?: PostView;
}

interface NavState {
  stack: (Screen & { id: number })[];
  drawer: boolean;
  lightbox: Lightbox | null;
  compose: Compose | null;
  /** 아래로 스크롤하면 위·아래 막대를 숨긴다 (모바일) */
  chromeHidden: boolean;
  /** 홈 상단 탭: mix | following | discover | 피드 주소 */
  tab: string;
  /** 설정을 바꾼 뒤 맞춤 피드를 다시 받을지 */
  dirty: boolean;
}

let seq = 1;
export const nav = createStore<NavState>({
  stack: [{ k: 'home', id: 0 }],
  drawer: false,
  lightbox: null,
  compose: null,
  chromeHidden: false,
  tab: localStorage.getItem('mx-bsky:tab') || 'mix',
  dirty: false,
});

const MAX = 12;
export function push(s: Screen) {
  nav.set((n) => {
    const top = n.stack[n.stack.length - 1];
    if (JSON.stringify({ ...top, id: 0 }) === JSON.stringify({ ...s, id: 0 })) return { ...n, drawer: false };
    const stack = [...n.stack, { ...s, id: seq++ }];
    if (stack.length > MAX) stack.splice(1, 1);
    return { ...n, stack, drawer: false, chromeHidden: false };
  });
}
export function pop() {
  nav.set((n) => (n.stack.length > 1 ? { ...n, stack: n.stack.slice(0, -1), chromeHidden: false } : n));
}
export function home() {
  nav.set((n) => ({ ...n, stack: n.stack.slice(0, 1), drawer: false, chromeHidden: false }));
}
export function setTab(tab: string) {
  localStorage.setItem('mx-bsky:tab', tab);
  nav.set((n) => ({ ...n, tab, chromeHidden: false }));
}
export const openDrawer = (v: boolean) => nav.set((n) => ({ ...n, drawer: v }));
export const openLightbox = (lb: Lightbox | null) => nav.set((n) => ({ ...n, lightbox: lb }));
export const openCompose = (c: Compose | null) => nav.set((n) => ({ ...n, compose: c }));
export const setChrome = (hidden: boolean) => nav.set((n) => (n.chromeHidden === hidden ? n : { ...n, chromeHidden: hidden }));
export const markDirty = (v: boolean) => nav.set((n) => ({ ...n, dirty: v }));

/** 뒤로가기 한 번: 겹친 것부터 닫는다. 아무것도 없으면 false (→ MuffinX 로) */
export function back(): boolean {
  const n = nav.get();
  if (n.lightbox) return openLightbox(null), true;
  if (n.compose) return openCompose(null), true;
  if (n.drawer) return openDrawer(false), true;
  if (n.stack.length > 1) return pop(), true;
  return false;
}

/** bsky.app 링크를 앱 안 화면으로 (https://bsky.app/profile/{actor}/post/{rkey}) */
export function internalScreen(url: string): Screen | null {
  const m = url.match(/^https?:\/\/(?:www\.)?bsky\.app\/profile\/([^/?#]+)(?:\/post\/([^/?#]+))?/);
  if (!m) return null;
  const actor = decodeURIComponent(m[1]);
  if (m[2]) return { k: 'thread', uri: `at://${actor}/app.bsky.feed.post/${m[2]}` }; // 핸들이면 스레드 화면이 DID 로 바꾼다
  return { k: 'profile', actor };
}
