/**
 * 음악 (안드로이드 앱 전용): 스포티파이 웹 플레이어를 앱 안의 숨은 WebView(네이티브 MusicPanel)에서 돌린다.
 *
 *  - 스포티파이 앱으로 넘어가지 않는다. 로그인도 재생도 전부 앱 안 웹뷰에서 (앱 실행 링크는 네이티브가 막음).
 *  - 처음 누르면 로그인 화면을 앱 위에 띄우고, 로그인이 끝나면 저절로 닫히며 재생을 시작한다.
 *  - 재생은 화면을 나가도(다른 앱·화면 꺼짐) 이어진다: 네이티브가 미디어 알림(포그라운드 서비스)을 띄워 둔다.
 *  - 헤더의 곡 제목: 탭 = 다음 곡, 두 번 탭 = 이전 곡, 길게 = 처음부터. 음표 버튼: 재생/일시정지, 길게 = 메뉴.
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { createStore } from '../lib/store';
import { backHooks, isNative } from '../native';
import { toast } from '../engine/store';

export type MusicCmd = 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'restart' | 'start' | 'login' | 'logout';

export interface MusicState {
  /** 이번 실행에서 음악을 켰는지 (헤더에 곡 제목 자리를 만들지) */
  on: boolean;
  /** 웹 플레이어 페이지가 준비됐는지 */
  ready: boolean;
  /** null = 아직 모름 */
  loggedIn: boolean | null;
  playing: boolean;
  title: string;
  artist: string;
  /** 스포티파이 화면이 앱 위에 떠 있는지 */
  shown: boolean;
  /** 재생을 시작하는 중 (로그인 직후 · 처음 켤 때) */
  starting: boolean;
  /** 음악 소리 (0–100) */
  vol: number;
  /** 웹 플레이어가 막혔을 때 이유 (DRM 미지원 등) */
  error: string;
}

interface NativeState {
  ready?: boolean;
  loggedIn?: boolean | null;
  playing?: boolean;
  title?: string;
  artist?: string;
  shown?: boolean;
  error?: string;
  /** 페이지가 보낸 일 (start-failed · drm) */
  note?: string;
}

interface MusicPlugin {
  start(o: { vol: number }): Promise<void>;
  show(): Promise<void>;
  hide(): Promise<void>;
  cmd(o: { c: MusicCmd }): Promise<void>;
  setVolume(o: { vol: number }): Promise<void>;
  stop(): Promise<void>;
  getState(): Promise<NativeState>;
  addListener(ev: 'state', fn: (d: NativeState) => void): Promise<PluginListenerHandle>;
}

const VOL_KEY = 'muffin-trade:music:vol';
const ON_KEY = 'mx-music-on'; // 기기에만: 다음 실행 때 저절로 켜지 않는다 (사용자가 누를 때만)
const HINT_KEY = 'mx-music-hint';

export const musicAvailable = isNative;

export const music = createStore<MusicState>({
  on: false,
  ready: false,
  loggedIn: null,
  playing: false,
  title: '',
  artist: '',
  shown: false,
  starting: false,
  vol: Number(localStorage.getItem(VOL_KEY) ?? 70) || 0,
  error: '',
});

const plugin = isNative ? registerPlugin<MusicPlugin>('MusicPanel') : null;
let listening = false;
/** 로그인을 마치면 바로 재생을 시작할지 */
let playAfterLogin = false;

function apply(d: NativeState) {
  const prev = music.get();
  music.set((m) => ({
    ...m,
    ready: d.ready ?? m.ready,
    loggedIn: d.loggedIn === undefined ? m.loggedIn : d.loggedIn,
    playing: d.playing ?? m.playing,
    title: d.title ?? m.title,
    artist: d.artist ?? m.artist,
    shown: d.shown ?? m.shown,
    error: d.error ?? m.error,
  }));
  const cur = music.get();
  if (cur.playing && cur.starting) music.set((m) => ({ ...m, starting: false }));
  if (playAfterLogin && cur.loggedIn === false && !cur.shown) {
    // 처음 눌렀는데 로그인이 안 돼 있다 → 앱 안에서 스포티파이 로그인 화면을 띄운다
    music.set((m) => ({ ...m, starting: false }));
    void plugin?.show();
    void plugin?.cmd({ c: 'login' });
  }
  if (playAfterLogin && cur.loggedIn === true) {
    // 로그인돼 있음(또는 방금 로그인함) → 화면을 닫고 바로 재생
    playAfterLogin = false;
    if (cur.shown) void plugin?.hide();
    if (!cur.playing) begin();
    if (prev.loggedIn === false) toast({ kind: 'success', text: '스포티파이에 로그인했어요. 음악을 틀게요 🎵' });
  }
  if (d.note === 'start-failed') {
    music.set((m) => ({ ...m, starting: false }));
    toast({ kind: 'warn', text: '자동 재생을 못 했어요. 음표 버튼을 길게 눌러 스포티파이 화면에서 곡을 골라 주세요.' });
  }
  if (d.note === 'drm') {
    music.set((m) => ({ ...m, starting: false }));
    toast({ kind: 'danger', text: '이 기기의 웹뷰가 스포티파이 재생(DRM)을 지원하지 않아요. Android System WebView 를 업데이트해 주세요.' });
  }
}

function begin() {
  music.set((m) => ({ ...m, starting: true }));
  void plugin?.cmd({ c: 'start' });
  // 15초 안에 재생이 안 잡히면 '시작 중' 표시만 거둔다
  setTimeout(() => music.get().starting && music.set((m) => ({ ...m, starting: false })), 15_000);
  if (!localStorage.getItem(HINT_KEY)) {
    localStorage.setItem(HINT_KEY, '1');
    setTimeout(() => toast({ kind: 'info', text: '곡 제목: 탭 = 다음 곡 · 두 번 탭 = 이전 곡 · 길게 = 처음부터. 음표를 길게 누르면 곡 고르기.' }), 2500);
  }
}

async function ensure() {
  if (!plugin) return false;
  if (!listening) {
    listening = true;
    await plugin.addListener('state', apply);
    backHooks.unshift(() => {
      if (!music.get().shown) return false;
      void plugin.hide();
      return true;
    });
  }
  if (!music.get().on) {
    music.set((m) => ({ ...m, on: true }));
    sessionStorage.setItem(ON_KEY, '1');
    await plugin.start({ vol: music.get().vol });
  }
  return true;
}

/** 음표 버튼 */
export async function musicPress() {
  if (!(await ensure())) return;
  const m = music.get();
  if (m.loggedIn === false) {
    playAfterLogin = true;
    void plugin!.show();
    void plugin!.cmd({ c: 'login' });
    return;
  }
  if (m.loggedIn === null) {
    // 페이지가 로그인 여부를 알려 오면 apply() 가 이어서 처리 (로그인 필요 → 로그인 화면, 로그인됨 → 재생)
    playAfterLogin = true;
    music.set((x) => ({ ...x, starting: true }));
    return;
  }
  if (!m.playing && !m.title) begin();
  else void plugin!.cmd({ c: 'toggle' });
}

export function musicCmd(c: MusicCmd) {
  if (!plugin || !music.get().on) return;
  void plugin.cmd({ c });
}

/** 스포티파이 화면을 앱 위에 띄운다 (곡 · 플레이리스트 고르기) */
export async function musicShow() {
  if (!(await ensure())) return;
  void plugin!.show();
}

export function musicHide() {
  void plugin?.hide();
}

/** 음악 끄기: 웹 플레이어를 닫고 알림도 내린다 (로그인은 유지) */
export function musicStop() {
  if (!plugin) return;
  void plugin.stop();
  playAfterLogin = false;
  sessionStorage.removeItem(ON_KEY);
  music.set((m) => ({ ...m, on: false, ready: false, playing: false, title: '', artist: '', shown: false, starting: false }));
}

export function musicLogout() {
  if (!plugin) return;
  void plugin.cmd({ c: 'logout' });
  music.set((m) => ({ ...m, loggedIn: false, playing: false, title: '', artist: '' }));
}

export function setMusicVol(vol: number) {
  const v = Math.max(0, Math.min(100, Math.round(vol)));
  localStorage.setItem(VOL_KEY, String(v));
  music.set((m) => ({ ...m, vol: v }));
  void plugin?.setVolume({ vol: v });
}
