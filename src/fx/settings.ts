import { createStore } from '../lib/store';

export interface FxSettings {
  sound: boolean;
  vibe: boolean;
  /** 간소 연출 (흔들림·전체화면 효과 줄임) */
  lite: boolean;
  /** 게임 소리 크기 (%). 100 = 기본, 최대 200 */
  vol: number;
  /** 기본 크기를 올린 뒤의 값인지 (예전 값은 100 으로 다시 맞춘다) */
  vol2?: boolean;
  /** 모바일 하단 베팅 바를 하단 메뉴에서 얼마나 띄울지 (px) */
  lift: number;
}

export const LIFT_MAX = 120;

export const VOL_MAX = 200;

const KEY = 'muffin-trade:fx';

function load(): FxSettings {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const base: FxSettings = { sound: true, vibe: true, lite: !!reduce, vol: 100, vol2: true, lift: 0 };
  try {
    const saved = { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') } as FxSettings;
    if (!saved.vol2) saved.vol = 100;
    saved.vol2 = true;
    return saved;
  } catch {
    return base;
  }
}

export const fxSettings = createStore<FxSettings>(load());

export function setFx(patch: Partial<FxSettings>) {
  fxSettings.set((s) => ({ ...s, ...patch }));
  localStorage.setItem(KEY, JSON.stringify(fxSettings.get()));
}
