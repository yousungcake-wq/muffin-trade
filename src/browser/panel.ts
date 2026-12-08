/**
 * 인앱 브라우저 (안드로이드 앱 전용)
 *
 * 실제 웹페이지는 네이티브 WebView(WebPanel 플러그인)가 앱 화면 위에 띄운다.
 *  - 브라우저 화면에 있으면: 본문 자리에 꽉 차게 (full)
 *  - 영상을 틀어 둔 채 다른 화면으로 가면: 영상만 보이는 작은 창 (pip)
 *  - 그 밖에는 숨김 (hidden, 페이지는 살아 있음)
 * 여기서는 그 모드를 정하고, 상태·설정·차단 기록을 들고 있는다.
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { createStore } from '../lib/store';
import { backHooks, isNative } from '../native';
import { ui } from '../ui';
import { toast } from '../engine/store';

export type Mode = 'full' | 'pip' | 'hidden';
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface PanelState {
  mode: Mode;
  url: string;
  title: string;
  canBack: boolean;
  canForward: boolean;
  loading: boolean;
  progress: number;
  hasVideo: boolean;
  playing: boolean;
  /** 이번 실행에서 막은 광고 요청 수 */
  ads: number;
}
export interface BrowserOpts {
  adblock: boolean;
  popups: boolean;
  hijack: boolean;
  autoNext: boolean;
}
/** 브라우저 소리 (0~100) · 음소거 */
export interface BrowserSound {
  vol: number;
  mute: boolean;
}
export interface Link {
  title: string;
  url: string;
}
export interface Blocked {
  kind: 'popup' | 'redirect' | 'app' | 'ad';
  url: string;
  at: number;
}

interface WebPanelPlugin {
  open(o: { url: string }): Promise<void>;
  setMode(o: { mode: Mode; rect?: Rect }): Promise<void>;
  nav(o: { a: 'back' | 'forward' | 'reload' | 'stop' }): Promise<void>;
  media(o: { c: 'toggle' | 'play' | 'pause' | 'fwd' | 'rew' | 'next' }): Promise<void>;
  setOptions(o: Partial<BrowserOpts> & { vol?: number; mute?: boolean }): Promise<void>;
  getState(): Promise<PanelState>;
  addListener(ev: string, fn: (d: never) => void): Promise<PluginListenerHandle>;
}

/** 개발 중 화면 확인용 (vite dev + ?mockbrowser) */
const mock = import.meta.env.DEV && typeof location !== 'undefined' && location.search.includes('mockbrowser');
export const browserAvailable = isNative || mock;

const EMPTY: PanelState = { mode: 'hidden', url: '', title: '', canBack: false, canForward: false, loading: false, progress: 0, hasVideo: false, playing: false, ads: 0 };

function mockPlugin(): WebPanelPlugin {
  const fire = (s: Partial<PanelState>) => panel.set((p) => ({ ...p, ...s }));
  return {
    async open({ url }) {
      fire({ url, title: new URL(url).host, loading: false, progress: 100, canBack: true });
    },
    async setMode({ mode }) {
      fire({ mode });
    },
    async nav() {},
    async media() {},
    async setOptions() {},
    async getState() {
      return panel.get();
    },
    async addListener() {
      return { remove: async () => {} };
    },
  };
}

export const WebPanel: WebPanelPlugin = mock ? mockPlugin() : registerPlugin<WebPanelPlugin>('WebPanel');

export const panel = createStore<PanelState>(EMPTY);

/** 브라우저 화면 쪽 상태: 본문 자리 사각형, 그 위에 덮인 시트(홈·메뉴·차단 기록) */
export type Sheet = 'home' | 'menu' | 'blocked' | null;
export const view = createStore<{ sheet: Sheet; rect: Rect | null }>({ sheet: 'home', rect: null });

/** 브라우저 위를 잠깐 덮는 앱 UI(드로어, 설정 팝업 등) 개수: 그동안은 웹뷰를 숨긴다 */
export const covers = createStore(0);
/** useEffect(() => coverWhile(open), [open]) 처럼 쓴다 */
export function coverWhile(on: boolean) {
  if (!on) return;
  covers.set((n) => n + 1);
  return () => covers.set((n) => Math.max(0, n - 1));
}

// ---------------------------------------------------------------- 설정·북마크·기록

const OPTS_KEY = 'muffin-trade:browser';
const RECENT_KEY = 'mx-browser-recent'; // 방문 기록은 서버에 올리지 않는다 (기기에만)

interface Saved extends BrowserOpts, BrowserSound {
  bookmarks: Link[];
}
function load<T>(k: string, d: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(k) || 'null');
    return v ?? d;
  } catch {
    return d;
  }
}
export const settings = createStore<Saved>({ adblock: true, popups: true, hijack: true, autoNext: true, vol: 100, mute: false, bookmarks: [], ...load<Partial<Saved>>(OPTS_KEY, {}) });
settings.subscribe(() => localStorage.setItem(OPTS_KEY, JSON.stringify(settings.get())));

export const recent = createStore<Link[]>(load<Link[]>(RECENT_KEY, []));
recent.subscribe(() => localStorage.setItem(RECENT_KEY, JSON.stringify(recent.get())));

export const blockedLog = createStore<Blocked[]>([]);
/** 이번 실행에서 막은 팝업·납치·앱 실행 수 */
export const blockedCount = createStore(0);

export function setOption(k: keyof BrowserOpts, v: boolean) {
  settings.set((s) => ({ ...s, [k]: v }));
  WebPanel.setOptions({ [k]: v });
}

export function setSound(o: Partial<BrowserSound>) {
  settings.set((s) => ({ ...s, ...o }));
  const s = settings.get();
  WebPanel.setOptions({ vol: s.vol / 100, mute: s.mute }).catch(() => {});
}

export function toggleBookmark(l: Link) {
  settings.set((s) => {
    const has = s.bookmarks.some((b) => b.url === l.url);
    return { ...s, bookmarks: has ? s.bookmarks.filter((b) => b.url !== l.url) : [{ title: l.title || hostOf(l.url), url: l.url }, ...s.bookmarks].slice(0, 40) };
  });
}

export function hostOf(u: string) {
  try {
    return new URL(u).host.replace(/^www\./, '');
  } catch {
    return u;
  }
}

/** 입력창 글 → 주소 (주소처럼 생기지 않았으면 검색) */
export function toUrl(input: string) {
  const v = input.trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (!/\s/.test(v) && /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(v)) return 'https://' + v;
  return 'https://www.google.com/search?q=' + encodeURIComponent(v);
}

// ---------------------------------------------------------------- 조작

export function openUrl(u: string) {
  const url = toUrl(u);
  if (!url) return;
  pipClosed = false;
  view.set((v) => ({ ...v, sheet: null }));
  WebPanel.open({ url });
}
export const nav = (a: 'back' | 'forward' | 'reload' | 'stop') => WebPanel.nav({ a });
export const media = (c: 'toggle' | 'play' | 'pause' | 'fwd' | 'rew' | 'next') => WebPanel.media({ c });

// ---------------------------------------------------------------- 모드 결정

let pipClosed = false;
let last = '';

function decide(): { mode: Mode; rect?: Rect } {
  const u = ui.get();
  const v = view.get();
  const s = panel.get();
  const onPage = u.page === 'browser';
  const covered = u.drawer || covers.get() > 0;
  if (onPage && !v.sheet && s.url && v.rect) {
    if (covered) return { mode: 'hidden' };
    pipClosed = false;
    return { mode: 'full', rect: v.rect };
  }
  if (covered && onPage) return { mode: 'hidden' };
  // 다른 화면(또는 브라우저 홈·메뉴)에서: 영상이 재생 중이면 작은 창.
  // 한 번 작은 창이 되면 ✕ 로 닫을 때까지 유지 (일시정지·다음 영상으로 넘어가는 중에도)
  if (!pipClosed && ((s.hasVideo && s.playing) || s.mode === 'pip')) return { mode: 'pip' };
  return { mode: 'hidden' };
}

function apply() {
  const d = decide();
  const key = JSON.stringify(d);
  if (key === last) return;
  last = key;
  WebPanel.setMode(d).catch(() => {});
}

let lastToast = 0;
const BLOCK_TEXT: Record<Blocked['kind'], string> = {
  popup: '팝업을 막았어요',
  redirect: '다른 사이트로 끌고 가는 링크를 막았어요',
  app: '앱 실행·스토어 이동을 막았어요',
  ad: '광고 페이지를 막았어요',
};

export function startBrowser() {
  if (!browserAvailable) return;
  const s = settings.get();
  WebPanel.setOptions({ adblock: s.adblock, popups: s.popups, hijack: s.hijack, autoNext: s.autoNext, vol: s.vol / 100, mute: s.mute }).catch(() => {});

  WebPanel.addListener('state', ((st: PanelState) => {
    const prev = panel.get();
    panel.set(st);
    // 방문 기록 (제목이 생긴 뒤에)
    if (st.url.startsWith('http') && st.title && !st.loading && (st.url !== prev.url || st.title !== prev.title)) {
      recent.set((r) => [{ title: st.title, url: st.url }, ...r.filter((x) => x.url !== st.url)].slice(0, 12));
    }
  }) as (d: never) => void);
  WebPanel.addListener('blocked', ((b: { kind: Blocked['kind']; url: string }) => {
    blockedLog.set((l) => [{ ...b, at: Date.now() }, ...l].slice(0, 30));
    if (b.kind === 'ad') return;
    blockedCount.set((n) => n + 1);
    if (Date.now() - lastToast > 4000) {
      lastToast = Date.now();
      toast({ kind: 'info', text: BLOCK_TEXT[b.kind] });
    }
  }) as (d: never) => void);
  WebPanel.addListener('expand', (() => {
    view.set((v) => ({ ...v, sheet: null }));
    if (ui.get().page !== 'browser') location.hash = '#/browser';
  }) as (d: never) => void);
  WebPanel.addListener('closed', (() => {
    pipClosed = true;
    apply();
  }) as (d: never) => void);
  WebPanel.addListener('crashed', (() => {
    toast({ kind: 'warn', text: '페이지가 너무 무거워서 멈췄어요. 다시 열어 주세요' });
    view.set((v) => ({ ...v, sheet: 'home' }));
  }) as (d: never) => void);
  WebPanel.addListener('nonext', ((d: { byUser: boolean }) => {
    toast({ kind: 'info', text: d.byUser ? '다음 영상을 찾지 못했어요' : '영상이 끝났어요 (다음 영상을 찾지 못했어요)' });
  }) as (d: never) => void);

  backHooks.push(browserBack);
  ui.subscribe(apply);
  view.subscribe(apply);
  covers.subscribe(apply);
  panel.subscribe(apply);
}

/** 안드로이드 뒤로가기: 브라우저 화면이면 시트 닫기 → 웹페이지 뒤로 */
export function browserBack(): boolean {
  if (!browserAvailable || ui.get().page !== 'browser') return false;
  const v = view.get();
  const s = panel.get();
  if (v.sheet && v.sheet !== 'home' && s.url) {
    view.set((x) => ({ ...x, sheet: null }));
    return true;
  }
  if (v.sheet === 'home' && s.url) {
    view.set((x) => ({ ...x, sheet: null }));
    return true;
  }
  if (!v.sheet && s.canBack) {
    nav('back');
    return true;
  }
  return false;
}
