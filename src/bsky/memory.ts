/**
 * 이 기기에만 남는 피드 기억
 *  - 본 글 (최근 3000개) — '본 글 숨기기'
 *  - 좋아한 작성자 · 태그 점수 — 좋아요/리포스트/글 열기로 쌓이고 하루 3%씩 옅어진다
 */
import { createStore } from '../lib/store';

const SEEN_KEY = 'mx-bsky:seen';
const AFF_KEY = 'mx-bsky:aff';
const SEEN_MAX = 3000;
const DAY = 86_400_000;
const DECAY = 0.97;

let seenList: string[] = [];
let seen = new Set<string>();
try {
  seenList = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
  seen = new Set(seenList);
} catch {
  /* 새로 시작 */
}
let seenTimer: ReturnType<typeof setTimeout> | undefined;

export const isSeen = (uri: string) => seen.has(uri);
/** 처음 본 글이면 true */
export function markSeen(uri: string): boolean {
  if (seen.has(uri)) return false;
  seen.add(uri);
  seenList.push(uri);
  if (seenList.length > SEEN_MAX) seen.delete(seenList.shift()!);
  clearTimeout(seenTimer);
  seenTimer = setTimeout(() => localStorage.setItem(SEEN_KEY, JSON.stringify(seenList)), 1500);
  return true;
}
export function clearSeen() {
  seen.clear();
  seenList = [];
  localStorage.removeItem(SEEN_KEY);
}

interface Aff {
  at: number;
  a: Record<string, number>;
  t: Record<string, number>;
  /** 본문 단어 */
  w?: Record<string, number>;
}
function loadAff(): Aff {
  try {
    const v = JSON.parse(localStorage.getItem(AFF_KEY) || 'null') as Aff | null;
    if (v && v.a && v.t) return { ...v, w: v.w ?? {} };
  } catch {
    /* */
  }
  return { at: Date.now(), a: {}, t: {}, w: {} };
}
let aff = loadAff();
const W = () => (aff.w ??= {});

function decay() {
  const days = Math.floor((Date.now() - aff.at) / DAY);
  if (days < 1) return;
  const f = Math.pow(DECAY, days);
  for (const m of [aff.a, aff.t, W()]) for (const k of Object.keys(m)) if (Math.abs((m[k] *= f)) < 0.05) delete m[k];
  aff.at += days * DAY;
}
const save = () => localStorage.setItem(AFF_KEY, JSON.stringify(aff));

/**
 * 행동 기록 (w = 세기, 취소·싫음은 음수)
 *   좋아요 1 · 리포스트 1.5 · 저장 2 · 글 열기 0.3 · 프로필 0.5 · 관심 없음 −3 · 계정 덜 보기 −8
 * 작성자 전부, 태그 절반, 본문 단어 0.3배. 점수는 −12 ~ 30 사이.
 */
export function learn(author: string, tags: string[], w: number, words: string[] = []) {
  decay();
  const add = (m: Record<string, number>, k: string, v: number) => {
    const n = Math.min(30, Math.max(-12, (m[k] ?? 0) + v));
    if (Math.abs(n) < 0.05) delete m[k];
    else m[k] = n;
  };
  if (author) add(aff.a, author, w);
  for (const t of tags) add(aff.t, t, w * 0.5);
  for (const x of words.slice(0, 16)) add(W(), x, w * 0.3);
  save();
}

/** 가산치: 작성자 10점 = 1, 태그 20점 = 1, 단어는 평균. 음수면 깎인다 */
export function affinity(author: string, tags: string[], words: string[] = []) {
  const a = (aff.a[author] ?? 0) / 10;
  const t = tags.reduce((s, x) => s + (aff.t[x] ?? 0), 0) / 20;
  const ws = W();
  const hits = words.map((x) => ws[x] ?? 0).filter((v) => v !== 0);
  const wv = hits.length ? hits.reduce((s, v) => s + v, 0) / Math.max(3, hits.length) / 6 : 0;
  return a + t + wv;
}

/** 학습된 단어 (설정 화면: 위 · 아래 n개) */
export function learnedWords(n: number): { w: string; v: number }[] {
  decay();
  return Object.entries(W())
    .map(([w, v]) => ({ w, v }))
    .sort((x, y) => Math.abs(y.v) - Math.abs(x.v))
    .slice(0, n);
}
export function forgetWord(w: string) {
  delete W()[w];
  save();
}

/** 가장 좋아한 작성자 n명 ('좋아한 작성자' 소스) */
export function topAuthors(n: number): string[] {
  decay();
  return Object.entries(aff.a)
    .filter(([, v]) => v > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, n)
    .map(([k]) => k);
}

export function resetLearning() {
  aff = { at: Date.now(), a: {}, t: {}, w: {} };
  save();
  resetAdult();
}

// ---------------------------------------------------------------- 관심 없음 · 계정 덜 보기


const DIS_KEY = 'mx-bsky:dismissed';
const LESS_KEY = 'mx-bsky:less';
function loadJson<T>(k: string, d: T): T {
  try {
    return (JSON.parse(localStorage.getItem(k) || 'null') as T) ?? d;
  } catch {
    return d;
  }
}
/** 관심 없음으로 접은 글 (uri → 접은 시각) */
export const dismissed = createStore<Record<string, number>>(loadJson(DIS_KEY, {}));
dismissed.subscribe(() => {
  const all = Object.entries(dismissed.get())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2000);
  localStorage.setItem(DIS_KEY, JSON.stringify(Object.fromEntries(all)));
});
/** 덜 보기로 고른 계정 (did → 이름) */
export const lessAuthors = createStore<Record<string, string>>(loadJson(LESS_KEY, {}));
lessAuthors.subscribe(() => localStorage.setItem(LESS_KEY, JSON.stringify(lessAuthors.get())));

/** 이번에 뮤트 · 차단한 계정 (did → '뮤트함' 등) — 이미 받은 글을 바로 접는다 */
export const silenced = createStore<Record<string, string>>({});

// ---------------------------------------------------------------- 성인 글 관심도 ('자동' 모드)

/**
 * 성인 라벨 글에 대한 반응을 센다 (하루 5%씩 옅어짐).
 *   pos: 좋아요 1 · 리포스트 1.5 · 저장 2 · 글 열기 0.4 · 사진/영상 크게 보기 0.5
 *   neg: 관심 없음 2 · 좋아요 취소 1 · 그냥 지나침(본 글) 0.1
 * 관심도 = pos / (pos + neg + 4)  → 0 에서 시작, 반응할수록 1 에 가까워진다 (좋아요 1번 ≈ 0.2 · 3번 ≈ 0.43 · 8번 ≈ 0.67).
 */
const ADULT_KEY = 'mx-bsky:adult';
interface AdultStat {
  pos: number;
  neg: number;
  at: number;
}
let adult: AdultStat = loadJson(ADULT_KEY, { pos: 0, neg: 0, at: Date.now() });
export const adultTick = createStore(0);
function adultDecay() {
  const days = Math.floor((Date.now() - adult.at) / DAY);
  if (days < 1) return;
  const f = Math.pow(0.95, days);
  adult = { pos: adult.pos * f, neg: adult.neg * f, at: adult.at + days * DAY };
}
const ADULT_W = { like: 1, repost: 1.5, save: 2, open: 0.4, view: 0.5, dismiss: -2, unlike: -1, seen: -0.1 } as const;
export type AdultEvent = keyof typeof ADULT_W;
export function adultSignal(e: AdultEvent) {
  adultDecay();
  const w = ADULT_W[e];
  if (w > 0) adult.pos += w;
  else adult.neg += -w;
  localStorage.setItem(ADULT_KEY, JSON.stringify(adult));
  adultTick.set((n) => n + 1);
}
export function adultInterest(): number {
  adultDecay();
  return adult.pos / (adult.pos + adult.neg + 4);
}
/** 반응 없이 지나치거나 싫어한 정도 (0–1): 쌓이면 시작 비율 8% 를 3% 까지 낮춘다 */
export function adultColdness(): number {
  adultDecay();
  return Math.min(1, adult.neg / 5);
}
export function resetAdult() {
  adult = { pos: 0, neg: 0, at: Date.now() };
  localStorage.setItem(ADULT_KEY, JSON.stringify(adult));
  adultTick.set((n) => n + 1);
}
