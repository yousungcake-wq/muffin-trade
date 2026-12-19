import { useEffect, useState } from 'react';
import { createStore, useStore } from './lib/store';
import { game } from './engine/store';
import { market } from './market/feed';
import { net } from './net/client';
import { equityOf, inPlay, kstHour, lockedInOrders, pnlOf } from './engine/game';
import { DL_FROM, DL_TO } from './casino/games';
import { dayKey } from './lib/time';
import { getPrices } from './market/feed';
import { DEFAULT_LEVERAGE } from './engine/config';
import type { GameState } from './engine/types';

/** lobby = 홈, games = 카지노 전체보기, markets = 크립토 전체보기 */
export type Page = 'lobby' | 'games' | 'markets' | 'casino' | 'futures' | 'binary' | 'farm' | 'wallet' | 'fairness' | 'browser' | 'feed' | 'records' | 'invite' | 'relic' | 'account';
export type CasinoGame = 'dice' | 'limbo' | 'mines' | 'hilo' | 'plinko' | 'keno' | 'crash' | 'chicken' | 'moles' | 'flip' | 'viper' | 'balloon' | 'slot' | 'deadlock' | 'yacht' | 'blackjack' | 'booster' | 'gems' | 'dig';
export const CASINO_GAMES: CasinoGame[] = ['yacht', 'booster', 'gems', 'dig', 'slot', 'viper', 'balloon', 'dice', 'mines', 'chicken', 'limbo', 'crash', 'flip', 'hilo', 'plinko', 'moles', 'keno', 'blackjack', 'deadlock'];

interface UiState {
  page: Page;
  game: CasinoGame | null;
  /** 계정 화면에서 보는 사람 (null = 나) */
  user: string | null;
  symbol: string;
  interval: string;
  pickerOpen: boolean;
  /** 호가창 클릭으로 지정가 입력 */
  pricePick: { price: number; n: number } | null;
  /** 모바일 사이드바 */
  drawer: boolean;
}

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem('muffin-trade:ui') || '{}');
  } catch {
    return {};
  }
})();

function parseHash(): { page: Page; game: CasinoGame | null; user: string | null } {
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
  const n = { game: null, user: null };
  if (a === 'casino') return (CASINO_GAMES as string[]).includes(b) ? { ...n, page: 'casino', game: b as CasinoGame } : { ...n, page: 'games' };
  if (a === 'crypto') return { ...n, page: 'markets' };
  if (a === 'futures' || a === 'trade') return { ...n, page: 'futures' };
  if (a === 'feed') return { ...n, page: 'feed' };
  if (a === 'u' && b) return { ...n, page: 'account', user: decodeURIComponent(b).toLowerCase() };
  if (a === 'binary' || a === 'farm' || a === 'wallet' || a === 'fairness' || a === 'browser' || a === 'records' || a === 'invite' || a === 'relic' || a === 'account')
    return { ...n, page: a };
  return { ...n, page: 'lobby' };
}

/** 설정: 앱을 켤 때 피드부터 (주소에 화면이 없을 때만) */
export const START_FEED_KEY = 'muffin-trade:start-feed';
function initialPage() {
  const h = parseHash();
  if (h.page === 'lobby' && !location.hash.replace(/^#\/?/, '') && localStorage.getItem(START_FEED_KEY) === '1') {
    history.replaceState(history.state, '', location.pathname + location.search + '#/feed');
    return { ...h, page: 'feed' as Page };
  }
  return h;
}

export const ui = createStore<UiState>({
  ...initialPage(),
  symbol: saved.symbol || 'BTCUSDT',
  interval: saved.interval || '15m',
  pickerOpen: false,
  pricePick: null,
  drawer: false,
});

ui.subscribe(() => {
  const { symbol, interval } = ui.get();
  localStorage.setItem('muffin-trade:ui', JSON.stringify({ symbol, interval }));
});

window.addEventListener('hashchange', () => {
  const h = parseHash();
  noteFeedFrom(h.page);
  rememberGame(h.page, h.game);
  ui.set((u) => ({ ...u, ...h, drawer: false }));
});

export function hrefOf(page: Page, game?: CasinoGame | null) {
  if (page === 'casino' && game) return '#/casino/' + game;
  if (page === 'casino' || page === 'games') return '#/casino';
  if (page === 'markets') return '#/crypto';
  if (page === 'lobby') return '#/';
  return '#/' + page;
}

/** 모바일 하단 메뉴 '게임' 탭에 속하는 화면들 */
export const GAME_PAGES: Page[] = ['games', 'markets', 'casino', 'futures', 'binary'];

/** 게임 탭이 기억하는 마지막 게임 (카지노 게임 하나 · 선물 · 바이너리) */
const LAST_KEY = 'muffin-trade:last-game';
type LastGame = { page: 'casino' | 'futures' | 'binary'; game?: CasinoGame };
function rememberGame(page: Page, game?: CasinoGame | null) {
  if ((page === 'casino' && game) || page === 'futures' || page === 'binary')
    localStorage.setItem(LAST_KEY, JSON.stringify(page === 'casino' ? { page, game } : { page }));
}
export function lastGame(): LastGame | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) || 'null') as LastGame | null;
    if (!v) return null;
    if (v.page === 'casino') return v.game && (CASINO_GAMES as string[]).includes(v.game) ? v : null;
    return v.page === 'futures' || v.page === 'binary' ? v : null;
  } catch {
    return null;
  }
}
/** 하단 '게임' 탭: 게임 화면에 있으면 목록으로, 아니면 마지막 게임(없으면 목록)으로 */
/** 게임 탭으로 열었는데 연 게임이 없으면 목록 대신 추천을 보여 준다 */
export let gamesRecs = false;
export function goGameTab() {
  const cur = ui.get().page;
  const last = lastGame();
  gamesRecs = !last;
  if (GAME_PAGES.includes(cur) || !last) return go('games');
  go(last.page, last.game);
}

// ---------------------------------------------------------------- 브라우저 = 피드(Bluesky) · 검색(웹)
/** 피드로 들어오기 직전 화면 (피드에서 'MuffinX로 돌아가기' 하면 여기로) */
let feedFrom: Page = 'lobby';
function noteFeedFrom(next: Page) {
  const cur = ui.get().page;
  if (next === 'feed' && cur !== 'feed') feedFrom = cur;
}
/** 피드에서 MuffinX 로 돌아가기 */
export function leaveFeed() {
  go(feedFrom === 'feed' ? 'lobby' : feedFrom);
}

/** 페이지 이동. 'casino' 단독은 카지노 전체보기 */
export function go(page: Page, game?: CasinoGame) {
  noteFeedFrom(page);
  if (page !== 'games') gamesRecs = false;
  const href = hrefOf(page, game);
  rememberGame(page, game);
  if (location.hash !== href) location.hash = href.slice(1);
  ui.set((u) => ({ ...u, page: page === 'casino' && !game ? 'games' : page, game: game ?? null, user: null, drawer: false }));
  window.scrollTo(0, 0);
}

/** 다른 사람 계정 보기 (내 아이디면 내 계정) */
export function goUser(name: string) {
  const me = net.get().username;
  if (!name || name === me) return go('account');
  const href = '#/u/' + encodeURIComponent(name);
  if (location.hash !== href) location.hash = href.slice(1);
  ui.set((u) => ({ ...u, page: 'account', game: null, user: name, drawer: false }));
  window.scrollTo(0, 0);
}

export function selectSymbol(symbol: string) {
  ui.set((u) => ({ ...u, symbol, pickerOpen: false, pricePick: null }));
}

export function useUi<R>(sel: (u: UiState) => R) {
  return useStore(ui, sel);
}

export function useGame<R>(sel: (s: ReturnType<typeof game.get>) => R) {
  return useStore(game, sel);
}

export function useMarket<R>(sel: (s: ReturnType<typeof market.get>) => R) {
  return useStore(market, sel);
}

export function useIsMobile() {
  const q = '(max-width: 1023px)';
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return m;
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** DEADLOCK 은 새벽 1–4시(KST)에 오늘 아직 안 했을 때만 (또는 진행 중일 때) 목록에 뜬다 */
export function dlVisible(now: number, s: GameState = game.get()) {
  if (s.active.deadlock) return true;
  const h = kstHour(now);
  return h >= DL_FROM && h < DL_TO && s.deadlockDay !== dayKey(now);
}

/** 지금 목록에 보일 게임 (DEADLOCK 이 열려 있으면 맨 앞) */
export function useCasinoGames(): CasinoGame[] {
  const now = useNow(15_000);
  const on = useGame((g) => dlVisible(now, g));
  const rest = CASINO_GAMES.filter((g) => g !== 'deadlock');
  return on ? ['deadlock', ...rest] : rest;
}

/** 계정 요약: 총 자산 · 증거금 · 미실현 손익 · 게임 진행 중 */
export function accountOf(s: GameState, prices: ReturnType<typeof getPrices>) {
  let upnl = 0;
  let posMargin = 0;
  for (const p of Object.values(s.positions)) {
    const mk = prices[p.symbol]?.mark ?? prices[p.symbol]?.last ?? p.entry;
    upnl += Math.max(-p.margin, pnlOf(p, mk));
    posMargin += p.margin;
  }
  return {
    equity: equityOf(s, prices),
    inPlay: inPlay(s),
    available: s.balance,
    upnl,
    posMargin,
    orderMargin: lockedInOrders(s),
  };
}

/** 계정 요약 (가격 변동마다 재계산) */
export function useAccount() {
  useMarket((m) => m.rev);
  const s = useGame((g) => g);
  return accountOf(s, getPrices());
}

export function useSymbolLeverage(symbol: string) {
  return useGame((g) => g.positions[symbol]?.leverage ?? g.leverage[symbol] ?? DEFAULT_LEVERAGE);
}

// ── 즐겨찾기 게임 (계정 설정에 함께 저장 · 가장 최근에 누른 게 맨 앞) ──
const FAV_KEY = 'muffin-trade:fav-games';
function readFavs(): CasinoGame[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    return Array.isArray(v) ? v.filter((g): g is CasinoGame => (CASINO_GAMES as string[]).includes(g)) : [];
  } catch {
    return [];
  }
}
export const favGames = createStore<CasinoGame[]>(readFavs());
/** 다른 기기에서 바뀐 설정이 들어오면 다시 읽는다 */
export const reloadFavs = () => favGames.set(readFavs());
export function toggleFav(g: CasinoGame) {
  const cur = favGames.get();
  const next = cur.includes(g) ? cur.filter((x) => x !== g) : [g, ...cur];
  localStorage.setItem(FAV_KEY, JSON.stringify(next));
  favGames.set(next);
}
export const useFavs = () => useStore(favGames, (f) => f);
if (typeof window !== 'undefined') window.addEventListener('muffin-prefs', reloadFavs);
