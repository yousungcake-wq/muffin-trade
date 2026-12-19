/**
 * 이 기기에만 남는 피드 기억
 *  - 본 글 (최근 3000개) — '본 글 숨기기'
 *  - 좋아한 작성자 · 태그 점수 — 좋아요/리포스트/글 열기로 쌓이고 하루 3%씩 옅어진다
 */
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
export function markSeen(uri: string) {
  if (seen.has(uri)) return;
  seen.add(uri);
  seenList.push(uri);
  if (seenList.length > SEEN_MAX) seen.delete(seenList.shift()!);
  clearTimeout(seenTimer);
  seenTimer = setTimeout(() => localStorage.setItem(SEEN_KEY, JSON.stringify(seenList)), 1500);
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
}
function loadAff(): Aff {
  try {
    const v = JSON.parse(localStorage.getItem(AFF_KEY) || 'null') as Aff | null;
    if (v && v.a && v.t) return v;
  } catch {
    /* */
  }
  return { at: Date.now(), a: {}, t: {} };
}
let aff = loadAff();

function decay() {
  const days = Math.floor((Date.now() - aff.at) / DAY);
  if (days < 1) return;
  const f = Math.pow(DECAY, days);
  for (const m of [aff.a, aff.t]) for (const k of Object.keys(m)) if ((m[k] *= f) < 0.05) delete m[k];
  aff.at += days * DAY;
}
const save = () => localStorage.setItem(AFF_KEY, JSON.stringify(aff));

/** 행동 기록: like 1 · repost 1.5 · open 0.3 · profile 0.5 (취소하면 음수) */
export function learn(author: string, tags: string[], w: number) {
  decay();
  aff.a[author] = Math.max(0, (aff.a[author] ?? 0) + w);
  for (const t of tags) aff.t[t] = Math.max(0, (aff.t[t] ?? 0) + w * 0.5);
  save();
}

/** 0–1 근처의 가산치 (작성자 점수 10 = 1, 태그는 그 절반 비중) */
export function affinity(author: string, tags: string[]) {
  const a = (aff.a[author] ?? 0) / 10;
  const t = tags.reduce((s, x) => s + (aff.t[x] ?? 0), 0) / 20;
  return a + t;
}

/** 가장 좋아한 작성자 n명 ('좋아한 작성자' 소스) */
export function topAuthors(n: number): string[] {
  decay();
  return Object.entries(aff.a)
    .sort((x, y) => y[1] - x[1])
    .slice(0, n)
    .map(([k]) => k);
}

export function resetLearning() {
  aff = { at: Date.now(), a: {}, t: {} };
  save();
}
