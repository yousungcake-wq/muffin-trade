/**
 * 맞춤 피드 알고리즘 설정 (이 기기에만 저장)
 */
import { createStore } from '../lib/store';

export type SourceKind = 'follow' | 'discover' | 'feed' | 'search' | 'liked';
export interface Source {
  id: string;
  kind: SourceKind;
  label: string;
  /** 섞는 비중 (0–10, 상대값) */
  weight: number;
  /** feed: 피드 생성기 at:// 주소 */
  uri?: string;
  /** search: 검색어 · 해시태그 */
  q?: string;
}
export type AdultLevel = 0 | 1 | 2 | 3;
export type ReplyMode = 'none' | 'follow' | 'all';

export interface AlgoSettings {
  sources: Source[];
  /** 0 = 인기 위주 · 100 = 최신 위주 */
  freshness: number;
  /** 성인 콘텐츠: 빼기 · 보통 · 많이 · 아주 많이 */
  adult: AdultLevel;
  /** 팔로우한 사람 글 가산 (%) */
  followBoost: number;
  /** 피드 원래 순서(Bluesky 순위)를 얼마나 따를지 (%) */
  keepOrder: number;
  hideSeen: boolean;
  replies: ReplyMode;
  reposts: boolean;
  /** 좋아요·리포스트한 작성자/태그를 더 보여주기 */
  learn: boolean;
}

export const DISCOVER = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot';
export const ADULT_MULT = [0, 1, 1.8, 3] as const;
export const ADULT_LABEL = ['빼기', '보통', '많이', '아주 많이'] as const;

export const DEFAULT_SETTINGS: AlgoSettings = {
  sources: [
    { id: 'follow', kind: 'follow', label: '팔로우', weight: 4 },
    { id: 'discover', kind: 'discover', label: 'Discover', weight: 4 },
    { id: 'liked', kind: 'liked', label: '좋아한 작성자', weight: 2 },
  ],
  freshness: 50,
  adult: 1,
  followBoost: 30,
  keepOrder: 60,
  hideSeen: true,
  replies: 'follow',
  reposts: true,
  learn: true,
};

const KEY = 'mx-bsky:algo';

function load(): AlgoSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<AlgoSettings> | null;
    if (!v) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...v, sources: Array.isArray(v.sources) && v.sources.length ? v.sources : DEFAULT_SETTINGS.sources };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const algo = createStore<AlgoSettings>(load());
algo.subscribe(() => localStorage.setItem(KEY, JSON.stringify(algo.get())));

export function setAlgo(p: Partial<AlgoSettings>) {
  algo.set((s) => ({ ...s, ...p }));
}
export function setSource(id: string, p: Partial<Source>) {
  algo.set((s) => ({ ...s, sources: s.sources.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
}
export function addSource(src: Omit<Source, 'id'>) {
  const id = src.kind + ':' + (src.uri || src.q || Date.now().toString(36));
  algo.set((s) => (s.sources.some((x) => x.id === id) ? s : { ...s, sources: [...s.sources, { ...src, id }] }));
}
export function removeSource(id: string) {
  algo.set((s) => ({ ...s, sources: s.sources.filter((x) => x.id !== id) }));
}
export function resetAlgo() {
  algo.set(DEFAULT_SETTINGS);
}

/** 비중 → 퍼센트 (화면 표시용) */
export function sharesOf(sources: Source[]): Record<string, number> {
  const total = sources.reduce((a, s) => a + Math.max(0, s.weight), 0);
  const out: Record<string, number> = {};
  for (const s of sources) out[s.id] = total ? Math.round((Math.max(0, s.weight) / total) * 100) : 0;
  return out;
}
