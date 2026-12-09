/**
 * 애니메이션이 끝날 때까지 지급액을 화면 잔고에서 잠시 숨긴다 (결과 스포일러 방지).
 * 실제 상태는 이미 확정되어 저장됐으므로 새로고침해도 안전하다.
 */
import { createStore, useStore } from '../lib/store';
import type { BetRecord } from '../engine/types';
import { betFx, claim } from '../fx/watch';

export const held = createStore<Record<number, number>>({});
let seq = 0;

/**
 * rec 를 넘기면 release 순간(결과 공개)에 승리/패배 연출이 함께 나간다.
 */
export function hold(amount: number, maxMs = 6000, rec?: Pick<BetRecord, 'id' | 'amount' | 'payout' | 'multiplier' | 'game' | 'max'> | null): () => void {
  if (rec) claim(rec.id);
  // 잔고에는 0.01 단위까지만 들어가므로(끝전은 머니박스) 숨길 금액도 같은 단위로
  amount = Math.floor(amount * 100 + 1e-6) / 100;
  const reveal = () => rec && betFx(rec);
  if (!(amount > 0)) {
    let fired = false;
    if (rec) setTimeout(() => !fired && ((fired = true), reveal()), maxMs);
    return () => {
      if (fired) return;
      fired = true;
      reveal();
    };
  }
  const id = ++seq;
  held.set((h) => ({ ...h, [id]: amount }));
  let done = false;
  const release = () => {
    if (done) return;
    done = true;
    reveal();
    held.set((h) => {
      const n = { ...h };
      delete n[id];
      return n;
    });
  };
  setTimeout(release, maxMs);
  return release;
}

export function useHeld(): number {
  return useStore(held, (h) => Object.values(h).reduce((a, b) => a + b, 0));
}
