import { expect, it } from 'vitest';
import * as R from './games';
import * as T from './trio';
it('every game option has RTP within [98%, 99%]', () => {
const out: string[] = [];
const rec = (n: string, v: number) => { if (v > 0.99 + 1e-9 || v < 0.98) out.push(`${n} ${v.toFixed(5)}`); };
for (const r of R.PLINKO_ROWS) for (const k of ['low','medium','high'] as const) rec(`plinko ${r} ${k}`, R.plinkoRtp(r, k));
for (let p = 1; p <= 10; p++) for (const k of ['classic','low','medium','high'] as const) rec(`keno ${p} ${k}`, R.kenoRtp(p, k));
for (let m = 1; m <= 24; m++) for (let k = 1; k <= 25 - m; k++) { let p = 1; for (let i = 0; i < k; i++) p *= (25 - m - i) / (25 - i); rec(`mines ${m} ${k}`, p * R.minesMultiplier(m, k)); }
for (const lv of R.CHICKEN_LEVELS) { const c = R.CHICKEN[lv]; for (let k = 1; k <= c.lanes; k++) rec(`chicken ${lv} ${k}`, ((25 - c.cars) / 25) ** k * R.chickenMultiplier(lv, k)); }
for (const lv of R.BALLOON_LEVELS) for (let k = 1; k <= R.balloonMax(lv); k++) { let p = 1; for (let i = 0; i < k; i++) p *= (25 - R.BALLOON[lv].pins - i) / (25 - i); rec(`balloon ${lv} ${k}`, p * R.balloonMultiplier(lv, k)); }
for (let m = 1; m <= 9; m++) for (let k = 1; k <= m; k++) { let p = 1; for (let i = 0; i < k; i++) p *= (m - i) / (9 - i); rec(`moles ${m} ${k}`, p * R.molesMultiplier(m, k)); }
for (let k = 1; k <= R.FLIP_MAX; k++) rec(`flip ${k}`, 0.5 ** k * R.flipMultiplier(k));
// viper: exact distribution over rolls 1..6 cashout
for (const lv of R.VIPER_LEVELS) { const b = R.viperBoard(lv); let dist = new Map<string, number>([['0|1', 1]]);
  for (let n = 1; n <= 6; n++) { const nd = new Map<string, number>(); for (const [key, pr] of dist) { const [pos, prod] = key.split('|').map(Number); for (let a = 1; a <= 6; a++) for (let c = 1; c <= 6; c++) { const np = (pos + a + c) % 12; const v = prod * b[np]; if (v === 0) continue; const kk = np + '|' + v; nd.set(kk, (nd.get(kk) ?? 0) + pr / 36); } } dist = nd;
    let e = 0; for (const [key, pr] of dist) e += pr * R.viperMultiplier(Number(key.split('|')[1])); rec(`viper ${lv} ${n}`, e); } }
// dice
for (const t of [2, 10, 50, 90, 98]) rec(`dice under ${t}`, (t * 100 / 10001) * R.diceMultiplier(t));

// booster · gems · dig
rec('booster', T.boosterRtp());
rec('gems', T.gemsRtp());
for (const t of [1.01, 1.5, 2, 3.33, 10, 100, 12345.67, 1e6]) rec(`dig ${t}`, T.digRtp(t));

expect(out).toEqual([]);
});

it('HiLo applies the 1% edge once per streak, not per guess', () => {
  const cards = [{ rank: 2, suit: 0 }, { rank: 5, suit: 0 }, { rank: 9, suit: 1 }, { rank: 9, suit: 2 }];
  const fair = R.hiloFair(cards, ['hi', 'skip', 'hi']);
  expect(fair).toBeCloseTo((13 / 12) * (13 / 5));
  expect(R.hiloMultiplier(fair)).toBe(Math.floor(0.99 * fair * 1e6) / 1e6);
});
