import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
const { eligibility, normCode, INVITE_QUOTA, NEED_AGE, InviteDO } = await import('./invite');
const { newToken, verifyToken } = await import('./auth');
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

  it('초대는 관리자 아래 3단계까지만 (3단계 계정은 키를 못 만든다)', async () => {
    const inv = fakeInvite();
    const st = { attendCount: 9, createdAt: 0 };
    const [root] = await inv.adminCreate('special', 1);
    expect((await inv.claim(root.code, 'alice')).ok).toBe(true);
    const k1 = await inv.create('alice', st);
    expect(k1.ok).toBe(true);
    expect((await inv.claim(k1.ok ? k1.key.code : '', 'bobby')).ok).toBe(true);
    const k2 = await inv.create('bobby', st);
    expect(k2.ok).toBe(true);
    expect((await inv.claim(k2.ok ? k2.key.code : '', 'carol')).ok).toBe(true);
    const k3 = await inv.create('carol', st);
    expect(k3.ok).toBe(false);
    expect(k3.ok ? '' : k3.error).toMatch('3단계');
    expect((await inv.mine('carol', st)).acct.depth).toBe(3);
  });

  it('정지는 계정 삭제 후 재가입으로 풀리지 않고, 하위 트리도 한 번에 정지된다', async () => {
    const inv = fakeInvite();
    const [root] = await inv.adminCreate('special', 1);
    expect((await inv.claim(root.code, 'alice')).ok).toBe(true);
    await inv.setAcct('alice', { quota: 2 });
    // alice 가 키 2개를 만들고 bob 이 그중 하나로 가입
    const st = { attendCount: 9, createdAt: 0 };
    const k1 = (await inv.create('alice', st)) as { ok: true; key: { code: string } };
    const k2 = (await inv.create('alice', st)) as { ok: true; key: { code: string } };
    expect((await inv.claim(k1.key.code, 'bob')).ok).toBe(true);

    const r = await inv.setBan('alice', true, true);
    expect(r.users.sort()).toEqual(['alice', 'bob']);
    expect(r.revoked).toBe(1); // 안 쓴 k2 폐기
    expect((await inv.claim(k2.key.code, 'carol')).ok).toBe(false);

    // 지우고 같은 아이디로 새 키를 받아 다시 가입해도 막힘
    const [spare] = await inv.adminCreate('special', 1);
    const again = await inv.claim(spare.code, 'alice');
    expect(again.ok).toBe(false);
    expect(await inv.isBanned('bob')).toBe(true);

    await inv.setBan('alice', false, true);
    expect(await inv.isBanned('bob')).toBe(false);
    // 재가입해도 이미 만든 키 수는 이어짐
    expect((await inv.claim(spare.code, 'alice')).ok).toBe(true);
    const d = await inv.detail('alice');
    expect(d.acct!.made).toHaveLength(2);
  });

  it('트리는 한 단계씩 50개 단위로, 찾기는 아이디 앞부분으로', async () => {
    const inv = fakeInvite();
    const keys = await inv.adminCreate('normal', 50);
    keys.push(...(await inv.adminCreate('normal', 20)));
    for (let i = 0; i < 60; i++) await inv.claim(keys[i].code, 'user' + String(i).padStart(2, '0'));
    const p0 = await inv.node('@admin', 0);
    expect(p0.total).toBe(70);
    expect(p0.nodes).toHaveLength(50);
    expect(p0.nodes[0].acct?.u).toBe('user00');
    expect((await inv.node('@admin', 50)).nodes).toHaveLength(20);
    const f = await inv.find('user1');
    expect(f.accts.map((a) => a.u)).toHaveLength(10);
    const all = await inv.find('user');
    expect(all.accts).toHaveLength(50);
    expect((await inv.find('user', all.next!)).accts).toHaveLength(10);
    expect((await inv.find(keys[3].code)).accts[0].u).toBe('user03');
  });

  it('초대 보상은 키를 만든 사람에게 한 번만 (관리자 키는 없음)', async () => {
    const inv = fakeInvite();
    const [k] = await inv.adminCreate('special', 1);
    await inv.claim(k.code, 'alice');
    expect(await inv.qualify('alice')).toBeNull();
    const st = { attendCount: 3, createdAt: 0 };
    const made = await inv.create('alice', st);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    await inv.claim(made.key.code, 'bob');
    expect(await inv.qualify('bob')).toBe('alice');
    expect(await inv.qualify('bob')).toBeNull();
    expect((await inv.rewards('alice')).map((r) => r.from)).toEqual(['bob']);
    await inv.ackRewards('alice', ['bob']);
    expect(await inv.rewards('alice')).toEqual([]);
  });

  it('토큰은 서명이 맞아야 통과한다', async () => {
    const { token } = await newToken('alice', 'k1');
    expect(await verifyToken(token, 'k1')).toMatchObject({ username: 'alice' });
    expect(await verifyToken(token, 'k2')).toBeNull();
    expect(await verifyToken(token.replace('alice', 'bobby'), 'k1')).toBeNull();
    expect(await verifyToken('zzzz.' + '0'.repeat(48), 'k1')).toBeNull();
  });
});

/** 저장소를 메모리로 흉내 낸 InviteDO */
function fakeInvite() {
  const m = new Map<string, unknown>();
  const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));
  const storage = {
    async get(k: string | string[]) {
      if (Array.isArray(k)) return new Map(k.filter((x) => m.has(x)).map((x) => [x, clone(m.get(x))]));
      return clone(m.get(k));
    },
    async put(k: string | Record<string, unknown>, v?: unknown) {
      if (typeof k === 'string') m.set(k, clone(v));
      else for (const [a, b] of Object.entries(k)) m.set(a, clone(b));
    },
    async delete(k: string | string[]) {
      for (const x of Array.isArray(k) ? k : [k]) m.delete(x);
    },
    async list(o: { prefix: string; limit?: number; startAfter?: string }) {
      const ks = [...m.keys()].filter((k) => k.startsWith(o.prefix) && (!o.startAfter || k > o.startAfter)).sort();
      return new Map(ks.slice(0, o.limit ?? Infinity).map((k) => [k, clone(m.get(k))]));
    },
  };
  const inv = new (InviteDO as unknown as new () => InstanceType<typeof InviteDO>)();
  (inv as unknown as { ctx: unknown }).ctx = { storage };
  return inv;
}
