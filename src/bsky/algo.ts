/**
 * 맞춤 피드 알고리즘 (순수 함수 — algo.test.ts)
 *
 * 1. 소스마다 글을 받아 후보(Cand)로 만든다. 소스가 준 순서 = rank (Discover 등은 Bluesky 자체 순위)
 * 2. 소스 안에서 점수: Bluesky 순위(keepOrder %)와 우리 점수(인기 ÷ 시간^중력)를 섞고
 *    팔로우 · 성인 라벨 · 좋아한 작성자/태그 가산을 곱한다. 성인 '빼기'면 0 → 제외
 * 3. 소스 비중대로 번갈아 뽑는다 (stride scheduling) — 같은 글 중복, 같은 작성자 연속을 피한다
 */
import type { AppBskyFeedDefs } from '@atproto/api';
import { ADULT_MULT, type AlgoSettings, type Word } from './settings';

export type FeedItem = AppBskyFeedDefs.FeedViewPost;
export type PostView = AppBskyFeedDefs.PostView;

export interface Cand {
  /** 중복 판정 (같은 글의 리포스트도 하나로) */
  key: string;
  src: string;
  rank: number;
  item: FeedItem;
  author: string;
  adult: boolean;
  followed: boolean;
  at: number;
  eng: number;
  tags: string[];
  /** 본문에서 뽑은 단어 (학습 · 키워드) */
  words: string[];
  /** 본문 전체 (소문자, 키워드 찾기) */
  text: string;
  lang: Lang;
  score: number;
}
export type Lang = 'ko' | 'other' | 'none';

// ---------------------------------------------------------------- 언어 · 단어 · 스팸

const HANGUL = /[\uac00-\ud7a3]/;

/** 글 언어: 작성자가 고른 langs 우선, 없으면 한글이 있는지로 */
export function langOf(post: PostView): Lang {
  const rec = post.record as { langs?: string[]; text?: string };
  if (rec.langs?.length) return rec.langs.some((l) => l.toLowerCase().startsWith('ko')) ? 'ko' : HANGUL.test(rec.text ?? '') ? 'ko' : 'other';
  const t = rec.text ?? '';
  if (!t.trim()) return 'none';
  return HANGUL.test(t) ? 'ko' : 'other';
}

const PARTICLES = ['에서부터', '으로부터', '이에요', '입니다', '에서는', '에게서', '한테서', '까지', '부터', '에서', '으로', '에게', '한테', '처럼', '보다', '이랑', '하고', '이다', '예요', '은', '는', '이', '가', '을', '를', '의', '에', '로', '와', '과', '도', '만', '랑', '요'];
const STOP = new Set(
  '그리고 그런데 하지만 그래서 그냥 진짜 정말 너무 오늘 내일 어제 지금 이거 그거 저거 이건 그건 우리 저는 나는 내가 제가 있는 없는 하는 했다 한다 합니다 있다 없다 같은 같이 이런 그런 저런 the and for that this with you are was have from not but they your just all can what when about'.split(' '),
);

/** 본문 → 단어 (소문자, 조사 떼기, 두 글자 이상, 흔한 말 · 주소 · 숫자 빼기) */
export function wordsOf(text: string): string[] {
  const out: string[] = [];
  for (let raw of text.toLowerCase().replace(/https?:\/\/\S+/g, ' ').split(/[^0-9a-z\uac00-\ud7a3]+/)) {
    if (!raw || /^\d+$/.test(raw)) continue;
    if (HANGUL.test(raw))
      for (const p of PARTICLES)
        if (raw.length - p.length >= 2 && raw.endsWith(p)) {
          raw = raw.slice(0, -p.length);
          break;
        }
    if (raw.length < 2 || STOP.has(raw)) continue;
    out.push(raw);
  }
  return out;
}

function linksOf(post: PostView) {
  const rec = post.record as { text?: string; facets?: { features: { $type: string; uri?: string }[] }[] };
  let n = 0;
  for (const f of rec.facets ?? []) for (const x of f.features) if (x.uri) n++;
  const embed = post.embed as { $type?: string; media?: { $type?: string } } | undefined;
  if (embed?.$type?.includes('external') || embed?.media?.$type?.includes('external')) n++;
  if (!n) n = (rec.text?.match(/https?:\/\/|www\./g) ?? []).length;
  return n;
}

/** 링크 + 키워드 도배 = 스팸 (태그 잔뜩, 같은 단어 반복, 짧은 글에 태그만) */
export function isSpam(post: PostView): boolean {
  const links = linksOf(post);
  if (!links) return false;
  const text = (post.record as { text?: string }).text ?? '';
  const hashes = new Set([...tagsOf(post), ...(text.match(/#[^\s#]+/g) ?? []).map((t) => t.slice(1).toLowerCase())]).size;
  const words = wordsOf(text);
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  const maxRepeat = Math.max(0, ...counts.values());
  const unique = words.length ? counts.size / words.length : 1;
  if (hashes >= 6) return true;
  if (links >= 3 && hashes >= 3) return true;
  if (hashes >= 4 && text.replace(/#[^\s#]+/g, '').trim().length < 40) return true;
  if (maxRepeat >= 4 && words.length >= 8) return true;
  if (words.length >= 12 && unique < 0.45) return true;
  return false;
}

/** 키워드 목록과 글의 겹침: 가장 센 것의 세기 (0 = 없음) */
export function wordHit(c: Pick<Cand, 'text' | 'tags'>, list: Word[]): number {
  let best = 0;
  for (const { w, n } of list) if (w && (c.tags.includes(w) || c.text.includes(w))) best = Math.max(best, n);
  return best;
}

const ADULT = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);

export function isAdult(post: PostView): boolean {
  if (post.labels?.some((l) => ADULT.has(l.val) && !l.neg)) return true;
  const self = (post.record as { labels?: { values?: { val: string }[] } }).labels?.values;
  return !!self?.some((v) => ADULT.has(v.val));
}

export function tagsOf(post: PostView): string[] {
  const rec = post.record as { tags?: string[]; facets?: { features: { $type: string; tag?: string }[] }[] };
  const out = new Set<string>();
  for (const t of rec.tags ?? []) out.add(t.toLowerCase());
  for (const f of rec.facets ?? []) for (const x of f.features) if (x.tag) out.add(x.tag.toLowerCase());
  return [...out];
}

export function engagement(post: PostView) {
  return (post.likeCount ?? 0) + 2 * (post.repostCount ?? 0) + 1.5 * (post.replyCount ?? 0) + (post.quoteCount ?? 0);
}

export function toCand(item: FeedItem, src: string, rank: number): Cand {
  const p = item.post;
  const created = Date.parse((p.record as { createdAt?: string }).createdAt ?? p.indexedAt);
  const at = Math.min(Number.isFinite(created) ? created : Date.parse(p.indexedAt), Date.parse(p.indexedAt) || Infinity);
  return {
    key: p.uri,
    src,
    rank,
    item,
    author: p.author.did,
    adult: isAdult(p),
    followed: !!p.author.viewer?.following,
    at: Number.isFinite(at) ? at : Date.now(),
    eng: engagement(p),
    tags: tagsOf(p),
    words: [...new Set(wordsOf((p.record as { text?: string }).text ?? ''))].slice(0, 24),
    text: (((p.record as { text?: string }).text ?? '') + ' ' + ((p.embed as { external?: { title?: string } } | undefined)?.external?.title ?? '')).toLowerCase(),
    lang: langOf(p),
    score: 0,
  };
}

/** 시간 중력: 최신 위주일수록 오래된 글이 빨리 가라앉는다 (0.5–2.0) */
export const gravityOf = (freshness: number) => 0.5 + 1.5 * (Math.min(100, Math.max(0, freshness)) / 100);

/** 우리 점수 (정규화 전) */
export function rawScore(c: Pick<Cand, 'eng' | 'at'>, freshness: number, now: number) {
  const ageH = Math.max(0, (now - c.at) / 3_600_000);
  return (Math.log1p(c.eng) + 1) / Math.pow(ageH + 2, gravityOf(freshness));
}

/** 학습 점수: 좋아한 작성자 · 태그 · 단어는 +, 관심 없음은 − */
export type Affinity = (author: string, tags: string[], words: string[]) => number;

/** 무조건 빼는 글: 성인 '빼기' · 한국어만 모드의 외국어 · 덜 보기 키워드 '빼기' */
export function excluded(c: Cand, s: AlgoSettings): boolean {
  if (c.adult && ADULT_MULT[s.adult] === 0) return true;
  if (s.lang === 'ko' && c.lang === 'other') return true;
  if (wordHit(c, s.lessWords) >= 5) return true;
  return false;
}

/** 언어 · 관심/덜 보기 키워드 배수 (원본 탭에도 쓰는 부분) */
export function tasteMult(c: Cand, s: AlgoSettings): number {
  let m = 1;
  if (s.lang === 'koFirst') m *= c.lang === 'ko' ? s.koBoost / 100 : c.lang === 'other' ? s.foreignMult / 100 : 1;
  const like = wordHit(c, s.likeWords);
  if (like) m *= 1 + like * 0.5;
  const less = wordHit(c, s.lessWords);
  if (less) m *= Math.max(0.05, 1 - less * 0.22);
  return m;
}

/** 한 소스 안의 후보에 점수를 매기고 높은 순으로 */
export function rankBucket(cands: Cand[], s: AlgoSettings, aff: Affinity, now: number, adultInterest = 0): Cand[] {
  const keep = cands.filter((c) => !excluded(c, s));
  const raws = keep.map((c) => rawScore(c, s.freshness, now));
  const max = Math.max(1e-9, ...raws);
  const k = Math.min(100, Math.max(0, s.keepOrder)) / 100;
  const power = (s.learnPower ?? 100) / 100;
  const out = keep.map((c, i) => {
    // 자동: 관심도만큼 성인 글 점수를 올린다 (0 → ×1, 1 → ×2.5)
    const adultMult = c.adult ? (s.adult === 1 ? 1 + 1.5 * adultInterest : ADULT_MULT[s.adult]) : 1;
    const orig = 1 / (1 + c.rank / 15);
    const blended = k * orig + (1 - k) * (raws[i] / max);
    const follow = c.followed ? 1 + s.followBoost / 100 : 1;
    const learned = s.learn ? Math.min(3, Math.max(0.08, 1 + aff(c.author, c.tags, c.words) * power)) : 1;
    return { ...c, score: blended * follow * adultMult * learned * tasteMult(c, s) };
  });
  return out.sort((a, b) => b.score - a.score);
}

export interface MixState {
  pass: Record<string, number>;
  used: Set<string>;
  recent: string[];
  /** 지금까지 내보낸 글 · 그중 성인 글 (비율 상한용) */
  total: number;
  adult: number;
}
export const newMix = (): MixState => ({ pass: {}, used: new Set(), recent: [], total: 0, adult: 0 });

/**
 * 성인 글 비율 상한
 *   빼기 0 · 자동: 관심도 0 → 8%, 관심도 1 → 80% (반응 없이 지나치거나 관심 없음이 쌓이면 3%까지) · 많이 50% · 아주 많이 90%
 */
export function adultCap(level: number, interest: number, coldness = 0): number {
  if (level <= 0) return 0;
  if (level === 2) return 0.5;
  if (level >= 3) return 0.9;
  return Math.max(0.03, Math.min(0.8, 0.08 + 0.72 * interest - 0.05 * Math.min(1, coldness)));
}

/**
 * 비중대로 번갈아 n개 뽑기. buckets 는 높은 점수 순이고, 뽑힌 것은 앞에서 빠진다(제자리 수정).
 * 같은 작성자는 최근 authorGap 개 안에 다시 나오지 않게 (앞쪽 6개 안에서 대신할 글을 찾는다).
 * 성인 글은 지금까지 비율이 adultCap 을 넘지 않을 때만 (넘으면 그 소스에서 다른 글, 없으면 다른 소스).
 */
export function mixTake(st: MixState, buckets: Record<string, Cand[]>, weights: Record<string, number>, n: number, authorGap = 3, adultCapRatio = 1): Cand[] {
  const out: Cand[] = [];
  st.total ??= 0;
  st.adult ??= 0;
  const live = () => Object.keys(buckets).filter((id) => (weights[id] ?? 0) > 0 && buckets[id].some((c) => !st.used.has(c.key)));
  // 새로 들어온 소스는 지금 가장 앞선 소스와 같은 출발선에서
  const passes = Object.values(st.pass);
  const floor = passes.length ? Math.min(...passes) : 0;
  for (const id of Object.keys(buckets)) if (st.pass[id] === undefined) st.pass[id] = floor;
  while (out.length < n) {
    const ids = live();
    if (!ids.length) break;
    ids.sort((a, b) => st.pass[a] - st.pass[b] || weights[b] - weights[a] || (a < b ? -1 : 1));
    const adultOk = adultCapRatio >= 1 || (st.adult + 1) / (st.total + 1) <= adultCapRatio;
    const recent = st.recent.slice(-authorGap);
    let chosen: { id: string; i: number } | null = null;
    for (const id of ids) {
      const b = buckets[id];
      while (b.length && st.used.has(b[0].key)) b.shift();
      const ok = (c: Cand) => !st.used.has(c.key) && (adultOk || !c.adult);
      let i = b.slice(0, 6).findIndex((c) => ok(c) && !recent.includes(c.author));
      if (i < 0) i = b.findIndex(ok);
      if (i >= 0) {
        chosen = { id, i };
        break;
      }
      // 이 소스엔 성인 글만 남음 → 다음 소스 차례로 (출발선은 그대로)
    }
    if (!chosen) break;
    const [c] = buckets[chosen.id].splice(chosen.i, 1);
    st.used.add(c.key);
    st.recent.push(c.author);
    if (st.recent.length > 20) st.recent.shift();
    st.pass[chosen.id] += 1 / weights[chosen.id];
    st.total++;
    if (c.adult) st.adult++;
    out.push(c);
  }
  return out;
}

/** 답글 표시 규칙: none = 답글 빼기 · follow = 팔로우한 사람(또는 자기 글)에게 단 답글만 · all = 모두 */
export function replyAllowed(item: FeedItem, mode: 'none' | 'follow' | 'all'): boolean {
  const isReply = !!(item.post.record as { reply?: unknown }).reply;
  if (!isReply || mode === 'all') return true;
  if (mode === 'none') return false;
  const parent = item.reply?.parent as { author?: { did: string; viewer?: { following?: string } } } | undefined;
  if (!parent?.author) return false;
  return parent.author.did === item.post.author.did || !!parent.author.viewer?.following;
}
