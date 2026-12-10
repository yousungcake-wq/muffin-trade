/**
 * 유물 장부 — 전체 사용자가 함께 쓰는 단 하나의 기록 (서버 RelicDO 가 들고 있음).
 * 저장소와 분리된 순수 로직이라 테스트에서 그대로 돌린다. 바뀐 키는 dirty 에 모인다.
 *
 * 돈(USDT)은 여기 없다. 잔고는 각자의 UserDO 에 있고,
 *  - 뽑기·구매: 구매자 UserDO 가 먼저 잔고를 확인·차감한 뒤 여기를 부르고, 실패하면 차감을 버린다.
 *  - 판매 대금: 여기 credits 에 쌓이고, 판매자 UserDO 가 가져가 반영한 뒤 ack 한다 (같은 id 는 한 번만).
 */
import { DAY, DAY_OFFSET } from '../engine/config';
import {
  BACKDROPS,
  MATERIALS,
  RELIC_DAILY,
  RELIC_GRIND,
  RELIC_PER_USER,
  RELIC_PRICE,
  RELIC_PRICE_MAX,
  RELIC_PRICE_MIN,
  RELIC_RESALE_LOCK,
  RELIC_SYS_MAX,
  RELIC_SYS_MIN,
  SHOWCASE,
  SYMBOLS,
  SYSTEM_SELLER,
  TYPES,
  pick,
  relicOdds,
  relicTitle,
  sellerGets,
  type Relic,
} from './catalog';

export class RelicError extends Error {}

export interface DayState {
  key: string;
  minted: number;
  by: Record<string, number>;
}
export interface Profile {
  avatar?: string;
  show: (string | null)[];
}
export interface Credit {
  id: string;
  user: string;
  amount: number;
  note: string;
  at: number;
}
export interface Snapshot {
  relics: Relic[];
  nos?: number[];
  day?: DayState;
  profiles?: Record<string, Profile>;
  credits?: Credit[];
  users?: string[];
}

/** 오늘 남은 수량을 시스템이 대신 뽑을 때 몇 일 전까지 따라잡을지 (오래 비어 있어도 거래소가 넘치지 않게) */
const CATCHUP_DAYS = 3;

export const relicDay = (t: number) => new Date(t + DAY_OFFSET).toISOString().slice(0, 10);
const dayStart = (t: number) => Math.floor((t + DAY_OFFSET) / DAY) * DAY - DAY_OFFSET;
export const nextRelicDay = (t: number) => dayStart(t) + DAY;

export type Rnd = () => number;

export class RelicBook {
  relics = new Map<string, Relic>();
  nos: number[] = TYPES.map(() => 0);
  day: DayState = { key: '', minted: 0, by: {} };
  profiles = new Map<string, Profile>();
  credits = new Map<string, Credit>();
  /** 검색용: 유물을 가졌거나 가졌던 사람 */
  users = new Set<string>();
  /** 저장해야 할 키: 'r:<id>' · 'p:<user>' · 'c:<id>' · 'meta' */
  dirty = new Set<string>();

  constructor(snap?: Snapshot) {
    if (!snap) return;
    for (const r of snap.relics) this.relics.set(r.id, r);
    if (snap.nos) this.nos = TYPES.map((_, i) => snap.nos![i] ?? 0);
    if (snap.day) this.day = snap.day;
    for (const [u, p] of Object.entries(snap.profiles ?? {})) this.profiles.set(u, p);
    for (const c of snap.credits ?? []) this.credits.set(c.id, c);
    for (const u of snap.users ?? []) this.users.add(u);
    for (const r of this.relics.values()) if (r.owner !== SYSTEM_SELLER) this.users.add(r.owner);
  }

  private touch(r: Relic) {
    this.dirty.add('r:' + r.id);
  }

  private newId(rnd: Rnd) {
    let id = '';
    do id = Array.from({ length: 10 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(rnd() * 36)]).join('');
    while (this.relics.has(id));
    return id;
  }

  private mint(owner: string, via: Relic['via'], now: number, rnd: Rnd): Relic {
    const type = pick(TYPES, rnd());
    const no = (this.nos[type] = (this.nos[type] ?? 0) + 1);
    const r: Relic = {
      id: this.newId(rnd),
      type,
      model: pick(MATERIALS, rnd()),
      bg: pick(BACKDROPS, rnd()),
      sym: pick(SYMBOLS, rnd()),
      no,
      owner,
      mintedAt: now,
      via,
    };
    this.relics.set(r.id, r);
    this.touch(r);
    this.dirty.add('meta');
    if (owner !== SYSTEM_SELLER) this.users.add(owner);
    return r;
  }

  /** 날이 바뀌었으면: 지난날 못 뽑힌 수량을 시스템이 뽑아 거래소에 올리고 새날을 시작 */
  rollover(now: number, rnd: Rnd) {
    const today = relicDay(now);
    if (this.day.key === today) return;
    if (this.day.key) {
      let left = Math.max(0, RELIC_DAILY - this.day.minted);
      // 기록된 날 다음부터 어제까지 아무도 안 온 날도 (최근 며칠만) 채운다
      const gap = Math.round((Date.parse(today) - Date.parse(this.day.key)) / DAY) - 1;
      left += Math.min(CATCHUP_DAYS - 1, Math.max(0, gap)) * RELIC_DAILY;
      for (let i = 0; i < left; i++) {
        const r = this.mint(SYSTEM_SELLER, 'system', now, rnd);
        r.price = RELIC_SYS_MIN + Math.floor(rnd() * (RELIC_SYS_MAX - RELIC_SYS_MIN + 1));
        r.listedAt = now;
      }
    }
    this.day = { key: today, minted: 0, by: {} };
    this.dirty.add('meta');
  }

  status(user: string, now: number) {
    return {
      left: Math.max(0, RELIC_DAILY - this.day.minted),
      total: RELIC_DAILY,
      mine: this.day.by[user] ?? 0,
      perUser: RELIC_PER_USER,
      price: RELIC_PRICE,
      resetAt: nextRelicDay(now),
    };
  }

  /** 관리자 · 거래소에 호가 채우기: count 개의 시스템 유물을 400–1,000 USDT 로 등록. 하루 수량과 별개 */
  seed(count: number, now: number, rnd: Rnd): number {
    const n = Math.max(0, Math.min(200, Math.floor(count)));
    for (let i = 0; i < n; i++) {
      const r = this.mint(SYSTEM_SELLER, 'system', now, rnd);
      r.price = RELIC_SYS_MIN + Math.floor(rnd() * (RELIC_SYS_MAX - RELIC_SYS_MIN + 1));
      r.listedAt = now;
    }
    return n;
  }

  draw(user: string, now: number, rnd: Rnd): Relic {
    this.rollover(now, rnd);
    if (this.day.minted >= RELIC_DAILY) throw new RelicError('오늘의 유물이 모두 나갔어요. 자정(KST)에 다시 열려요.');
    if ((this.day.by[user] ?? 0) >= RELIC_PER_USER) throw new RelicError(`오늘은 ${RELIC_PER_USER}번까지 뽑을 수 있어요.`);
    this.day.minted++;
    this.day.by[user] = (this.day.by[user] ?? 0) + 1;
    return this.mint(user, 'draw', now, rnd);
  }

  /** 갈아버리기: 내 유물 RELIC_GRIND 개를 없애고 무료로 1번 뽑는다. 하루 수량 · 1인 한도에 들어가지 않는다.
   *  갈린 것 중 재판매 잠금이 남은 게 있으면 새 유물이 그 잠금을 이어받는다 (잠금 우회 방지) */
  grind(user: string, ids: string[], now: number, rnd: Rnd): Relic {
    if (!Array.isArray(ids) || ids.length !== RELIC_GRIND || new Set(ids).size !== RELIC_GRIND) throw new RelicError(`서로 다른 유물 ${RELIC_GRIND}개를 골라 주세요.`);
    const list = ids.map((id) => this.own(user, id));
    if (list.some((r) => r.price !== undefined)) throw new RelicError('판매 중인 유물은 갈 수 없어요. 판매를 먼저 취소해 주세요.');
    const lock = Math.max(0, ...list.map((r) => r.lockUntil ?? 0));
    for (const r of list) {
      this.detach(user, r.id);
      this.relics.delete(r.id);
      this.touch(r);
    }
    const r = this.mint(user, 'grind', now, rnd);
    if (lock > now) r.lockUntil = lock;
    return r;
  }

  private own(user: string, id: string): Relic {
    const r = this.relics.get(id);
    if (!r || r.owner !== user) throw new RelicError('내 유물이 아니에요.');
    return r;
  }

  list(user: string, id: string, price: number, now: number) {
    const r = this.own(user, id);
    if (!Number.isFinite(price) || price < RELIC_PRICE_MIN || price > RELIC_PRICE_MAX) throw new RelicError(`가격은 ${RELIC_PRICE_MIN}–${RELIC_PRICE_MAX.toLocaleString()} USDT 사이로 정해 주세요.`);
    if (Math.abs(price * 100 - Math.round(price * 100)) > 1e-6) throw new RelicError('가격은 0.01 USDT 단위까지만 정할 수 있어요.');
    if (r.lockUntil && now < r.lockUntil) throw new RelicError('산 지 24시간이 지나야 다시 팔 수 있어요.');
    r.price = Math.round(price * 100) / 100;
    r.listedAt = now;
    this.touch(r);
    return r;
  }

  unlist(user: string, id: string) {
    const r = this.own(user, id);
    delete r.price;
    delete r.listedAt;
    this.touch(r);
    return r;
  }

  /** 구매: expect 는 구매자가 본 가격 (그사이 가격이 바뀌었으면 거절) */
  buy(user: string, id: string, expect: number, now: number): { relic: Relic; seller: string; price: number; credit?: Credit } {
    const r = this.relics.get(id);
    if (!r || r.price === undefined) throw new RelicError('이미 팔렸거나 판매가 취소된 유물이에요.');
    if (r.owner === user) throw new RelicError('내가 올린 유물은 살 수 없어요.');
    if (Math.abs(r.price - expect) > 1e-9) throw new RelicError('가격이 바뀌었어요. 다시 확인해 주세요.');
    const seller = r.owner;
    const price = r.price;
    this.detach(seller, id);
    r.owner = user;
    delete r.price;
    delete r.listedAt;
    delete r.hidden;
    r.lockUntil = now + RELIC_RESALE_LOCK;
    this.touch(r);
    this.users.add(user);
    let credit: Credit | undefined;
    if (seller !== SYSTEM_SELLER) {
      credit = { id: 'c' + r.id + now.toString(36), user: seller, amount: sellerGets(price), note: `유물 판매 · ${relicTitle(r)}`, at: now };
      this.credits.set(credit.id, credit);
      this.dirty.add('c:' + credit.id);
    }
    return { relic: r, seller, price, credit };
  }

  /** 넘겨준 유물을 대표·진열에서 뺀다 */
  private detach(user: string, id: string) {
    const p = this.profiles.get(user);
    if (!p) return;
    let ch = false;
    if (p.avatar === id) {
      delete p.avatar;
      ch = true;
    }
    p.show = p.show.map((x) => {
      if (x === id) ch = true;
      return x === id ? null : x;
    });
    if (ch) this.dirty.add('p:' + user);
  }

  private prof(user: string): Profile {
    let p = this.profiles.get(user);
    if (!p) {
      p = { show: Array(SHOWCASE).fill(null) };
      this.profiles.set(user, p);
    }
    return p;
  }

  setAvatar(user: string, id: string | null) {
    if (id) this.own(user, id);
    const p = this.prof(user);
    if (id) p.avatar = id;
    else delete p.avatar;
    this.dirty.add('p:' + user);
    return p;
  }

  setShowcase(user: string, ids: (string | null)[]) {
    if (!Array.isArray(ids) || ids.length > SHOWCASE) throw new RelicError('진열장 칸이 올바르지 않아요.');
    const clean = Array.from({ length: SHOWCASE }, (_, i) => (typeof ids[i] === 'string' ? (ids[i] as string) : null));
    const seen = new Set<string>();
    for (const id of clean) {
      if (!id) continue;
      if (seen.has(id)) throw new RelicError('같은 유물을 두 칸에 둘 수 없어요.');
      seen.add(id);
      const r = this.own(user, id);
      if (r.hidden) throw new RelicError('숨긴 유물은 진열장에 놓을 수 없어요.');
    }
    const p = this.prof(user);
    p.show = clean;
    this.dirty.add('p:' + user);
    return p;
  }

  setHidden(user: string, id: string, hidden: boolean) {
    const r = this.own(user, id);
    if (hidden) {
      r.hidden = true;
      this.detach(user, id);
    } else delete r.hidden;
    this.touch(r);
    return r;
  }

  /** 진열장에 놓인 내 유물 (특성 계산용) */
  shown(user: string): Relic[] {
    const p = this.profiles.get(user);
    if (!p) return [];
    return p.show.map((id) => (id ? this.relics.get(id) : undefined)).filter((r): r is Relic => !!r && r.owner === user && !r.hidden);
  }

  /** 계정 화면: 숨긴 유물은 본인에게만 */
  profile(viewer: string, user: string) {
    const mine = viewer === user;
    const relics = [...this.relics.values()].filter((r) => r.owner === user && (mine || !r.hidden)).sort((a, b) => b.mintedAt - a.mintedAt);
    const p: Profile = this.profiles.get(user) ?? { show: Array(SHOWCASE).fill(null) };
    return { user, avatar: p.avatar, show: p.show, relics, known: this.users.has(user) };
  }

  /** 대표 유물만 (판매자 표시 등) */
  avatars(users: string[]): Record<string, Relic | null> {
    const out: Record<string, Relic | null> = {};
    for (const u of users.slice(0, 100)) {
      const a = this.profiles.get(u)?.avatar;
      out[u] = (a && this.relics.get(a)) || null;
    }
    return out;
  }

  market(q: { type?: number; sort?: 'new' | 'low' | 'high' | 'rare'; seller?: string; offset?: number }) {
    let list = [...this.relics.values()].filter((r) => r.price !== undefined);
    if (typeof q.type === 'number' && q.type >= 0) list = list.filter((r) => r.type === q.type);
    if (q.seller) list = list.filter((r) => r.owner === q.seller);
    const sort = q.sort ?? 'new';
    list.sort((a, b) =>
      sort === 'low' ? a.price! - b.price! : sort === 'high' ? b.price! - a.price! : sort === 'rare' ? relicOdds(a) - relicOdds(b) || a.no - b.no : (b.listedAt ?? 0) - (a.listedAt ?? 0),
    );
    const offset = Math.max(0, Math.floor(q.offset ?? 0));
    const page = list.slice(offset, offset + 60);
    return { total: list.length, items: page, avatars: this.avatars([...new Set(page.map((r) => r.owner))]) };
  }

  search(prefix: string) {
    const p = prefix.toLowerCase();
    const out: string[] = [];
    for (const u of this.users) if (u.startsWith(p)) out.push(u);
    out.sort();
    return out.slice(0, 20);
  }

  pending(user: string): Credit[] {
    return [...this.credits.values()].filter((c) => c.user === user);
  }

  ack(user: string, ids: string[]) {
    for (const id of ids) {
      const c = this.credits.get(id);
      if (c && c.user === user) {
        this.credits.delete(id);
        this.dirty.add('c:' + id);
      }
    }
  }

  meta() {
    return { nos: this.nos, day: this.day, users: [...this.users] };
  }
}
