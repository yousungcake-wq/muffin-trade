/**
 * SLOT — 6×5 스캐터 페이(Scatter Pays) 슬롯 (MuffinX Originals). 테마는 매일 바뀌지만 수학은 같다.
 *
 *  - 같은 그림이 판 어디에든 8개 이상이면 당첨 (8–9 / 10–11 / 12개 이상 구간 배당)
 *  - 텀블: 당첨된 그림이 터지고 위에서 새 그림이 떨어져 내려와 다시 판정
 *  - 배율 폭탄(×2 ~ ×500): 텀블이 끝났을 때 그 스핀에 당첨이 있으면 판 위 배율을 모두 더해 곱한다
 *  - 황금 머핀(스캐터) 4개 이상 → 프리스핀 10회. 프리스핀에선 배율이 스핀마다 누적되고, 스캐터 3개 이상이면 +5회
 *  - (보너스 구매는 없앴다. 예전 구매 기록의 검증을 위해 playSlot(buy) 는 남겨 둔다)
 *  - 최대 당첨 = 베팅 × 10,000 (닿으면 그 자리에서 끝)
 *
 * 공정성: 스핀 j 의 난수 = floats(serverSeed, clientSeed, nonce, 라운드 j×16 부터 128개).
 * 칸마다 float 하나로 그림을, 배율 폭탄이면 float 하나 더로 배율 값을 정한다.
 * 배당표·가중치는 시뮬레이션으로 RTP 가 SLOT_RTP 근처가 되도록 맞췄다 (slot.test.ts).
 */

export const SLOT_COLS = 6;
export const SLOT_ROWS = 5;
export const SLOT_CELLS = SLOT_COLS * SLOT_ROWS;
/** 0–7 일반 그림 (0 이 가장 비쌈), 8 스캐터, 9 배율 폭탄 */
export const SCATTER = 8;
export const BOMB = 9;
export const SLOT_RTP = 0.985;
export const BUY_COST = 100;
export const MAX_WIN = 10_000;
export const FS_START = 10;
export const FS_RETRIGGER = 5;
/** 한 보너스에서 최대 프리스핀 수 (재당첨 포함) */
export const FS_CAP = 60;
/** 스핀 하나가 쓰는 난수 수 / HMAC 라운드 수 */
export const SPIN_FLOATS = 128;
export const SPIN_ROUNDS = SPIN_FLOATS / 8;

export const SYMBOLS = ['cake', 'donut', 'croissant', 'cookie', 'pretzel', 'bagel', 'bread', 'pudding', 'scatter', 'bomb'] as const;

/** 그림별 배당 (베팅 배수): [8–9개, 10–11개, 12개 이상] */
export const PAYS: [number, number, number][] = [
  [3.602, 8.749, 21.615],
  [1.287, 3.5, 10.293],
  [0.875, 2.161, 6.588],
  [0.618, 1.338, 5.147],
  [0.433, 0.875, 3.5],
  [0.35, 0.658, 2.573],
  [0.258, 0.514, 2.161],
  [0.175, 0.433, 1.749],
];

/** 칸 하나에 나올 그림 가중치 [일반 0–7, 스캐터, 폭탄] */
const WEIGHTS = {
  base: [6, 8, 10, 12, 15, 17, 19, 21, 1.8, 0.45],
  free: [6, 8, 10, 12, 15, 17, 19, 21, 2.15, 8],
};

export const BOMB_VALUES = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 50, 100, 250, 500];
const BOMB_WEIGHTS = [300, 200, 150, 120, 100, 80, 60, 45, 35, 25, 18, 8, 3, 0.8, 0.3];

export const SCATTER_PAY: Record<number, number> = { 4: 3, 5: 5, 6: 100 };

export type SlotMode = 'base' | 'free';

export interface Cell {
  s: number;
  /** 폭탄 배율 */
  m?: number;
}

export interface SlotWin {
  s: number;
  n: number;
  pay: number;
  /** 터지는 칸 (index = col * ROWS + row, row 0 이 맨 위) */
  cells: number[];
}

export interface SlotStep {
  grid: Cell[];
  wins: SlotWin[];
  /** 이 단계 당첨 합 (베팅 배수, 배율 전) */
  pay: number;
}

export interface SlotSpin {
  steps: SlotStep[];
  /** 텀블 당첨 합 (배율 전) */
  pay: number;
  /** 마지막 판의 폭탄 배율 합 (당첨이 있을 때만 의미) */
  bombs: number;
  /** 프리스핀: 이 스핀 뒤 누적 배율 */
  total?: number;
  /** 이 스핀의 최종 당첨 (배율 · 스캐터 포함, 베팅 배수) */
  win: number;
  scatters: number;
  scatterPay: number;
  /** 이 스핀으로 받은 프리스핀 */
  award: number;
}

export interface SlotResult {
  bought: boolean;
  /** 기본 스핀 (구매면 없음) */
  base?: SlotSpin;
  free: SlotSpin[];
  /** 총 당첨 (베팅 배수) */
  win: number;
  capped: boolean;
}

function cumulative(w: number[]) {
  const total = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  return w.map((x) => (acc += x) / total);
}
const CUM = { base: cumulative(WEIGHTS.base), free: cumulative(WEIGHTS.free) };
const BOMB_CUM = cumulative(BOMB_WEIGHTS);
const pickIdx = (cum: number[], f: number) => {
  for (let i = 0; i < cum.length; i++) if (f < cum[i]) return i;
  return cum.length - 1;
};

/** 난수 공급: 다 쓰면 처음부터 다시 (스핀의 99.9% 는 92개 이하를 쓴다) */
class Source {
  private i = 0;
  constructor(private fs: number[]) {}
  next() {
    return this.fs[this.i++ % this.fs.length];
  }
}

function draw(src: Source, mode: SlotMode): Cell {
  const s = pickIdx(CUM[mode], src.next());
  if (s === BOMB) return { s, m: BOMB_VALUES[pickIdx(BOMB_CUM, src.next())] };
  return { s };
}

const tier = (n: number) => (n >= 12 ? 2 : n >= 10 ? 1 : 0);
const round2 = (x: number) => Math.round(x * 100) / 100;

/** 스핀 하나 (텀블 끝까지) */
export function spinOnce(fs: number[], mode: SlotMode): Omit<SlotSpin, 'win' | 'scatterPay' | 'award' | 'total'> {
  const src = new Source(fs);
  let grid: Cell[] = Array.from({ length: SLOT_CELLS }, () => draw(src, mode));
  const steps: SlotStep[] = [];
  let pay = 0;
  for (let guard = 0; guard < 100; guard++) {
    const at: number[][] = Array.from({ length: 8 }, () => []);
    grid.forEach((c, i) => c.s < 8 && at[c.s].push(i));
    const wins: SlotWin[] = [];
    at.forEach((cells, s) => {
      if (cells.length >= 8) wins.push({ s, n: cells.length, pay: PAYS[s][tier(cells.length)], cells });
    });
    const stepPay = round2(wins.reduce((a, w) => a + w.pay, 0));
    steps.push({ grid, wins, pay: stepPay });
    if (!wins.length) break;
    pay += stepPay;
    // 터진 칸을 빼고 아래로 내린 뒤 위에서 채운다
    const gone = new Set(wins.flatMap((w) => w.cells));
    const next: Cell[] = new Array(SLOT_CELLS);
    for (let c = 0; c < SLOT_COLS; c++) {
      const keep: Cell[] = [];
      for (let r = 0; r < SLOT_ROWS; r++) {
        const i = c * SLOT_ROWS + r;
        if (!gone.has(i)) keep.push(grid[i]);
      }
      const fresh = SLOT_ROWS - keep.length;
      const col = [...Array.from({ length: fresh }, () => draw(src, mode)), ...keep];
      for (let r = 0; r < SLOT_ROWS; r++) next[c * SLOT_ROWS + r] = col[r];
    }
    grid = next;
  }
  const last = steps[steps.length - 1].grid;
  const bombs = last.reduce((a, c) => a + (c.s === BOMB ? c.m! : 0), 0);
  const scatters = last.filter((c) => c.s === SCATTER).length;
  return { steps, pay: round2(pay), bombs, scatters };
}

/**
 * 한 번의 베팅 결과 전체. floatsFor(j) 는 스핀 j 의 난수 (SPIN_FLOATS 개).
 * 기본 스핀이 스핀 0, 프리스핀이 1, 2, … (구매면 프리스핀이 0 부터).
 */
export async function playSlot(buy: boolean, floatsFor: (j: number) => Promise<number[]> | number[]): Promise<SlotResult> {
  let j = 0;
  let win = 0;
  let capped = false;
  const res: SlotResult = { bought: buy, free: [], win: 0, capped: false };
  let fsLeft = 0;
  if (!buy) {
    const s = spinOnce(await floatsFor(j++), 'base');
    let w = s.pay > 0 && s.bombs > 0 ? s.pay * s.bombs : s.pay;
    const scatterPay = SCATTER_PAY[Math.min(6, s.scatters)] ?? 0;
    w += scatterPay;
    const award = s.scatters >= 4 ? FS_START : 0;
    win = Math.min(MAX_WIN, round2(w));
    capped = win >= MAX_WIN;
    res.base = { ...s, win, scatterPay, award };
    fsLeft = capped ? 0 : award;
  } else fsLeft = FS_START;

  let total = 0;
  let played = 0;
  while (fsLeft > 0 && played < FS_CAP && !capped) {
    fsLeft--;
    played++;
    const s = spinOnce(await floatsFor(j++), 'free');
    if (s.pay > 0 && s.bombs > 0) total += s.bombs;
    let w = s.pay > 0 ? s.pay * (total > 0 ? total : 1) : 0;
    const award = s.scatters >= 3 ? FS_RETRIGGER : 0;
    fsLeft += award;
    w = round2(w);
    if (win + w >= MAX_WIN) {
      w = round2(MAX_WIN - win);
      capped = true;
    }
    win = round2(win + w);
    res.free.push({ ...s, total, win: w, scatterPay: 0, award });
  }
  res.win = win;
  res.capped = capped;
  return res;
}

/** 텀블에서 그림이 몇 칸 떨어지는지 (애니메이션용): 다음 판의 각 칸이 이전 판의 몇 번 칸에서 왔는지, 새 칸이면 -1 */
export function fallMap(prev: SlotStep): number[] {
  const gone = new Set(prev.wins.flatMap((w) => w.cells));
  const out: number[] = new Array(SLOT_CELLS).fill(-1);
  for (let c = 0; c < SLOT_COLS; c++) {
    const keep: number[] = [];
    for (let r = 0; r < SLOT_ROWS; r++) {
      const i = c * SLOT_ROWS + r;
      if (!gone.has(i)) keep.push(i);
    }
    const fresh = SLOT_ROWS - keep.length;
    keep.forEach((src, k) => (out[c * SLOT_ROWS + fresh + k] = src));
  }
  return out;
}
