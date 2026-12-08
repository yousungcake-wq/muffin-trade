/**
 * 농장 (순수 함수).
 *
 * 밭은 가로 12칸 × 2줄 정원 여러 개. 각 정원은 자기 가방(3×3)과 자기 씨앗을 가진다.
 * - 개간 안 된 땅 · 잡초 · 돌은 괭이로 일궈야 흙이 된다 (돌은 두 번).
 * - 작물은 단계마다 물이 한 번 필요하다. 물 준 시점부터 단계 시간이 지나면 한 단계 자라고 흙이 마른다.
 * - 다 자라면 눌러서 수확 → 골드 + USDT. 하루 상한은 없고, 밭 수 · 정원 · 비옥도에 상한이 있어
 *   이론상 최대(항상 접속해 바로 물을 주는 경우)가 하루 약 70 USDT.
 * - 골드는 농장 안에서만 쓰인다 (USDT로 살 수 없음). 시간으로만 진행되므로 다시 시작해도 이득이 없다.
 */
import { HOUR } from '../engine/config';
import { GameError } from '../engine/game';
import type { GameState } from '../engine/types';
import { dayKey } from '../lib/time';
import { uid } from '../lib/rng';

export const COLS = 12;
export const ROWS = 2;
export const TILES = COLS * ROWS;
export const SLOTS = 9;
export const STACK = 99;
/** 빈 흙을 이만큼 놀리면 잡초가 난다 */
export const WEED_AFTER = 48 * HOUR;
export const START_GOLD = 20;
/** 출석 보상: 물뿌리개와 골드 */
export const ATTEND_CANS = 1;
export const ATTEND_GOLD = 2;

export type CropId = 'radish' | 'carrot' | 'pumpkin' | 'frostbean' | 'snowleaf' | 'icemelon' | 'starfruit' | 'moonbloom' | 'comet';
export type ToolId = 'can' | 'bucket' | 'hoe';
export type ItemId = ToolId | CropId;

export interface Crop {
  id: CropId;
  name: string;
  garden: number;
  /** 씨앗값 (골드) */
  seed: number;
  /** 단계 수 = 필요한 물 횟수 */
  stages: number;
  /** 단계당 시간 */
  hours: number;
  gold: number;
  usdt: number;
}

export const CROPS: Crop[] = [
  { id: 'radish', name: '무', garden: 0, seed: 2, stages: 2, hours: 1, gold: 6, usdt: 0.01 },
  { id: 'carrot', name: '당근', garden: 0, seed: 5, stages: 3, hours: 2, gold: 14, usdt: 0.04 },
  { id: 'pumpkin', name: '호박', garden: 0, seed: 10, stages: 3, hours: 4, gold: 28, usdt: 0.08 },
  { id: 'frostbean', name: '서리콩', garden: 1, seed: 16, stages: 3, hours: 4, gold: 40, usdt: 0.19 },
  { id: 'snowleaf', name: '눈꽃배추', garden: 1, seed: 28, stages: 4, hours: 5, gold: 70, usdt: 0.34 },
  { id: 'icemelon', name: '얼음수박', garden: 1, seed: 45, stages: 4, hours: 7, gold: 110, usdt: 0.5 },
  { id: 'starfruit', name: '별열매', garden: 2, seed: 70, stages: 4, hours: 6, gold: 160, usdt: 0.79 },
  { id: 'moonbloom', name: '달꽃', garden: 2, seed: 110, stages: 5, hours: 6, gold: 240, usdt: 1.03 },
  { id: 'comet', name: '혜성박', garden: 2, seed: 180, stages: 5, hours: 9, gold: 380, usdt: 1.62 },
];
export const CROP = Object.fromEntries(CROPS.map((c) => [c.id, c])) as Record<CropId, Crop>;

export interface GardenDef {
  name: string;
  /** 여는 값 (골드) */
  unlock: number;
  /** 괭이 기본값 (산 개수만큼 오른다) */
  hoe: number;
  /** 비옥도 단계별 값 (골드) */
  fert: number[];
  layout: [string, string];
}

/** . 개간 전 · s 돌 · w 잡초 · o 흙 */
export const GARDENS: GardenDef[] = [
  { name: '햇살 텃밭', unlock: 0, hoe: 3, fert: [200, 600, 1500, 3500], layout: ['..w..oo..s..', '.s...oo.w...'] },
  { name: '서리 정원', unlock: 600, hoe: 10, fert: [800, 2400, 6000, 12000], layout: ['s.w..o..w.s.', '.s..w.o..s..'] },
  { name: '별밤 정원', unlock: 4000, hoe: 30, fert: [2500, 6000, 12000, 24000], layout: ['.w.s..o.s.w.', 's..w..o..w.s'] },
];

export const TOOLS: Record<ToolId, { name: string; desc: string }> = {
  can: { name: '물뿌리개', desc: '한 칸에 물을 줘요' },
  bucket: { name: '물통', desc: '가로 3칸 × 2줄에 물을 줘요 · 밭으로 끌어다 놓아야 써요' },
  hoe: { name: '괭이', desc: '땅을 일구고 잡초 · 돌을 치워요 (돌은 두 번)' },
};
/** 비옥도 단계당 USDT 보너스 */
export const FERT_STEP = 0.25;
export const fertMult = (lv: number) => 1 + FERT_STEP * lv;
/** 첫 정원 기준 값. 정원이 하나 올라갈 때마다 두 배 (물뿌리개 1 · 2 · 4, 물통 4 · 8 · 16) */
export const CAN_PRICE = 1;
export const BUCKET_PRICE = 4;
/** 물통: 가운데 칸 좌우 1칸 × 2줄 = 3×2 */
export const BUCKET_REACH = 1;

export type TileKind = 'wild' | 'stone' | 'weed' | 'soil';
export interface Tile {
  k: TileKind;
  /** 돌: 남은 괭이질 */
  hits?: number;
  crop?: CropId;
  stage?: number;
  /** 물 준 시각 (마르면 null) */
  wetAt?: number | null;
  /** 빈 흙이 된 시각 */
  idleAt?: number;
}
export interface Slot {
  item: ItemId;
  n: number;
}
export interface Garden {
  tiles: Tile[];
  inv: (Slot | null)[];
  hoesBought: number;
  /** 비옥도 0~4 */
  fert: number;
}
export interface FarmState {
  v: 2;
  gold: number;
  gardens: Garden[];
  day: string;
  todayUsdt: number;
  totalUsdt: number;
  totalGold: number;
  harvested: number;
}

function makeGarden(g: number, now: number): Garden {
  const tiles: Tile[] = [];
  for (let r = 0; r < ROWS; r++)
    for (const ch of GARDENS[g].layout[r]) {
      if (ch === 's') tiles.push({ k: 'stone', hits: 2 });
      else if (ch === 'w') tiles.push({ k: 'weed' });
      else if (ch === 'o') tiles.push({ k: 'soil', idleAt: now });
      else tiles.push({ k: 'wild' });
    }
  return { tiles, inv: Array(SLOTS).fill(null), hoesBought: 0, fert: 0 };
}

export function newFarm(now: number): FarmState {
  const g = makeGarden(0, now);
  g.inv[0] = { item: 'can', n: 4 };
  g.inv[1] = { item: 'radish', n: 4 };
  return { v: 2, gold: START_GOLD, gardens: [g], day: dayKey(now), todayUsdt: 0, totalUsdt: 0, totalGold: 0, harvested: 0 };
}

export function farmOf(s: GameState): FarmState {
  if (!s.farm || (s.farm as Partial<FarmState>).v !== 2) s.farm = newFarm(Date.now());
  return s.farm;
}

// ── 타일 상태 (읽기 전용 계산) ─────────────────────────────────

/**
 * 테스트용: 값이 있으면 모든 단계가 이 시간(ms)으로 자란다. 실제 운영 때는 null.
 * (밸런스 수치와 화면의 '실제 시간' 표시는 CROP.hours 그대로)
 */
export const TEST_STAGE_MS: number | null = null;
export const stageMs = (c: CropId) => TEST_STAGE_MS ?? CROP[c].hours * HOUR;

/** now 시점의 실제 상태 (저장값을 바꾸지 않음) */
export function viewTile(t: Tile, now: number): Tile {
  if (t.k === 'soil' && t.crop) {
    const c = CROP[t.crop];
    if ((t.stage ?? 0) < c.stages && t.wetAt != null && now - t.wetAt >= stageMs(t.crop)) return { ...t, stage: (t.stage ?? 0) + 1, wetAt: null };
    return t;
  }
  if (t.k === 'soil' && !t.crop && t.wetAt == null && t.idleAt != null && now - t.idleAt >= WEED_AFTER) return { k: 'weed' };
  return t;
}

export const isRipe = (t: Tile) => t.k === 'soil' && !!t.crop && (t.stage ?? 0) >= CROP[t.crop].stages;
export const isWet = (t: Tile) => t.k === 'soil' && t.wetAt != null;
/** 지금 단계가 끝나기까지 (젖어 있을 때만) */
export function stageLeft(t: Tile, now: number): number {
  if (!t.crop || t.wetAt == null) return 0;
  return Math.max(0, t.wetAt + stageMs(t.crop) - now);
}
/** 전체 성장 진행도 0~1 */
export function progress(t: Tile, now: number): number {
  if (!t.crop) return 0;
  const c = CROP[t.crop];
  const part = t.wetAt != null ? Math.min(1, (now - t.wetAt) / stageMs(t.crop)) : 0;
  return Math.min(1, ((t.stage ?? 0) + part) / c.stages);
}
/**
 * 그림용 진행도 0~1. 물 준 단계가 절반 지나면 반 단계 앞선 모양을 보여 준다.
 */
export function visualProgress(t: Tile, now: number): number {
  if (!t.crop) return 0;
  const c = CROP[t.crop];
  const st = t.stage ?? 0;
  if (st >= c.stages) return 1;
  const half = t.wetAt != null && now - t.wetAt >= stageMs(t.crop) / 2 ? 0.5 : 0;
  return (st + half) / c.stages;
}

/** 물이 필요한 작물인가 */
export const needsWater = (t: Tile) => t.k === 'soil' && !!t.crop && !isRipe(t) && t.wetAt == null;

function settle(f: FarmState, now: number) {
  for (const g of f.gardens) for (let i = 0; i < g.tiles.length; i++) g.tiles[i] = viewTile(g.tiles[i], now);
  const d = dayKey(now);
  if (f.day !== d) {
    f.day = d;
    f.todayUsdt = 0;
  }
}

// ── 가방 · 상점 ────────────────────────────────────────────────

export function itemName(id: ItemId) {
  return id in TOOLS ? TOOLS[id as ToolId].name : CROP[id as CropId].name + ' 씨앗';
}

const hoeAt = (g: number, k: number) => GARDENS[g].hoe + Math.floor(k / 2) * Math.ceil(GARDENS[g].hoe / 3);

export function priceOf(f: FarmState, g: number, item: ItemId): number {
  if (item === 'can') return CAN_PRICE * 2 ** g;
  if (item === 'bucket') return BUCKET_PRICE * 2 ** g;
  if (item === 'hoe') return hoeAt(g, f.gardens[g]?.hoesBought ?? 0);
  return CROP[item].seed;
}

export function shopItems(g: number): ItemId[] {
  return ['can', 'hoe', 'bucket', ...CROPS.filter((c) => c.garden === g).map((c) => c.id)];
}

function addItem(inv: (Slot | null)[], item: ItemId, n: number): boolean {
  const same = inv.find((x) => x?.item === item);
  if (same) {
    if (same.n + n > STACK) return false;
    same.n += n;
    return true;
  }
  const i = inv.findIndex((x) => !x);
  if (i < 0) return false;
  inv[i] = { item, n };
  return true;
}

function takeItem(g: Garden, slot: number) {
  const x = g.inv[slot]!;
  x.n--;
  if (x.n <= 0) g.inv[slot] = null;
}

export function costOf(f: FarmState, g: number, item: ItemId, qty: number): number {
  if (item !== 'hoe') return priceOf(f, g, item) * qty;
  let cost = 0;
  for (let k = 0; k < qty; k++) cost += hoeAt(g, (f.gardens[g]?.hoesBought ?? 0) + k);
  return cost;
}

export function buy(s: GameState, g: number, item: ItemId, qty = 1, now = Date.now()) {
  const f = farmOf(s);
  settle(f, now);
  const garden = f.gardens[g];
  if (!garden) throw new GameError('아직 열지 않은 정원이에요.');
  if (!shopItems(g).includes(item)) throw new GameError('이 정원에서는 팔지 않아요.');
  const cost = costOf(f, g, item, qty);
  if (f.gold + 1e-9 < cost) throw new GameError(`골드가 부족해요. (${cost}G 필요)`);
  if (!addItem(garden.inv, item, qty)) throw new GameError('가방에 자리가 없어요.');
  f.gold -= cost;
  if (item === 'hoe') garden.hoesBought += qty;
  return cost;
}

export function discard(s: GameState, g: number, slot: number) {
  const f = farmOf(s);
  if (!f.gardens[g]?.inv[slot]) throw new GameError('빈 칸이에요.');
  f.gardens[g].inv[slot] = null;
}

export function unlockGarden(s: GameState, now = Date.now()) {
  const f = farmOf(s);
  settle(f, now);
  const g = f.gardens.length;
  const def = GARDENS[g];
  if (!def) throw new GameError('모든 정원을 열었어요.');
  if (f.gold + 1e-9 < def.unlock) throw new GameError(`${def.name}을(를) 열려면 ${def.unlock.toLocaleString()}G가 필요해요.`);
  f.gold -= def.unlock;
  f.gardens.push(makeGarden(g, now));
  return g;
}

export function fertCost(f: FarmState, g: number): number | null {
  const lv = f.gardens[g]?.fert ?? 0;
  return GARDENS[g].fert[lv] ?? null;
}

export function upgradeFert(s: GameState, g: number, now = Date.now()) {
  const f = farmOf(s);
  settle(f, now);
  const garden = f.gardens[g];
  if (!garden) throw new GameError('아직 열지 않은 정원이에요.');
  const cost = fertCost(f, g);
  if (cost == null) throw new GameError('비옥도가 최고 단계예요.');
  if (f.gold + 1e-9 < cost) throw new GameError(`골드가 부족해요. (${cost.toLocaleString()}G 필요)`);
  f.gold -= cost;
  garden.fert++;
  return garden.fert;
}

// ── 밭일 ──────────────────────────────────────────────────────

export function bucketArea(index: number): number[] {
  const c = index % COLS;
  const out: number[] = [];
  for (let r = 0; r < ROWS; r++) for (let x = c - BUCKET_REACH; x <= c + BUCKET_REACH; x++) if (x >= 0 && x < COLS) out.push(r * COLS + x);
  return out;
}

function waterTile(t: Tile, now: number): boolean {
  if (t.k !== 'soil' || isRipe(t) || t.wetAt != null) return false;
  t.wetAt = now;
  return true;
}

export type UseResult = { kind: 'till' | 'water' | 'plant'; count: number };

/** 가방의 slot 아이템을 정원 g의 index 칸에 쓴다 */
export function useItem(s: GameState, g: number, slot: number, index: number, now: number): UseResult {
  const f = farmOf(s);
  settle(f, now);
  const garden = f.gardens[g];
  const it = garden?.inv[slot];
  if (!it) throw new GameError('가방에서 아이템을 골라 주세요.');
  const t = garden.tiles[index];
  if (!t) throw new GameError('밭을 골라 주세요.');

  if (it.item === 'hoe') {
    if (t.k === 'soil') throw new GameError('이미 일군 땅이에요.');
    if (t.k === 'stone' && (t.hits ?? 2) > 1) garden.tiles[index] = { k: 'stone', hits: (t.hits ?? 2) - 1 };
    else garden.tiles[index] = { k: 'soil', idleAt: now };
    takeItem(garden, slot);
    return { kind: 'till', count: 1 };
  }
  if (it.item === 'can') {
    if (t.k !== 'soil') throw new GameError('먼저 괭이로 땅을 일궈 주세요.');
    if (isRipe(t)) throw new GameError('다 자랐어요. 눌러서 수확하세요.');
    if (t.wetAt != null) throw new GameError('이미 젖어 있어요.');
    waterTile(t, now);
    takeItem(garden, slot);
    return { kind: 'water', count: 1 };
  }
  if (it.item === 'bucket') {
    let n = 0;
    for (const i of bucketArea(index)) if (waterTile(garden.tiles[i], now)) n++;
    if (!n) throw new GameError('물을 줄 칸이 없어요.');
    takeItem(garden, slot);
    return { kind: 'water', count: n };
  }
  // 씨앗
  const c = CROP[it.item];
  if (c.garden !== g) throw new GameError(`${c.name}은(는) ${GARDENS[c.garden].name}에서만 자라요.`);
  if (t.k !== 'soil') throw new GameError('먼저 괭이로 땅을 일궈 주세요.');
  if (t.crop) throw new GameError('이미 무언가 자라고 있어요.');
  garden.tiles[index] = { k: 'soil', crop: c.id, stage: 0, wetAt: t.wetAt != null ? now : null };
  takeItem(garden, slot);
  return { kind: 'plant', count: 1 };
}

export interface HarvestResult {
  count: number;
  gold: number;
  usdt: number;
}

export function harvest(s: GameState, g: number, indices: number[], now: number): HarvestResult {
  const f = farmOf(s);
  settle(f, now);
  const garden = f.gardens[g];
  const r: HarvestResult = { count: 0, gold: 0, usdt: 0 };
  for (const i of indices) {
    const t = garden?.tiles[i];
    if (!t || !isRipe(t)) continue;
    const c = CROP[t.crop!];
    r.count++;
    r.gold += c.gold;
    r.usdt += c.usdt * fertMult(garden.fert);
    garden.tiles[i] = { k: 'soil', idleAt: now };
  }
  if (!r.count) throw new GameError('수확할 작물이 없어요.');
  f.gold += r.gold;
  f.totalGold += r.gold;
  f.harvested += r.count;
  if (r.usdt > 0) {
    r.usdt = Math.round(r.usdt * 100) / 100;
    f.todayUsdt += r.usdt;
    f.totalUsdt += r.usdt;
    s.balance += r.usdt;
    const last = s.ledger[0];
    if (last && last.kind === 'farm' && dayKey(last.time) === dayKey(now)) {
      last.amount = Math.round((last.amount + r.usdt) * 100) / 100;
      last.time = now;
    } else {
      s.ledger.unshift({ id: uid(), time: now, kind: 'farm', amount: r.usdt, note: '농장 수확' });
      if (s.ledger.length > 200) s.ledger.length = 200;
    }
  }
  return r;
}

/** 출석 보상: 골드 + 자리가 있는 첫 정원 가방에 물뿌리개. 넣은 물뿌리개 수 반환 */
export function giftAttendance(s: GameState, now: number): number {
  const f = farmOf(s);
  settle(f, now);
  f.gold += ATTEND_GOLD;
  for (const g of f.gardens) if (addItem(g.inv, 'can', ATTEND_CANS)) return ATTEND_CANS;
  return 0;
}

export function todayUsdt(f: FarmState, now: number) {
  return f.day === dayKey(now) ? f.todayUsdt : 0;
}
