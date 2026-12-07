import { createStore, useStore } from '../lib/store';

/** 선물 차트 높이 · 접힘 (데스크톱 / 모바일 따로 저장) */
interface ChartLayout {
  h: number;
  mh: number;
  collapsed: boolean;
}

const KEY = 'muffin-trade:chart';
const DEFAULT: ChartLayout = { h: 600, mh: 300, collapsed: false };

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

export function useChartLayout<R>(sel: (c: ChartLayout) => R) {
  return useStore(chartLayout, sel);
}

export function toggleChart() {
  chartLayout.set((c) => ({ ...c, collapsed: !c.collapsed }));
}
