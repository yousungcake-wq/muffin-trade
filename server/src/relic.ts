/**
 * 유물 장부 DO (전체에 하나). 로직은 src/relic/book.ts, 여기는 저장 · 줄 세우기 · 판매자 알림만.
 * 요청은 한 줄로 처리하므로 하루 20개 · 1인 4개가 동시에 눌러도 넘치지 않는다.
 */
import { DurableObject } from 'cloudflare:workers';
import { RelicBook, RelicError, type Credit, type DayState, type Profile } from '../../src/relic/book';
import type { Relic } from '../../src/relic/catalog';
import type { Env } from './user';

const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export type RelicRes<T> = { ok: true; v: T } | { ok: false; error: string };

export class RelicDO extends DurableObject<Env> {
  private book!: RelicBook;
  private q: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const relics = [...(await ctx.storage.list<Relic>({ prefix: 'r:' })).values()];
      const profiles = Object.fromEntries([...(await ctx.storage.list<Profile>({ prefix: 'p:' }))].map(([k, v]) => [k.slice(2), v]));
      const credits = [...(await ctx.storage.list<Credit>({ prefix: 'c:' })).values()];
      const meta = await ctx.storage.get<{ nos: number[]; day: DayState; users: string[] }>('meta');
      this.book = new RelicBook({ relics, profiles, credits, ...meta });
    });
  }

  /** 한 줄로 처리하고, 성공하면 바뀐 것만 저장. 실패(RelicError)는 오류 문구로 돌려준다 */
  private run<T>(fn: (b: RelicBook, now: number) => T): Promise<RelicRes<T>> {
    const p = this.q.then(async () => {
      const b = this.book;
      const now = Date.now();
      try {
        b.rollover(now, rnd);
        const v = fn(b, now);
        await this.save();
        return { ok: true as const, v };
      } catch (e) {
        // 실패한 요청이 장부를 반쯤 바꿨을 수 있으니 저장된 상태로 되돌린다
        b.dirty.clear();
        if (e instanceof RelicError) {
          await this.reload();
          return { ok: false as const, error: e.message };
        }
        console.error('relic', e);
        await this.reload();
        return { ok: false as const, error: '서버에서 문제가 생겼어요. 잠시 후 다시 시도해 주세요.' };
      }
    });
    this.q = p.catch(() => undefined);
    return p;
  }

  private async reload() {
    const s = this.ctx.storage;
    const relics = [...(await s.list<Relic>({ prefix: 'r:' })).values()];
    const profiles = Object.fromEntries([...(await s.list<Profile>({ prefix: 'p:' }))].map(([k, v]) => [k.slice(2), v]));
    const credits = [...(await s.list<Credit>({ prefix: 'c:' })).values()];
    const meta = await s.get<{ nos: number[]; day: DayState; users: string[] }>('meta');
    this.book = new RelicBook({ relics, profiles, credits, ...meta });
  }

  private async save() {
    const b = this.book;
    if (!b.dirty.size) return;
    const put: Record<string, unknown> = {};
    const del: string[] = [];
    for (const k of b.dirty) {
      const id = k.slice(2);
      const v = k === 'meta' ? b.meta() : k.startsWith('r:') ? b.relics.get(id) : k.startsWith('p:') ? b.profiles.get(id) : b.credits.get(id);
      if (v === undefined) del.push(k);
      else put[k] = v;
    }
    b.dirty.clear();
    // 한 번에 128개까지
    const entries = Object.entries(put);
    for (let i = 0; i < entries.length; i += 128) await this.ctx.storage.put(Object.fromEntries(entries.slice(i, i + 128)));
    if (del.length) await this.ctx.storage.delete(del);
  }

  private notify(user: string) {
    const stub = this.env.USER.get(this.env.USER.idFromName('u:' + user));
    this.ctx.waitUntil(stub.relicNotify().catch((e: unknown) => console.error('relic notify', e)));
  }

  // RPC 는 프로토타입 메서드만 보이므로 화살표 필드로 쓰지 말 것
  status(u: string) {
    return this.run((b, now) => b.status(u, now));
  }
  draw(u: string) {
    return this.run((b, now) => b.draw(u, now, rnd));
  }
  list(u: string, id: string, price: number) {
    return this.run((b, now) => b.list(u, id, price, now));
  }
  unlist(u: string, id: string) {
    return this.run((b) => b.unlist(u, id));
  }
  async buy(u: string, id: string, price: number) {
    const r = await this.run((b, now) => b.buy(u, id, price, now));
    if (r.ok && r.v.credit) this.notify(r.v.seller);
    return r;
  }
  grind(u: string, ids: string[]) {
    return this.run((b, now) => b.grind(u, ids, now, rnd));
  }
  /** 관리자: 시스템 유물 count 개를 거래소에 400–1,000 USDT 로 올린다 */
  seed(count: number) {
    return this.run((b, now) => b.seed(count, now, rnd));
  }
  avatar(u: string, id: string | null) {
    return this.run((b) => b.setAvatar(u, id));
  }
  showcase(u: string, ids: (string | null)[]) {
    return this.run((b) => b.setShowcase(u, ids));
  }
  hide(u: string, id: string, hidden: boolean) {
    return this.run((b) => b.setHidden(u, id, hidden));
  }
  profile(viewer: string, u: string) {
    return this.run((b) => b.profile(viewer, u));
  }
  market(q: Parameters<RelicBook['market']>[0]) {
    return this.run((b) => b.market(q));
  }
  search(p: string) {
    return this.run((b) => b.search(p));
  }
  shown(u: string) {
    return this.run((b) => b.shown(u));
  }
  pending(u: string) {
    return this.run((b) => b.pending(u));
  }
  ack(u: string, ids: string[]) {
    return this.run((b) => b.ack(u, ids));
  }
}
