import { useEffect, useState } from 'react';
import { createStore, useStore } from './lib/store';
import { game } from './engine/store';
import { market } from './market/feed';
import { equityOf, lockedInOrders, pnlOf } from './engine/game';
import { getPrices } from './market/feed';
import { DEFAULT_LEVERAGE } from './engine/config';

export type Page = 'trade' | 'assets' | 'wallet';

interface UiState {
  page: Page;
  symbol: string;
  interval: string;
  pickerOpen: boolean;
  /** 호가창 클릭으로 지정가 입력 */
  pricePick: { price: number; n: number } | null;
}

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem('muffin-trade:ui') || '{}');
  } catch {
    return {};
  }
})();

function pageFromHash(): Page {
  const h = location.hash.replace(/^#\/?/, '');
  return h === 'assets' || h === 'wallet' ? h : 'trade';
}

export const ui = createStore<UiState>({
  page: pageFromHash(),
  symbol: saved.symbol || 'BTCUSDT',
  interval: saved.interval || '15m',
  pickerOpen: false,
  pricePick: null,
});

ui.subscribe(() => {
  const { symbol, interval } = ui.get();
  localStorage.setItem('muffin-trade:ui', JSON.stringify({ symbol, interval }));
});

window.addEventListener('hashchange', () => ui.set((u) => ({ ...u, page: pageFromHash() })));

export function go(page: Page) {
  location.hash = page === 'trade' ? '/' : '/' + page;
  ui.set((u) => ({ ...u, page }));
  window.scrollTo(0, 0);
}

export function selectSymbol(symbol: string) {
  ui.set((u) => ({ ...u, symbol, pickerOpen: false, pricePick: null }));
  go('trade');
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
    available: s.balance,
    upnl,
    posMargin,
    orderMargin: lockedInOrders(s),
    debt: s.debt,
  };
}

export function useSymbolLeverage(symbol: string) {
  return useGame((g) => g.positions[symbol]?.leverage ?? g.leverage[symbol] ?? DEFAULT_LEVERAGE);
}
