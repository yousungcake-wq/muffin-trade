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
  /** 좋아요·리포스트·저장한 작성자/태그/단어를 더 보여주기 */
  learn: boolean;
  /** 학습이 점수에 주는 영향 (0–200%, 100 = 기본) */
  learnPower: number;
  /** 언어: ko = 한국어만 · koFirst = 한국어 우선 · any = 상관없음 */
  lang: LangMode;
  /** 한국어 우선일 때 한국어 글 배수 · 외국어 글 배수 (%) */
  koBoost: number;
  foreignMult: number;
  /** 팔로잉 탭 · 고정 피드 탭에도 언어 · 스팸 · 덜 보기 적용 */
  filterRaw: boolean;
  /** 관심 키워드: 본문·태그에 있으면 가산 (세기 1–5) */
  likeWords: Word[];
  /** 덜 보기 키워드: 세기 1–4, 5 = 아예 빼기 */
  lessWords: Word[];
  /** 링크 + 키워드 도배 글 자동 거르기 */
  spam: boolean;
  /** 같은 작성자를 다시 보여주기 전 최소 간격 (글 수) */
  authorGap: number;
}
export type LangMode = 'ko' | 'koFirst' | 'any';
export interface Word {
  w: string;
  n: number;
}

export const DISCOVER = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot';
export const ADULT_MULT = [0, 1, 1.8, 3] as const;
export const ADULT_LABEL = ['빼기', '보통', '많이', '아주 많이'] as const;

export const DEFAULT_SETTINGS: AlgoSettings = {
  sources: [
    { id: 'follow', kind: 'follow', label: '팔로우', weight: 4 },
    { id: 'discover', kind: 'discover', label: 'Discover', weight: 3 },
    { id: 'liked', kind: 'liked', label: '좋아한 작성자', weight: 3 },
  ],
  freshness: 50,
  adult: 1,
  followBoost: 30,
  keepOrder: 60,
  hideSeen: true,
  replies: 'follow',
  reposts: true,
  learn: true,
  learnPower: 100,
  lang: 'koFirst',
  koBoost: 250,
  foreignMult: 30,
  filterRaw: true,
  likeWords: [],
  lessWords: [],
  spam: true,
  authorGap: 3,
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
export function setWords(kind: 'likeWords' | 'lessWords', list: Word[]) {
  algo.set((s) => ({ ...s, [kind]: list }));
}
export function addWord(kind: 'likeWords' | 'lessWords', w: string, n: number) {
  const word = w.trim().replace(/^#/, '').toLowerCase();
  if (!word) return;
  algo.set((s) => ({ ...s, [kind]: [...s[kind].filter((x) => x.w !== word), { w: word, n }] }));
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
