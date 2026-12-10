/**
 * 초대키 장부 (전체에 하나뿐인 DO). 가입은 초대키로만.
 *  - 특수 초대키: 그 키로 가입한 계정은 조건(출석 3번 + 가입 6시간)을 채우면 키를 2개 더 만들 수 있다. 만든 키도 특수.
 *  - 일반 초대키: 그 키로 가입한 계정은 키를 만들 수 없다.
 *  - 초대는 관리자 아래 INVITE_DEPTH 단계까지만: 그 깊이의 계정은 키를 만들 수 없다 (트리가 끝없이 늘지 않게).
 *  - 관리자: 트리를 한 단계씩 보기 · 아이디 찾기 · 키 생성 · 계정별 생성 막기/허용(한도 조정) · 안 쓴 키 폐기
 *    · 계정 정지 (하위 트리 전체도 한 번에). 정지 기록('ban:')은 계정 기록과 따로 두어서
 *    계정을 지우고 같은 아이디로 다시 가입해도 풀리지 않는다.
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
  /** 관리자가 만든 키로 가입 = 1, 그 사람이 초대 = 2 … (예전 기록은 처음 볼 때 계산해 채운다) */
  depth?: number;
  /** 출석 조건을 채워 초대자 보상을 이미 처리함 (지우고 다시 가입해도 이어진다) */
  rewarded?: boolean;
}
/** 초대자에게 줄 보상 (받을 때까지 'rw:<초대자>:<초대받은 사람>' 에 둔다) */
export interface InviteReward {
  from: string;
  at: number;
}
export interface Stats {
  attendCount: number;
  createdAt: number;
}

export const INVITE_QUOTA = 2;
export const NEED_ATTEND = 3;
export const NEED_AGE = 6 * 3600_000;
/** 초대 트리 최대 깊이 (관리자 아래 3단계) */
export const INVITE_DEPTH = 3;
export const ADMIN = '@admin';
/** 한 번에 정지할 수 있는 최대 계정 수 (하위 트리 포함) */
export const BAN_MAX = 500;
const PAGE = 50;

export interface Ban {
  at: number;
  /** 하위 트리 정지에 함께 묶인 경우 그 시작 계정 */
  root?: string;
}
export type AcctRow = InviteAcct & { banned: boolean };
export interface KeyNode extends InviteKey {
  acct?: AcctRow;
}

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
  else if ((a.depth ?? 0) >= INVITE_DEPTH) reason = `초대는 ${INVITE_DEPTH}단계까지만 이어질 수 있어서 초대키를 만들 수 없어요.`;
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

  /** 계정의 초대 깊이: 가입에 쓴 키를 만든 사람을 따라 관리자까지 올라간다 */
  private async depthOf(a: InviteAcct | undefined, seen = new Set<string>()): Promise<number> {
    if (!a) return 0;
    if (a.depth !== undefined) return a.depth;
    if (!a.via || seen.has(a.u)) return 0;
    seen.add(a.u);
    const k = await this.getKey(a.via);
    if (!k || k.by === ADMIN) return 1;
    return (await this.depthOf(await this.getAcct(k.by), seen)) + 1;
  }

  private async ensureAcct(u: string, now: number): Promise<InviteAcct> {
    const a = await this.getAcct(u);
    if (a) {
      if (a.depth === undefined) {
        a.depth = await this.depthOf(a);
        await this.ctx.storage.put('a:' + u, a);
      }
      return a;
    }
    const legacy: InviteAcct = { u, via: null, type: 'legacy', at: now, quota: 0, made: [], blocked: false, depth: 0 };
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
      if (await this.ctx.storage.get('ban:' + u)) return { ok: false as const, error: '이용이 정지된 아이디예요.' };
      const now = Date.now();
      k.usedBy = u;
      k.usedAt = now;
      // 같은 아이디를 지우고 다시 가입해도 막힘 · 이미 만든 키 수는 이어진다 (재가입으로 한도를 새로 받지 못하게)
      const prev = await this.getAcct(u);
      const depth = k.by === ADMIN ? 1 : (await this.depthOf(await this.getAcct(k.by))) + 1;
      const a: InviteAcct = { u, via: code, type: k.type, at: now, quota: k.type === 'special' ? INVITE_QUOTA : 0, made: prev?.made ?? [], blocked: prev?.blocked ?? false, depth, ...(prev?.rewarded ? { rewarded: true } : {}) };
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
      if (a && a.via === code && a.made.length === 0 && !a.blocked) await this.ctx.storage.delete('a:' + u);
    });
  }

  /**
   * 초대받은 u 가 출석 조건을 채웠다: 키를 만든 사람(관리자 제외)에게 보상을 하나 쌓는다. 계정마다 한 번만.
   * 보상을 받을 사람의 아이디를 돌려준다 (없으면 null)
   */
  qualify(u: string): Promise<string | null> {
    return this.run(async () => {
      const a = await this.getAcct(u);
      if (!a || a.rewarded) return null;
      a.rewarded = true;
      const k = a.via ? await this.getKey(a.via) : undefined;
      const to = k && k.by !== ADMIN && k.usedBy === u ? k.by : null;
      const banned = to ? (await this.ctx.storage.get<Ban>(['ban:' + u, 'ban:' + to])).size > 0 : false;
      const put: Record<string, unknown> = { ['a:' + u]: a };
      if (to && !banned) put[`rw:${to}:${u}`] = { from: u, at: Date.now() } satisfies InviteReward;
      await this.ctx.storage.put(put);
      return to && !banned ? to : null;
    });
  }

  /** 아직 안 받은 초대 보상 */
  rewards(u: string): Promise<InviteReward[]> {
    return this.run(async () => [...(await this.ctx.storage.list<InviteReward>({ prefix: `rw:${u}:`, limit: 100 })).values()]);
  }

  /** 받은 보상 지우기 */
  ackRewards(u: string, from: string[]): Promise<void> {
    return this.run(async () => {
      if (from.length) await this.ctx.storage.delete(from.slice(0, 128).map((f) => `rw:${u}:${f}`));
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
  /** 정지된 아이디인지 (가입 · 로그인 전에 확인) */
  async isBanned(u: string): Promise<boolean> {
    return !!(await this.ctx.storage.get('ban:' + u));
  }

  private async rows(accts: InviteAcct[]): Promise<AcctRow[]> {
    const bans = new Set<string>();
    for (let i = 0; i < accts.length; i += 128) {
      const m = await this.ctx.storage.get<Ban>(accts.slice(i, i + 128).map((a) => 'ban:' + a.u));
      for (const k of m.keys()) bans.add(k.slice(4));
    }
    return accts.map((a) => ({ ...a, banned: bans.has(a.u) }));
  }

  private async getKeys(codes: string[]): Promise<InviteKey[]> {
    const out: InviteKey[] = [];
    for (let i = 0; i < codes.length; i += 128) {
      const m = await this.ctx.storage.get<InviteKey>(codes.slice(i, i + 128).map((c) => 'k:' + c));
      out.push(...m.values());
    }
    return out;
  }

  /** 관리자가 만든 키 목록 (없으면 한 번만 전체에서 찾아 만든다) */
  private async adminCodes(): Promise<string[]> {
    const have = await this.ctx.storage.get<string[]>('adm');
    if (have) return have;
    const codes: string[] = [];
    let start: string | undefined;
    for (;;) {
      const m = await this.ctx.storage.list<InviteKey>({ prefix: 'k:', limit: 1000, ...(start ? { startAfter: start } : {}) });
      for (const [k, v] of m) {
        start = k;
        if (v.by === ADMIN) codes.push(v.code);
      }
      if (m.size < 1000) break;
    }
    const sorted = (await this.getKeys(codes)).sort((a, b) => a.at - b.at).map((k) => k.code);
    await this.ctx.storage.put('adm', sorted);
    return sorted;
  }

  /** 트리 한 단계: u(또는 '@admin')가 만든 키와 그 키로 가입한 계정. offset 부터 50개 */
  node(u: string, offset = 0) {
    return this.run(async () => {
      const codes = u === ADMIN ? await this.adminCodes() : ((await this.getAcct(u))?.made ?? []);
      const page = codes.slice(offset, offset + PAGE);
      const keys = await this.getKeys(page);
      const accts = (await Promise.all(keys.map((k) => (k.usedBy ? this.getAcct(k.usedBy) : undefined)))).filter(Boolean) as InviteAcct[];
      const rows = new Map((await this.rows(accts)).map((a) => [a.u, a]));
      const nodes: KeyNode[] = keys.map((k) => ({ ...k, ...(k.usedBy && rows.has(k.usedBy) ? { acct: rows.get(k.usedBy) } : {}) }));
      return { nodes, total: codes.length, offset };
    });
  }

  /** 아이디 앞부분으로 계정 찾기 (50개씩) · 초대키 모양이면 그 키 */
  find(q: string, after?: string) {
    return this.run(async () => {
      const code = normCode(q);
      if (/^MX-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
        const k = await this.getKey(code);
        const a = k?.usedBy ? await this.getAcct(k.usedBy) : undefined;
        return { accts: a ? await this.rows([a]) : [], key: k ?? null, next: null };
      }
      const prefix = 'a:' + q.toLowerCase().replace(/[^a-z0-9_]/g, '');
      const m = await this.ctx.storage.list<InviteAcct>({ prefix, limit: PAGE + 1, ...(after ? { startAfter: 'a:' + after } : {}) });
      const list = [...m.values()];
      const more = list.length > PAGE;
      const accts = await this.rows(list.slice(0, PAGE));
      return { accts, key: null, next: more ? accts[accts.length - 1].u : null };
    });
  }

  /** 계정 하나: 기록 · 정지 여부 · 누가 초대했는지 · 하위 계정 수 */
  detail(u: string) {
    return this.run(async () => {
      const a = await this.getAcct(u);
      const ban = (await this.ctx.storage.get<Ban>('ban:' + u)) ?? null;
      const via = a?.via ? ((await this.getKey(a.via)) ?? null) : null;
      return { acct: a ? (await this.rows([a]))[0] : null, ban, via };
    });
  }

  /** u 와 (subtree 면) u 가 초대한 계정들을 따라 내려가며 모은다 */
  private async collect(u: string, subtree: boolean): Promise<string[]> {
    const out = [u];
    if (!subtree) return out;
    const seen = new Set(out);
    for (let i = 0; i < out.length && out.length < BAN_MAX; i++) {
      const a = await this.getAcct(out[i]);
      if (!a?.made.length) continue;
      for (const k of await this.getKeys(a.made))
        if (k.usedBy && !seen.has(k.usedBy) && out.length < BAN_MAX) {
          seen.add(k.usedBy);
          out.push(k.usedBy);
        }
    }
    return out;
  }

  /** 정지 / 해제. 정지하면 그 계정들이 안 쓴 초대키도 폐기한다. 바뀐 아이디들을 돌려준다 */
  setBan(u: string, on: boolean, subtree: boolean) {
    return this.run(async () => {
      const users = await this.collect(u, subtree);
      const now = Date.now();
      let revoked = 0;
      for (let i = 0; i < users.length; i += 64) {
        const part = users.slice(i, i + 64);
        if (!on) {
          await this.ctx.storage.delete(part.map((x) => 'ban:' + x));
          continue;
        }
        const put: Record<string, unknown> = {};
        for (const x of part) put['ban:' + x] = { at: now, ...(x !== u ? { root: u } : {}) } satisfies Ban;
        const accts = (await this.ctx.storage.get<InviteAcct>(part.map((x) => 'a:' + x))).values();
        for (const a of accts) for (const k of await this.getKeys(a.made)) if (!k.usedBy && !k.revoked) put['k:' + k.code] = { ...k, revoked: true } satisfies InviteKey, revoked++;
        await this.ctx.storage.put(put);
      }
      return { users, revoked, capped: users.length >= BAN_MAX };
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
      const adm = await this.adminCodes();
      await this.ctx.storage.put({ ...put, adm: [...adm, ...out.map((k) => k.code)] });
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

  /** 키 메모 고치기 (빈 값이면 지움) */
  setNote(rawCode: string, note: string) {
    return this.run(async () => {
      const code = normCode(rawCode);
      const k = await this.getKey(code);
      if (!k) return { ok: false as const, error: '없는 키예요.' };
      const n = note.trim().slice(0, 60);
      if (n) k.note = n;
      else delete k.note;
      await this.ctx.storage.put('k:' + code, k);
      return { ok: true as const, key: k };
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
