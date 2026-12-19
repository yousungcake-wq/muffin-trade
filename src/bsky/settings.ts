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
  /** 설정 형식 (예전 설정을 한 번 고쳐 준다) */
  ver?: number;
}
export type LangMode = 'ko' | 'koFirst' | 'any';
export interface Word {
  w: string;
  n: number;
}

export const DISCOVER = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot';
/** 한국어 일반 글 피드 (성인 글 8~10%): 인기 · 최신 */
export const KO_HOT = 'at://did:plc:plqo3qfexrv2vwlbnxobff7c/app.bsky.feed.generator/aaaju46ivv6sg';
export const KO_NEW = 'at://did:plc:lyvh35oonxn4rkcdx7wsph4q/app.bsky.feed.generator/aaamsaqurkzls';
export const ADULT_MULT = [0, 1, 1.8, 3] as const;
/** 성인 관심 자동 소스: 한국어 글 중 성인 글이 많은 피드 ('하루치 밀린 블스 따라잡기', 약 85%) */
export const KO_ADULT = 'at://did:plc:lyvh35oonxn4rkcdx7wsph4q/app.bsky.feed.generator/aaagqpi4lcxsq';
/**
 * 성인 콘텐츠: 0 없음 · 1 적게(기본, 자동: 처음엔 가끔 약 8%, 반응을 보이면 늘리고 지나치면 줄인다) · 3 보통(최대 90%)
 * (2 는 예전 '많이' — 화면에서는 '보통'으로 보인다)
 */
export const ADULT_LABEL = ['없음', '적게', '보통', '보통'] as const;
const KO_SOURCES: Source[] = [
  { id: 'feed:' + KO_HOT, kind: 'feed', label: '한국어 인기', weight: 3, uri: KO_HOT },
  { id: 'feed:' + KO_NEW, kind: 'feed', label: '한국어 최신', weight: 2, uri: KO_NEW },
];

export const DEFAULT_SETTINGS: AlgoSettings = {
  sources: [
    { id: 'follow', kind: 'follow', label: '팔로우', weight: 4 },
    ...KO_SOURCES,
    { id: 'discover', kind: 'discover', label: 'Discover', weight: 1 },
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
  learnPower: 100,
  lang: 'koFirst',
  koBoost: 250,
  foreignMult: 30,
  filterRaw: true,
  likeWords: [],
  lessWords: [],
  spam: true,
  authorGap: 3,
  ver: 3,
};

const KEY = 'mx-bsky:algo';

function load(): AlgoSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<AlgoSettings> | null;
    if (!v) return DEFAULT_SETTINGS;
    const out: AlgoSettings = { ...DEFAULT_SETTINGS, ...v, sources: Array.isArray(v.sources) && v.sources.length ? v.sources : DEFAULT_SETTINGS.sources };
    // v2: 새 계정에 한국어 일반 글이 모자라 성인 글이 몰리던 문제 → 한국어 피드 소스 추가, Discover 비중 낮춤, 성인 '자동'
    if ((v.ver ?? 1) < 2) {
      out.sources = [...out.sources.map((x) => (x.kind === 'discover' ? { ...x, weight: Math.min(x.weight, 1) } : x)), ...KO_SOURCES.filter((k) => !out.sources.some((x) => x.id === k.id))];
      if (out.adult > 1) out.adult = 1;
      out.ver = 2;
    }
    // v3: 성인 단계를 없음 · 적게(기본) · 보통 셋으로 — 기본은 '적게'
    if ((out.ver ?? 1) < 3) {
      out.adult = out.adult === 0 ? 0 : 1;
      out.ver = 3;
    }
    return out;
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
