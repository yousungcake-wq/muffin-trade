/**
 * 애니메이션이 끝날 때까지 지급액을 화면 잔고에서 잠시 숨긴다 (결과 스포일러 방지).
 * 실제 상태는 이미 확정되어 저장됐으므로 새로고침해도 안전하다.
 */
import { createStore, useStore } from '../lib/store';

export const held = createStore<Record<number, number>>({});
let seq = 0;

export function hold(amount: number, maxMs = 6000): () => void {
  if (!(amount > 0)) return () => {};
  const id = ++seq;
  held.set((h) => ({ ...h, [id]: amount }));
  let done = false;
  const release = () => {
    if (done) return;
    done = true;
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
