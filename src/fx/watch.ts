/**
 * 게임 상태를 지켜보다가 결과가 "공개되는 순간"에 연출을 건다.
 * - 애니메이션이 있는 카지노 게임: hold(…, rec) 의 release 시점
 * - 그 밖(캐시아웃 · 크래시 자동 캐시아웃 · 바이너리 만기): 기록이 생기는 즉시
 * - 선물: 익절/손절/청산 체결 기록
 */
import { game } from '../engine/store';
import { createStore, useStore } from '../lib/store';
import type { BetRecord, TradeRecord } from '../engine/types';
import { celebrate, lost } from './fx';

const claimed = new Set<string>();
const shown = new Set<string>();

/**
 * 애니메이션이 끝나기 전의 결과(베팅 기록) id. 최근 결과 칩 · 베팅 내역에서 숨겨서
 * '이미 정해진 결과' 가 먼저 보이지 않게 한다. 공개(betFx) 순간 빠진다.
 */
export const unrevealed = createStore<ReadonlySet<string>>(new Set());
const setHidden = (id: string, on: boolean) =>
  unrevealed.set((s) => {
    if (s.has(id) === on) return s;
    const n = new Set(s);
    if (on) n.add(id);
    else n.delete(id);
    return n;
  });
/** 그 결과가 화면에 공개되면 (이미 공개됐으면 바로) 실행 */
export function whenRevealed(id: string | undefined, fn: () => void) {
  if (!id) return fn();
  // 기록이 상태에 막 들어온 같은 틱에는 아직 숨김 표시 전일 수 있어 한 박자 뒤에 본다
  setTimeout(() => {
    if (!unrevealed.get().has(id)) return fn();
    const off = unrevealed.subscribe(() => {
      if (unrevealed.get().has(id)) return;
      off();
      fn();
    });
  }, 0);
}

/** 아직 공개 전인 기록을 뺀 목록 */
export function useRevealed<T extends { id: string }>(list: T[]): T[] {
  const hid = useStore(unrevealed, (s) => s);
  return hid.size ? list.filter((b) => !hid.has(b.id)) : list;
}

/** 결과 하나에 대한 연출 (한 번만) */
export function betFx(rec: Pick<BetRecord, 'id' | 'amount' | 'payout' | 'multiplier' | 'game'> & { max?: boolean }) {
  setHidden(rec.id, false);
  if (shown.has(rec.id)) return;
  shown.add(rec.id);
  if (rec.payout > rec.amount + 1e-9) {
    const mult = rec.multiplier || rec.payout / rec.amount;
    // MAX WIN 은 배너급(×10 이상)일 때만 (두더지 1마리·케노 1개처럼 쉬운 설정의 '최대' 는 제외)
    celebrate({ amount: rec.payout - rec.amount, mult, max: !!rec.max && mult >= 10 });
  } else if (rec.payout < rec.amount - 1e-9) {
    // 림보(버튼의 '퉁' 하나)와 플링코(바닥 소리)는 패배음을 따로 내지 않는다
    lost({ heavy: rec.game === 'mines' || rec.game === 'chicken' || rec.game === 'crash', silent: rec.game === 'limbo' || rec.game === 'plinko' || rec.game === 'deadlock' });
  }
}

/** hold() 가 공개 시점을 직접 알리겠다고 표시 */
export function claim(id: string) {
  claimed.add(id);
}

function tradeFx(t: TradeRecord) {
  if (t.action === 'liquidation') return lost({ heavy: true });
  if (t.action === 'open' || t.action === 'add') return;
  if (t.pnl > 0) {
    const margin = (t.qty * t.price) / Math.max(1, t.leverage);
    celebrate({ amount: t.pnl, mult: 1 + t.pnl / Math.max(1e-9, margin), noCombo: true, label: t.action === 'tp' ? '익절' : undefined });
  } else if (t.pnl < 0) lost({ silent: t.action !== 'sl' });
}

let started = false;
export function startFxWatch() {
  if (started) return;
  started = true;
  let s0 = game.get();
  const knownBets = new Set(s0.bets.map((b) => b.id));
  const knownTrades = new Set(s0.trades.map((t) => t.id));
  game.subscribe(() => {
    const s = game.get();
    if (s === s0) return;
    const prev = s0;
    s0 = s;
    const now = Date.now();
    if (s.bets !== prev.bets) {
      for (const b of s.bets.slice(0, 50)) {
        if (knownBets.has(b.id)) continue;
        knownBets.add(b.id);
        if (now - b.time > 5000) continue; // 오프라인 정산분은 조용히
        // 화면이 그려지기 전에(이 구독은 화면보다 먼저 불린다) 일단 숨겨 둔다
        if (!shown.has(b.id)) setHidden(b.id, true);
        // hold() 는 같은 틱의 마이크로태스크에서 claim 하므로 한 박자 뒤에 확인
        setTimeout(() => {
          if (!claimed.has(b.id)) betFx(b);
        }, 0);
        // 어떤 경우에도 오래 숨기지는 않는다
        setTimeout(() => setHidden(b.id, false), 310_000);
      }
    }
    if (s.trades !== prev.trades) {
      for (const t of s.trades.slice(0, 30)) {
        if (knownTrades.has(t.id)) continue;
        knownTrades.add(t.id);
        if (now - t.time > 5000) continue;
        tradeFx(t);
      }
    }
  });
}
