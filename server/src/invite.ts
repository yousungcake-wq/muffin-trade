/**
 * 초대키 장부 (전체에 하나뿐인 DO). 가입은 초대키로만.
 *  - 특수 초대키: 그 키로 가입한 계정은 조건(출석 3번 + 가입 6시간)을 채우면 키를 2개 더 만들 수 있다. 만든 키도 특수.
 *  - 일반 초대키: 그 키로 가입한 계정은 키를 만들 수 없다.
 *  - 관리자: 전체 트리 보기 · 키 생성 · 계정별 생성 막기/허용(한도 조정) · 안 쓴 키 폐기.
 */
import { DurableObject } from 'cloudflare:workers';

export type KeyType = 'special' | 'normal';
export interface InviteKey {
  code: string;
  type: KeyType;
  /** 만든 사람 (관리자가 만들었으면 '@admin') */
  by: string;
  at: number;
  note?: string;
  usedBy?: string;
  usedAt?: number;
  revoked?: boolean;
}
export interface InviteAcct {
  u: string;
  /** 가입에 쓴 키 (예전 가입자는 null) */
  via: string | null;
  type: KeyType | 'legacy';
  at: number;
  /** 만들 수 있는 키 수 */
  quota: number;
  made: string[];
  blocked: boolean;
}
export interface Stats {
  attendCount: number;
  createdAt: number;
}

export const INVITE_QUOTA = 2;
export const NEED_ATTEND = 3;
export const NEED_AGE = 6 * 3600_000;
export const ADMIN = '@admin';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const s = [...b].map((x) => ALPHA[x % ALPHA.length]).join('');
  return `MX-${s.slice(0, 4)}-${s.slice(4)}`;
}
export const normCode = (v: unknown) =>
  String(v ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^MX/, '')
    .replace(/^(.{4})(.{4})$/, 'MX-$1-$2');

export interface Eligibility {
  canCreate: boolean;
  left: number;
  reason: string | null;
  attend: number;
  needAttend: number;
  readyAt: number;
}

export function eligibility(a: InviteAcct, st: Stats, now: number): Eligibility {
  const left = Math.max(0, a.quota - a.made.length);
  const readyAt = st.createdAt + NEED_AGE;
  let reason: string | null = null;
  if (a.blocked) reason = '초대키 생성이 막혀 있어요.';
  else if (a.quota <= 0) reason = a.type === 'normal' ? '일반 초대키로 가입한 계정은 초대키를 만들 수 없어요.' : '초대키를 만들 수 없는 계정이에요.';
  else if (left <= 0) reason = '만들 수 있는 초대키를 모두 만들었어요.';
  else if (st.attendCount < NEED_ATTEND) reason = `출석 ${NEED_ATTEND}번이 필요해요 (지금 ${st.attendCount}번).`;
  else if (now < readyAt) reason = '가입하고 6시간이 지나야 만들 수 있어요.';
  return { canCreate: reason === null, left, reason, attend: st.attendCount, needAttend: NEED_ATTEND, readyAt };
}

export class InviteDO extends DurableObject {
  private q: Promise<unknown> = Promise.resolve();
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.q.then(fn);
    this.q = p.catch(() => {});
    return p;
  }
  private getKey = (code: string) => this.ctx.storage.get<InviteKey>('k:' + code);
  private getAcct = (u: string) => this.ctx.storage.get<InviteAcct>('a:' + u);

  private async ensureAcct(u: string, now: number): Promise<InviteAcct> {
    const a = await this.getAcct(u);
    if (a) return a;
    const legacy: InviteAcct = { u, via: null, type: 'legacy', at: now, quota: 0, made: [], blocked: false };
    await this.ctx.storage.put('a:' + u, legacy);
    return legacy;
  }

  /** 가입 직전: 키를 쓰고 계정 기록을 만든다. 가입이 실패하면 release 로 되돌린다 */
  claim(rawCode: string, u: string): Promise<{ ok: true; type: KeyType } | { ok: false; error: string }> {
    return this.run(async () => {
      const code = normCode(rawCode);
      const k = code ? await this.getKey(code) : undefined;
      if (!k || k.revoked) return { ok: false as const, error: '초대키가 올바르지 않아요.' };
      if (k.usedBy) return { ok: false as const, error: '이미 사용된 초대키예요.' };
      const now = Date.now();
      k.usedBy = u;
      k.usedAt = now;
      const a: InviteAcct = { u, via: code, type: k.type, at: now, quota: k.type === 'special' ? INVITE_QUOTA : 0, made: [], blocked: false };
      await this.ctx.storage.put({ ['k:' + code]: k, ['a:' + u]: a });
      return { ok: true as const, type: k.type };
    });
  }

  release(rawCode: string, u: string): Promise<void> {
    return this.run(async () => {
      const code = normCode(rawCode);
      const k = await this.getKey(code);
      if (k && k.usedBy === u) {
        delete k.usedBy;
        delete k.usedAt;
        await this.ctx.storage.put('k:' + code, k);
      }
      const a = await this.getAcct(u);
      if (a && a.via === code && a.made.length === 0) await this.ctx.storage.delete('a:' + u);
    });
  }

  /** 내 초대키 현황 */
  mine(u: string, st: Stats) {
    return this.run(async () => {
      const now = Date.now();
      const a = await this.ensureAcct(u, now);
      const keys = (await Promise.all(a.made.map((c) => this.getKey(c)))).filter(Boolean) as InviteKey[];
      return { acct: a, keys, elig: eligibility(a, st, now) };
    });
  }

  create(u: string, st: Stats) {
    return this.run(async () => {
      const now = Date.now();
      const a = await this.ensureAcct(u, now);
      const e = eligibility(a, st, now);
      if (!e.canCreate) return { ok: false as const, error: e.reason! };
      const k: InviteKey = { code: await this.freshCode(), type: a.type === 'special' ? 'special' : 'normal', by: u, at: now };
      a.made.push(k.code);
      await this.ctx.storage.put({ ['k:' + k.code]: k, ['a:' + u]: a });
      return { ok: true as const, key: k };
    });
  }

  private async freshCode() {
    for (;;) {
      const c = newCode();
      if (!(await this.getKey(c))) return c;
    }
  }

  // ── 관리자 ──
  tree() {
    return this.run(async () => {
      const keys = [...(await this.ctx.storage.list<InviteKey>({ prefix: 'k:' })).values()];
      const accts = [...(await this.ctx.storage.list<InviteAcct>({ prefix: 'a:' })).values()];
      return { keys, accts };
    });
  }

  adminCreate(type: KeyType, count: number, note?: string) {
    return this.run(async () => {
      const now = Date.now();
      const out: InviteKey[] = [];
      const put: Record<string, InviteKey> = {};
      for (let i = 0; i < count; i++) {
        let c = await this.freshCode();
        while (put['k:' + c]) c = await this.freshCode();
        const k: InviteKey = { code: c, type, by: ADMIN, at: now, ...(note ? { note } : {}) };
        put['k:' + c] = k;
        out.push(k);
      }
      await this.ctx.storage.put(put);
      return out;
    });
  }

  setAcct(u: string, p: { blocked?: boolean; quota?: number }) {
    return this.run(async () => {
      const a = await this.ensureAcct(u, Date.now());
      if (p.blocked !== undefined) a.blocked = p.blocked;
      if (p.quota !== undefined) a.quota = Math.max(0, Math.min(1000, Math.floor(p.quota)));
      await this.ctx.storage.put('a:' + u, a);
      return a;
    });
  }

  revoke(rawCode: string) {
    return this.run(async () => {
      const code = normCode(rawCode);
      const k = await this.getKey(code);
      if (!k) return { ok: false as const, error: '없는 키예요.' };
      if (k.usedBy) return { ok: false as const, error: '이미 사용된 키는 폐기할 수 없어요.' };
      k.revoked = true;
      await this.ctx.storage.put('k:' + code, k);
      return { ok: true as const };
    });
  }
}
