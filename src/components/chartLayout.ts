import { createStore, useStore } from '../lib/store';

/** 차트 높이 · 접힘. 선물(trade)과 바이너리(binary)를 따로, 데스크톱 / 모바일도 따로 저장 */
interface ChartLayout {
  h: number;
  mh: number;
  collapsed: boolean;
  bh: number;
  bmh: number;
  bcollapsed: boolean;
}
export type ChartScope = 'trade' | 'binary';

const KEY = 'muffin-trade:chart';
const DEFAULT: ChartLayout = { h: 600, mh: 300, collapsed: false, bh: 520, bmh: 320, bcollapsed: false };
export const DEFAULT_H = { trade: { d: 600, m: 300 }, binary: { d: 520, m: 320 } };

const saved = (() => {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') } as ChartLayout;
  } catch {
    return DEFAULT;
  }
})();

export const chartLayout = createStore<ChartLayout>(saved);
chartLayout.subscribe(() => localStorage.setItem(KEY, JSON.stringify(chartLayout.get())));

export const CHART_MIN = 200;
export const CHART_MAX = 1000;
export const CHART_MIN_M = 160;
export const CHART_MAX_M = 640;

export function layoutKeys(scope: ChartScope) {
  return scope === 'binary'
    ? ({ h: 'bh', mh: 'bmh', collapsed: 'bcollapsed' } as const)
    : ({ h: 'h', mh: 'mh', collapsed: 'collapsed' } as const);
}

export function useChartLayout<R>(sel: (c: ChartLayout) => R) {
  return useStore(chartLayout, sel);
}

export function useChartSize(scope: ChartScope) {
  const k = layoutKeys(scope);
  return {
    h: useStore(chartLayout, (c) => c[k.h]),
    mh: useStore(chartLayout, (c) => c[k.mh]),
    collapsed: useStore(chartLayout, (c) => c[k.collapsed]),
  };
}

export function toggleChart(scope: ChartScope = 'trade') {
  const k = layoutKeys(scope).collapsed;
  chartLayout.set((c) => ({ ...c, [k]: !c[k] }));
}
