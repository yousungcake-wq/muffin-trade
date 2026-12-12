/**
 * 요트 '추천' — 기대 점수를 최대로 하는 최적 전략.
 *
 * yacht-v.dat: 상태(채운 족보, 위쪽 합 0–63)마다 남은 턴의 최적 기대 점수 (×100, 차분 varint).
 * tools/yacht (score.c → encode.py) 가 만든다. 이번 턴만 여기서 다시 계산한다 (주사위 252가지 × 굴림 단계).
 * 화면 전용이고 서버 결과와는 관계없다.
 */
import vUrl from './yacht-v.dat?url';
import { YACHT_BONUS, YACHT_BONUS_AT, YACHT_CATS, YACHT_ROLLS, yachtScore, type YachtCard, type YachtCat } from './yacht';

// ── 주사위 조합 (개수 벡터) ─────────────────────────────────────
interface Keep {
  c: number[]; // 눈 1..6 의 개수 (index 0..5)
  n: number;
}
const keeps: Keep[] = [];
const keyOf = (c: number[]) => c.reduce((k, x, i) => k + x * 6 ** i, 0);
const keepIdx = new Map<number, number>();
(function enumerate(i: number, left: number, c: number[]) {
  if (i === 6) {
    keepIdx.set(keyOf(c), keeps.length);
    keeps.push({ c: [...c], n: c.reduce((a, b) => a + b, 0) });
    return;
  }
  for (let x = 0; x <= left; x++) {
    c[i] = x;
    enumerate(i + 1, left - x, c);
  }
  c[i] = 0;
})(0, 5, [0, 0, 0, 0, 0, 0]);

const dice: number[] = []; // keep index of 5-dice multisets
const diceOfKeep = new Int16Array(keeps.length).fill(-1);
keeps.forEach((k, i) => {
  if (k.n === 5) {
    diceOfKeep[i] = dice.length;
    dice.push(i);
  }
});
const fact = (n: number): number => (n <= 1 ? 1 : n * fact(n - 1));
const prob = (c: number[], n: number) => c.reduce((p, x) => p / fact(x), fact(n)) / 6 ** n;

// keep → (dice, p)
const tStart: number[] = [];
const tD: number[] = [];
const tP: number[] = [];
keeps.forEach((k) => {
  tStart.push(tD.length);
  const n = 5 - k.n;
  keeps.forEach((o) => {
    if (o.n !== n) return;
    const s = k.c.map((x, i) => x + o.c[i]);
    tD.push(diceOfKeep[keepIdx.get(keyOf(s))!]);
    tP.push(prob(o.c, n));
  });
});
tStart.push(tD.length);
// dice → subkeeps
const sStart: number[] = [];
const sK: number[] = [];
const p5: number[] = [];
dice.forEach((ki) => {
  sStart.push(sK.length);
  const dc = keeps[ki].c;
  keeps.forEach((k, j) => {
    if (k.c.every((x, i) => x <= dc[i])) sK.push(j);
  });
  p5.push(prob(dc, 5));
});
sStart.push(sK.length);
const facesOf = (c: number[]) => c.flatMap((x, i) => Array<number>(x).fill(i + 1));
const pts = YACHT_CATS.map((cat) => dice.map((ki) => yachtScore(cat, facesOf(keeps[ki].c))));

// ── 기대 점수 표 ─────────────────────────────────────────────
function reachable(): boolean[][] {
  const out: boolean[][] = [];
  for (let u = 0; u < 64; u++) {
    let r = new Set([0]);
    for (let f = 0; f < 6; f++)
      if ((u >> f) & 1) {
        const n = new Set<number>();
        for (const s of r) for (let x = 0; x <= 5; x++) n.add(Math.min(63, s + x * (f + 1)));
        r = n;
      }
    out.push(Array.from({ length: 64 }, (_, i) => r.has(i)));
  }
  return out;
}

/** yacht-v.dat → 상태표 (index = 채운 족보 비트 << 6 | 위쪽 합) */
export function decodeYachtTable(b: Uint8Array): Float32Array {
  const V = new Float32Array(4096 * 64);
  const reach = reachable();
  let p = 0;
  let prev = 0;
  for (let mask = 0; mask < 4095; mask++)
    for (let up = 0; up < 64; up++) {
      if (!reach[mask & 63][up]) continue;
      let z = 0;
      let shift = 0;
      for (;;) {
        const x = b[p++];
        z += (x & 0x7f) * 2 ** shift;
        shift += 7;
        if (!(x & 0x80)) break;
      }
      prev += z % 2 ? -(z + 1) / 2 : z / 2;
      V[(mask << 6) | up] = prev / 100;
    }
  return V;
}

let table: Float32Array | null = null;
let loading: Promise<Float32Array | null> | null = null;

export function loadYachtHints(): Promise<Float32Array | null> {
  if (table) return Promise.resolve(table);
  loading ??= fetch(vUrl)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((buf) => (table = decodeYachtTable(new Uint8Array(buf))))
    .catch(() => {
      loading = null;
      return null;
    });
  return loading;
}

export interface YachtAdvice {
  /** 다시 굴리라면: 잡아 둘 주사위 (자리별). 지금 적으라면 null */
  hold: boolean[] | null;
  /** 지금 적는다면 가장 좋은 족보 */
  cat: YachtCat;
}

/** 지금 상태에서 최적의 다음 행동 */
export function adviseYacht(V: Float32Array, card: YachtCard, faces: number[], roll: number): YachtAdvice {
  let mask = 0;
  let up = 0;
  card.forEach((v, i) => {
    if (v === null) return;
    mask |= 1 << i;
    if (i < 6) up += v;
  });
  up = Math.min(63, up);
  const open = YACHT_CATS.map((_, i) => !((mask >> i) & 1));
  // 마지막 굴림 뒤 주사위 d 의 가치와 그때 고를 족보
  const S3 = new Float64Array(dice.length);
  const C3 = new Int8Array(dice.length);
  for (let d = 0; d < dice.length; d++) {
    let best = -1;
    let bc = 0;
    for (let c = 0; c < 12; c++) {
      if (!open[c]) continue;
      const p = pts[c][d];
      let nu = up;
      let b = 0;
      if (c < 6) {
        nu = up + p;
        if (nu >= YACHT_BONUS_AT) {
          if (up < YACHT_BONUS_AT) b = YACHT_BONUS;
          nu = 63;
        }
      }
      const v = p + b + V[((mask | (1 << c)) << 6) | nu];
      if (v > best) {
        best = v;
        bc = c;
      }
    }
    S3[d] = best;
    C3[d] = bc;
  }
  const expect = (S: Float64Array) => {
    const K = new Float64Array(keeps.length);
    for (let k = 0; k < keeps.length; k++) {
      let e = 0;
      for (let t = tStart[k]; t < tStart[k + 1]; t++) e += tP[t] * S[tD[t]];
      K[k] = e;
    }
    return K;
  };
  const bestKeep = (K: Float64Array, d: number) => {
    let b = -1;
    let bk = -1;
    for (let t = sStart[d]; t < sStart[d + 1]; t++)
      if (K[sK[t]] > b + 1e-9) {
        b = K[sK[t]];
        bk = sK[t];
      }
    return bk;
  };
  const cur = [0, 0, 0, 0, 0, 0];
  for (const f of faces) cur[f - 1]++;
  const dIdx = diceOfKeep[keepIdx.get(keyOf(cur))!];
  const cat = YACHT_CATS[C3[dIdx]];
  if (roll >= YACHT_ROLLS) return { hold: null, cat };
  const K2 = expect(S3);
  let K = K2;
  if (roll === 1) {
    const S2 = new Float64Array(dice.length);
    for (let d = 0; d < dice.length; d++) S2[d] = K2[bestKeep(K2, d)];
    K = expect(S2);
  }
  const k = bestKeep(K, dIdx);
  // 전부 잡기 = 지금 적기
  if (keeps[k].n === 5) return { hold: null, cat };
  const want = [...keeps[k].c];
  const hold = faces.map((f) => {
    if (want[f - 1] > 0) {
      want[f - 1]--;
      return true;
    }
    return false;
  });
  return { hold, cat };
}
