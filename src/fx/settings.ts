import { createStore } from '../lib/store';

export interface FxSettings {
  sound: boolean;
  vibe: boolean;
  /** 간소 연출 (흔들림·전체화면 효과 줄임) */
  lite: boolean;
  /** 게임 소리 크기 (%). 100 = 기본, 최대 200 */
  vol: number;
}

export const VOL_MAX = 200;

const KEY = 'muffin-trade:fx';

function load(): FxSettings {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const base: FxSettings = { sound: true, vibe: true, lite: !!reduce, vol: 100 };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return base;
  }
}

export const fxSettings = createStore<FxSettings>(load());

export function setFx(patch: Partial<FxSettings>) {
  fxSettings.set((s) => ({ ...s, ...patch }));
  localStorage.setItem(KEY, JSON.stringify(fxSettings.get()));
}
