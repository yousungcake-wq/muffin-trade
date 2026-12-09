/**
 * 유물(Relic) 도감 — MuffinX 오리지널. 이름·그림 모두 자체 제작.
 * 유물 하나 = 종류 × 모델(재질) × 배경 × 문양. 속성마다 발행 가중치 w 가 있고,
 * 네 속성을 곱한 조합 확률로 '무드'(종합 희귀도)가 정해진다.
 * 서버(발행)와 화면(표시)이 같이 쓰므로 여기 값이 원본이다.
 *
 * ── 새 종류 · 재질 · 배경 · 문양을 넣을 때 ──
 * - 저장된 유물은 각 목록의 '번호'를 기억한다. 반드시 목록 **끝에** 추가하고, 순서를 바꾸거나 지우지 말 것.
 * - 가중치 w 는 같은 목록 안에서의 상대값이다 (합이 1000 일 필요 없음). 확률 % 는 자동 계산.
 * - 종류를 넣으면 RelicArt.tsx 의 ART 에 같은 key 로 그림을 추가 (없으면 기본 그림).
 * - 재질을 넣으면 도감 완성 조건(종류마다 재질 전부)이 자동으로 늘어난다.
 * - 무드 확률 · 속성 등급 · 희귀한 순 정렬은 모두 가중치에서 자동으로 다시 계산된다.
 */

export const RELIC_PRICE = 400;
/** 하루(KST 자정 기준) 전체 발행 수 */
export const RELIC_DAILY = 20;
/** 한 사람이 하루에 뽑을 수 있는 수 */
export const RELIC_PER_USER = 4;
/** 못 뽑힌 수량은 시스템이 뽑아 이 범위의 무작위 가격으로 거래소에 올린다 */
export const RELIC_SYS_MIN = 400;
export const RELIC_SYS_MAX = 1000;
/** 판매 대금에서 떼는 수수료 */
export const RELIC_FEE = 0.25;
export const RELIC_PRICE_MIN = 1;
export const RELIC_PRICE_MAX = 1_000_000;
/** 거래소에서 산 유물은 이 시간 동안 다시 팔 수 없다 */
export const RELIC_RESALE_LOCK = 24 * 3600_000;
/** 갈아버리기: 이만큼 갈면 무료 뽑기 1번 (하루 20개 · 1인 4개와 별개) */
export const RELIC_GRIND = 5;
/** 계정에 진열하는 칸 */
export const SHOWCASE = 6;
/** 시스템 판매자 이름 */
export const SYSTEM_SELLER = '@muffinx';

export interface RelicType {
  /** 그림(ART) 을 찾는 키. 바꾸지 말 것 */
  key: string;
  name: string;
  en: string;
  /** 한 줄 소개 */
  lore: string;
  /** 발행 가중치 (같은 목록 안에서 상대값) */
  w: number;
}

export const TYPES: RelicType[] = [
  { key: 'core', name: '엠버 코어', en: 'Ember Core', lore: '식지 않는 불씨를 가둔 결정', w: 100 },
  { key: 'crown', name: '머핀 왕관', en: 'Muffin Crown', lore: '첫 번째 제빵왕이 썼다는 왕관', w: 100 },
  { key: 'lantern', name: '달빛 등불', en: 'Moon Lantern', lore: '보름달 한 조각이 들어 있다', w: 100 },
  { key: 'candle', name: '유령 촛불', en: 'Ghost Candle', lore: '켜면 아무도 없는 방에서 발소리가 난다', w: 100 },
  { key: 'muffin', name: '황금 머핀', en: 'Golden Muffin', lore: '먹을 수는 없지만 다들 갖고 싶어 한다', w: 100 },
  { key: 'heart', name: '태엽 심장', en: 'Clockwork Heart', lore: '하루에 한 번만 감아 주면 영원히 뛴다', w: 100 },
  { key: 'dice', name: '해골 주사위', en: 'Skull Dice', lore: '절대 같은 눈이 두 번 나오지 않는다', w: 100 },
  { key: 'jar', name: '폭풍 병', en: 'Storm Jar', lore: '병 속에서 작은 번개가 친다', w: 100 },
  { key: 'compass', name: '별자리 나침반', en: 'Star Compass', lore: '북쪽이 아니라 원하는 것을 가리킨다', w: 100 },
  { key: 'egg', name: '용의 알', en: 'Dragon Egg', lore: '가끔 안에서 두드리는 소리가 난다', w: 100 },
  { key: 'mirror', name: '저주 거울', en: 'Cursed Mirror', lore: '비친 얼굴이 한 박자 늦게 웃는다', w: 100 },
  { key: 'quill', name: '불사조 깃펜', en: 'Phoenix Quill', lore: '쓴 글씨가 다 타고 나면 진실만 남는다', w: 100 },
  { key: 'orb', name: '은하 구슬', en: 'Galaxy Orb', lore: '손바닥만 한 밤하늘', w: 100 },
  { key: 'seal', name: '사자 인장', en: 'Lion Seal', lore: '찍는 순간 약속은 깨지지 않는다', w: 100 },
];

export interface Material {
  name: string;
  /** 발행 가중치 (‰) */
  w: number;
  /** 본체 · 밝은 면 · 어두운 면 · 장식 · 빛 */
  c: [string, string, string, string, string];
  /** 반투명 (수정) */
  glass?: boolean;
  /** 색이 흐르는 특수 재질 */
  flow?: boolean;
  /** 반짝이 */
  shine?: boolean;
}

/** 모델 = 재질. 도감은 종류마다 재질을 모두 모으면 완성 */
export const MATERIALS: Material[] = [
  { name: '청동', w: 250, c: ['#b4773c', '#e2a865', '#6e4220', '#f3d19b', '#ffb46a'] },
  { name: '은', w: 250, c: ['#aeb6c2', '#eef2f7', '#5e6672', '#ffffff', '#cfe3ff'] },
  { name: '비취', w: 240, c: ['#2fae7d', '#7de8bb', '#0f5a3f', '#d8ffe9', '#6dffc4'] },
  { name: '황금', w: 140, c: ['#e7b628', '#fff09a', '#94650b', '#fffbe0', '#ffd84a'] },
  { name: '루비', w: 70, c: ['#d81f4c', '#ff7c99', '#7a0a26', '#ffd6df', '#ff4d7a'], shine: true },
  { name: '흑요석', w: 25, c: ['#26232f', '#5b5570', '#0b0a10', '#b49cff', '#8a6bff'], shine: true },
  { name: '수정', w: 15, c: ['#9fe6ff', '#ffffff', '#4aa6d8', '#ffffff', '#bff1ff'], glass: true, shine: true },
  { name: '공허', w: 10, c: ['#7b2cff', '#ff5fd2', '#1a0640', '#5ff6ff', '#c77dff'], flow: true, shine: true },
];

export interface Tier {
  key: string;
  name: string;
  /** 테두리 · 빛 · 글자 색 */
  color: string;
}

/**
 * 희귀도 단계. 무드(유물 전체)와 속성 하나하나(모델 · 배경 · 문양)에 같이 쓴다.
 * '그 값보다 드물거나 같은 것이 나올 확률(누적 %)'이 TIER_CUT 안에 들면 그 단계:
 * 신화 ≤1% · 전설 ≤5% · 영웅 ≤12% · 희귀 ≤26% · 고급 ≤50% · 일반 나머지.
 */
export const TIERS: Tier[] = [
  { key: 'common', name: '일반', color: '#9aa3ad' },
  { key: 'uncommon', name: '고급', color: '#4cd68f' },
  { key: 'rare', name: '희귀', color: '#4aa8ff' },
  { key: 'epic', name: '영웅', color: '#c46bff' },
  { key: 'legend', name: '전설', color: '#ffb02e' },
  { key: 'myth', name: '신화', color: '#ff4d7a' },
];
/** TIERS[1..] 의 누적 확률 상한 (%) */
export const TIER_CUT = [50, 26, 12, 5, 1];
export const tierOfCum = (cum: number) => {
  let t = 0;
  for (let i = 0; i < TIER_CUT.length; i++) if (cum <= TIER_CUT[i] + 1e-9) t = i + 1;
  return t;
};

export interface Backdrop {
  name: string;
  w: number;
  /** 가운데 · 바깥 */
  c: [string, string];
  /** 빛이 흐르는 배경 */
  aurora?: boolean;
}

export const BACKDROPS: Backdrop[] = [
  { name: '밤하늘', w: 110, c: ['#2c3e66', '#111a30'] },
  { name: '숲', w: 100, c: ['#2f6b4a', '#112a1d'] },
  { name: '모래', w: 95, c: ['#b89463', '#5b4426'] },
  { name: '잿빛', w: 90, c: ['#6d7480', '#2a2e35'] },
  { name: '바다', w: 85, c: ['#1f78a8', '#0b2c47'] },
  { name: '자두', w: 75, c: ['#7a3a7a', '#2e1230'] },
  { name: '벽돌', w: 70, c: ['#a6503a', '#40180f'] },
  { name: '올리브', w: 60, c: ['#7f8a3a', '#2f3412'] },
  { name: '라벤더', w: 55, c: ['#9a86d8', '#3a2f66'] },
  { name: '민트', w: 50, c: ['#5fd1b6', '#165447'] },
  { name: '산호', w: 45, c: ['#ff8a72', '#7a2b1e'] },
  { name: '레몬', w: 40, c: ['#f2d14a', '#6b5810'] },
  { name: '체리', w: 35, c: ['#e8365d', '#5a0b1d'] },
  { name: '얼음', w: 30, c: ['#bfe9ff', '#3a7ea6'] },
  { name: '심연', w: 22, c: ['#1b1f3a', '#020309'] },
  { name: '장미금', w: 15, c: ['#f7b6a3', '#8a4a3a'] },
  { name: '독', w: 10, c: ['#9cff4a', '#1f4a06'] },
  { name: '용암', w: 8, c: ['#ff6a1f', '#3a0800'] },
  { name: '은하수', w: 3, c: ['#5b3cc4', '#0a0420'], aurora: true },
  { name: '황금 오로라', w: 2, c: ['#ffd84a', '#5a3a00'], aurora: true },
];

export interface Symbol_ {
  name: string;
  w: number;
  /** 24×24 기준 SVG path */
  d: string;
}

export const SYMBOLS: Symbol_[] = [
  { name: '점', w: 95, d: 'M12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6z' },
  { name: '별', w: 90, d: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z' },
  { name: '하트', w: 80, d: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z' },
  { name: '달', w: 75, d: 'M15 3a8 8 0 1 0 6 13A7 7 0 0 1 15 3z' },
  { name: '다이아', w: 70, d: 'M12 2l7 10-7 10-7-10z' },
  { name: '번개', w: 60, d: 'M13 2L5 13h6l-1 9 8-11h-6z' },
  { name: '물방울', w: 55, d: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z' },
  { name: '클로버', w: 50, d: 'M12 11a4 4 0 1 1 0-8a4 4 0 1 1 0 8zM12 11a4 4 0 1 1-8 0a4 4 0 1 1 8 0zM12 11a4 4 0 1 1 8 0a4 4 0 1 1-8 0zM11 11h2v10h-2z' },
  { name: '삼각', w: 46, d: 'M12 4l8 15H4z' },
  { name: '나선', w: 42, d: 'M12 12m-2 0a2 2 0 1 0 4 0a4 4 0 1 0-8 0a6 6 0 1 0 12 0a8 8 0 0 0-8-8v2a6 6 0 0 1 6 6a4 4 0 1 1-8 0a2 2 0 1 1 4 0z' },
  { name: '불꽃', w: 40, d: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4 1-7 1-9z' },
  { name: '눈송이', w: 36, d: 'M11 2h2v20h-2zM2 11h20v2H2zM5 4.6l1.4-1.4 12.8 12.8-1.4 1.4zM4.6 17.6L17.6 4.6 19 6 6 19z' },
  { name: '열쇠', w: 32, d: 'M8 4a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM12 9h10v3h-2v3h-3v-3h-5z' },
  { name: '해골', w: 30, d: 'M12 3a8 8 0 0 0-8 8c0 3 2 5 3 5v3h10v-3c1 0 3-2 3-5a8 8 0 0 0-8-8zM9 10a2 2 0 1 1 0 4a2 2 0 1 1 0-4zM15 10a2 2 0 1 1 0 4a2 2 0 1 1 0-4z' },
  { name: '왕관', w: 28, d: 'M3 18l2-11 5 5 2-7 2 7 5-5 2 11z' },
  { name: '눈', w: 25, d: 'M12 6c5 0 9 6 9 6s-4 6-9 6-9-6-9-6 4-6 9-6zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z' },
  { name: '닻', w: 22, d: 'M11 2h2v3h3v2h-3v11a5 5 0 0 0 4-3l2 1a7 7 0 0 1-14 0l2-1a5 5 0 0 0 4 3V7H8V5h3z' },
  { name: '음표', w: 20, d: 'M9 4l11-2v13a3 3 0 1 1-2-2.8V6l-7 1.3V17a3 3 0 1 1-2-2.8z' },
  { name: '나비', w: 17, d: 'M12 8c-2-5-9-6-9-1s4 6 9 5c-5 1-8 3-6 6s6-1 6-6c0 5 4 9 6 6s-1-5-6-6c5 1 9 0 9-5s-7-4-9 1z' },
  { name: '머핀', w: 14, d: 'M5 11a7 6 0 0 1 14 0zM6 12h12l-2 8H8z' },
  { name: '무한', w: 11, d: 'M7 8a4 4 0 1 0 0 8c3 0 7-8 10-8a4 4 0 1 1 0 8c-3 0-7-8-10-8z' },
  { name: '태양', w: 9, d: 'M12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4z' },
  { name: '용', w: 7, d: 'M4 18c4 0 6-3 6-6s3-6 7-6c2 0 3 1 3 2l-3 1 2 2c-2 0-3 1-3 3 0 4-5 6-12 4z' },
  { name: '별자리', w: 6, d: 'M4 6a1.5 1.5 0 1 0 0 .1zM10 3a1.5 1.5 0 1 0 0 .1zM15 9a1.5 1.5 0 1 0 0 .1zM20 5a1.5 1.5 0 1 0 0 .1zM12 18a1.5 1.5 0 1 0 0 .1zM4 6l6-3 5 6 5-4M15 9l-3 9' },
];

export interface Relic {
  id: string;
  type: number;
  model: number;
  bg: number;
  sym: number;
  /** 종류별 발행 번호 (1부터) */
  no: number;
  owner: string;
  mintedAt: number;
  /** 발행 경로: 뽑기 · 시스템(남은 수량) */
  via: 'draw' | 'system' | 'grind';
  /** 판매 중이면 가격 */
  price?: number;
  listedAt?: number;
  /** 이 시각 전에는 판매 등록 불가 (거래소에서 산 직후) */
  lockUntil?: number;
  /** 계정에서 숨김 (본인만 보임) */
  hidden?: boolean;
}

/** 가중치 표에서 하나 고르기 (r: [0,1)) */
export function pick<T extends { w: number }>(list: T[], r: number): number {
  const total = list.reduce((a, x) => a + x.w, 0);
  let x = r * total;
  for (let i = 0; i < list.length; i++) {
    x -= list[i].w;
    if (x < 0) return i;
  }
  return list.length - 1;
}

type Weighted = { w: number };
const total = (list: Weighted[]) => list.reduce((a, x) => a + x.w, 0);
const pct = (list: Weighted[], i: number) => (list[i].w / total(list)) * 100;
/** 목록 안에서 i 번째 값보다 드물거나 같은 것이 나올 확률 (%) */
const cumPct = (list: Weighted[], i: number) => (list.reduce((a, x) => (x.w <= list[i].w ? a + x.w : a), 0) / total(list)) * 100;

export const typePct = (i: number) => pct(TYPES, i);
export const modelPct = (i: number) => pct(MATERIALS, i);
export const bgPct = (i: number) => pct(BACKDROPS, i);
export const symPct = (i: number) => pct(SYMBOLS, i);
/** 속성 하나의 희귀도 단계 (TIERS 번호) */
export const modelTier = (i: number) => tierOfCum(cumPct(MATERIALS, i));
export const bgTier = (i: number) => tierOfCum(cumPct(BACKDROPS, i));
export const symTier = (i: number) => tierOfCum(cumPct(SYMBOLS, i));

type Combo = Pick<Relic, 'type' | 'model' | 'bg' | 'sym'>;
/** 이 조합(종류 · 모델 · 배경 · 문양)이 나올 확률 (0~1). 작을수록 드물다. '희귀한 순' 정렬 기준 */
export const relicOdds = (r: Combo) =>
  (TYPES[r.type].w / total(TYPES)) * (MATERIALS[r.model].w / total(MATERIALS)) * (BACKDROPS[r.bg].w / total(BACKDROPS)) * (SYMBOLS[r.sym].w / total(SYMBOLS));

/** 모든 조합의 확률을 작은 것부터 (누적 합과 함께). 처음 쓸 때 한 번 만든다 */
let table: { p: Float64Array; cum: Float64Array } | null = null;
function oddsTable() {
  if (table) return table;
  const ws = (l: Weighted[]) => l.map((x) => x.w / total(l));
  const [t, m, b, s] = [ws(TYPES), ws(MATERIALS), ws(BACKDROPS), ws(SYMBOLS)];
  // 확률이 같은 값끼리 묶어 (값 → 개수) 로 곱한다. 53,760 조합도 수백 칸으로 줄어든다
  const uniq = (xs: number[]) => {
    const c = new Map<number, number>();
    for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
    return c;
  };
  const mul = (A: Map<number, number>, B: Map<number, number>) => {
    const out = new Map<number, number>();
    for (const [a, na] of A) for (const [b2, nb] of B) out.set(a * b2, (out.get(a * b2) ?? 0) + na * nb);
    return out;
  };
  const all = mul(mul(uniq(t), uniq(m)), mul(uniq(b), uniq(s)));
  const ps = [...all.keys()].sort((x, y) => x - y);
  const p = new Float64Array(ps);
  const cum = new Float64Array(ps.length);
  let acc = 0;
  ps.forEach((v, i) => (cum[i] = acc += v * all.get(v)!));
  return (table = { p, cum });
}

/** 이 유물보다 드물거나 같은 조합이 나올 확률 (%) — '상위 몇 %' */
export function relicTop(r: Combo) {
  const { p, cum } = oddsTable();
  const v = relicOdds(r) * (1 + 1e-9);
  let lo = 0;
  let hi = p.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (p[mid] <= v) lo = mid;
    else hi = mid - 1;
  }
  return p[lo] <= v ? cum[lo] * 100 : 0;
}

/** 무드 = 유물 전체의 희귀도 단계 (TIERS 번호) */
export const moodOf = (r: Combo) => tierOfCum(relicTop(r));

/** 무드마다 실제로 나올 확률 (%) */
export function moodPcts() {
  const { p, cum } = oddsTable();
  const out = TIERS.map(() => 0);
  let prev = 0;
  for (let i = 0; i < p.length; i++) {
    out[tierOfCum(cum[i] * 100)] += (cum[i] - prev) * 100;
    prev = cum[i];
  }
  return out;
}

export const relicName = (r: Pick<Relic, 'type' | 'model'>) => `${MATERIALS[r.model].name} ${TYPES[r.type].name}`;
export const relicTitle = (r: Pick<Relic, 'type' | 'model' | 'no'>) => `${relicName(r)} #${r.no}`;

/** 판매자가 받는 금액 */
export const sellerGets = (price: number) => Math.floor(price * (1 - RELIC_FEE) * 100) / 100;

// ── 도감 · 진열 세트 ─────────────────────────────────────────

/** 종류별로 가진 모델 집합 (지금 보유 기준) */
export function collection(relics: Pick<Relic, 'type' | 'model'>[]) {
  const sets = TYPES.map(() => new Set<number>());
  for (const r of relics) sets[r.type].add(r.model);
  const done = sets.filter((s) => s.size === MATERIALS.length).length;
  return { sets, done, grand: done === TYPES.length };
}

export interface ShowSet {
  key: string;
  name: string;
  desc: string;
}

/** 진열 6칸이 맞춰졌을 때 켜지는 세트 */
export function showcaseSet(rs: (Pick<Relic, 'type' | 'model' | 'bg' | 'sym'> | null | undefined)[]): ShowSet | null {
  const list = rs.filter(Boolean) as Pick<Relic, 'type' | 'model' | 'bg' | 'sym'>[];
  if (list.length < SHOWCASE) return null;
  const same = (f: (r: (typeof list)[0]) => number) => list.every((r) => f(r) === f(list[0]));
  const distinct = (f: (r: (typeof list)[0]) => number) => new Set(list.map(f)).size === list.length;
  if (same((r) => r.type) && same((r) => r.model)) return { key: 'twins', name: '여섯 쌍둥이', desc: '같은 모델 6개' };
  if (same((r) => r.type) && distinct((r) => r.model)) return { key: 'lineage', name: '혈통', desc: '같은 종류, 서로 다른 모델 6개' };
  if (same((r) => r.bg)) return { key: 'mono', name: '모노크롬', desc: '같은 배경 6개' };
  if (same((r) => r.sym)) return { key: 'crest', name: '문장', desc: '같은 문양 6개' };
  if (same((r) => r.model)) return { key: 'material', name: MATERIALS[list[0].model].name + ' 수집가', desc: '같은 재질 6개' };
  if (same((r) => r.type)) return { key: 'obsession', name: '집착', desc: '같은 종류 6개' };
  if (distinct((r) => r.type)) return { key: 'six', name: '여섯 개의 유물', desc: '서로 다른 종류 6개' };
  return null;
}
