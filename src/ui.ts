import { useEffect, useState } from 'react';
import { createStore, useStore } from './lib/store';
import { game } from './engine/store';
import { market } from './market/feed';
import { equityOf, inPlay, lockedInOrders, pnlOf } from './engine/game';
import { getPrices } from './market/feed';
import { DEFAULT_LEVERAGE } from './engine/config';

export type Page = 'lobby' | 'casino' | 'futures' | 'binary' | 'farm' | 'wallet' | 'fairness';
export type CasinoGame = 'dice' | 'limbo' | 'mines' | 'hilo' | 'plinko' | 'keno' | 'crash' | 'chicken' | 'moles' | 'flip';
export const CASINO_GAMES: CasinoGame[] = ['dice', 'mines', 'chicken', 'limbo', 'crash', 'flip', 'hilo', 'plinko', 'moles', 'keno'];

interface UiState {
  page: Page;
  game: CasinoGame | null;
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

function parseHash(): { page: Page; game: CasinoGame | null } {
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'casino') return { page: b && (CASINO_GAMES as string[]).includes(b) ? 'casino' : 'lobby', game: (CASINO_GAMES as string[]).includes(b) ? (b as CasinoGame) : null };
  if (a === 'futures' || a === 'trade') return { page: 'futures', game: null };
  if (a === 'binary' || a === 'farm' || a === 'wallet' || a === 'fairness') return { page: a, game: null };
  return { page: 'lobby', game: null };
}

export const ui = createStore<UiState>({
  ...parseHash(),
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

/** 모바일 '크립토' 탭이 마지막으로 연 화면 (선물 · 바이너리) */
export function lastCrypto(): 'futures' | 'binary' {
  return localStorage.getItem('muffin-trade:crypto') === 'binary' ? 'binary' : 'futures';
}
ui.subscribe(() => {
  const p = ui.get().page;
  if ((p === 'futures' || p === 'binary') && localStorage.getItem('muffin-trade:crypto') !== p) localStorage.setItem('muffin-trade:crypto', p);
});

window.addEventListener('hashchange', () => ui.set((u) => ({ ...u, ...parseHash(), drawer: false })));

export function hrefOf(page: Page | 'casino', game?: CasinoGame | null) {
  if (page === 'casino' && game) return '#/casino/' + game;
  if (page === 'lobby' || page === 'casino') return '#/';
  return '#/' + page;
}

/** 페이지 이동. 'casino' 단독은 로비 */
export function go(page: Page, game?: CasinoGame) {
  const href = hrefOf(page, game);
  if (location.hash !== href) location.hash = href.slice(1);
  ui.set((u) => ({ ...u, page: page === 'casino' && !game ? 'lobby' : page, game: game ?? null, drawer: false }));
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

/** 계정 요약 (가격 변동마다 재계산) */
export function useAccount() {
  useMarket((m) => m.rev);
  const s = useGame((g) => g);
  const prices = getPrices();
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

export function useSymbolLeverage(symbol: string) {
  return useGame((g) => g.positions[symbol]?.leverage ?? g.leverage[symbol] ?? DEFAULT_LEVERAGE);
}
