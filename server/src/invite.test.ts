import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
const { eligibility, normCode, INVITE_QUOTA, NEED_AGE } = await import('./invite');
type Acct = Parameters<typeof eligibility>[0];

const acct = (p: Partial<Acct> = {}): Acct => ({ u: 'a', via: 'MX-AAAA-BBBB', type: 'special', at: 0, quota: INVITE_QUOTA, made: [], blocked: false, ...p });

describe('invite', () => {
  it('normalizes codes', () => {
    expect(normCode('mx-abcd-ef23')).toBe('MX-ABCD-EF23');
    expect(normCode(' abcd ef23 ')).toBe('MX-ABCD-EF23');
    expect(normCode('MXABCDEF23')).toBe('MX-ABCD-EF23');
    expect(normCode('abc')).toBe('ABC');
    expect(normCode(undefined)).toBe('');
  });

  it('needs 3 attendances and 6 hours', () => {
    const t0 = 1_000_000;
    expect(eligibility(acct(), { attendCount: 2, createdAt: t0 }, t0 + NEED_AGE).canCreate).toBe(false);
    expect(eligibility(acct(), { attendCount: 3, createdAt: t0 }, t0 + NEED_AGE - 1).canCreate).toBe(false);
    const ok = eligibility(acct(), { attendCount: 3, createdAt: t0 }, t0 + NEED_AGE);
    expect(ok.canCreate).toBe(true);
    expect(ok.left).toBe(2);
  });

  it('normal, blocked and exhausted accounts cannot create', () => {
    const st = { attendCount: 9, createdAt: 0 };
    expect(eligibility(acct({ type: 'normal', quota: 0 }), st, NEED_AGE).reason).toMatch('일반');
    expect(eligibility(acct({ blocked: true }), st, NEED_AGE).canCreate).toBe(false);
    expect(eligibility(acct({ made: ['x', 'y'] }), st, NEED_AGE).canCreate).toBe(false);
    expect(eligibility(acct({ made: ['x', 'y'], quota: 3 }), st, NEED_AGE).canCreate).toBe(true);
    expect(eligibility(acct({ type: 'legacy', quota: 0 }), st, NEED_AGE).canCreate).toBe(false);
  });
});
