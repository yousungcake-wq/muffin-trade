import { describe, expect, it } from 'vitest';
import { applyPatch, makePatch } from './protocol';

describe('patch', () => {
  it('보낸 변경분을 적용하면 같은 상태가 된다', () => {
    const a = { balance: 10, bets: [{ id: 'b2' }, { id: 'b1' }], active: { mines: { x: 1 } }, farm: { gold: 1 } } as Record<string, unknown>;
    const b = { balance: 12, bets: [{ id: 'b4' }, { id: 'b3' }, { id: 'b2' }, { id: 'b1' }], active: {} } as Record<string, unknown>;
    const p = makePatch(a, b)!;
    expect((p.bets as { $add: unknown[] }).$add).toHaveLength(2);
    expect(p.farm).toEqual({ $del: 1 });
    expect(applyPatch(a, p)).toEqual(b);
  });
  it('바뀐 게 없으면 null', () => {
    expect(makePatch({ a: 1 }, { a: 1 })).toBeNull();
  });
  it('목록 최대 길이를 지킨다', () => {
    const prev = { bets: Array.from({ length: 500 }, (_, i) => ({ id: 'x' + i })) };
    const next = { bets: [{ id: 'new' }, ...prev.bets.slice(0, 499)] };
    const out = applyPatch(prev, makePatch(prev, next)!);
    expect(out.bets).toHaveLength(500);
    expect(out).toEqual(next);
  });
});
