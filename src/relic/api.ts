/** 화면 ↔ 서버 (유물). 장부는 서버의 RelicDO 하나뿐이라 화면은 필요할 때 받아 온다 */
import { send } from '../engine/store';
import { createStore } from '../lib/store';
import type { Relic } from './catalog';

export interface RelicStatus {
  left: number;
  total: number;
  mine: number;
  perUser: number;
  price: number;
  resetAt: number;
}
export interface RelicProfile {
  user: string;
  avatar?: string;
  show: (string | null)[];
  relics: Relic[];
  known: boolean;
}
export interface MarketPage {
  total: number;
  items: Relic[];
  avatars: Record<string, Relic | null>;
}
export type MarketSort = 'new' | 'low' | 'high' | 'rare';

const quiet = { quiet: true };

export const relicStatus = () => send<RelicStatus>('relic.status', undefined, quiet);
export const relicMarket = (q: { type?: number; sort?: MarketSort; seller?: string; offset?: number }) => send<MarketPage>('relic.market', q, quiet);
export const relicProfile = (user?: string) => send<RelicProfile>('relic.profile', { user }, quiet);
export const relicSearch = (q: string) => send<string[]>('relic.search', { q }, quiet);

/** 내 계정 (하단 메뉴 대표 유물 · 계정 화면) */
export const mine = createStore<RelicProfile | null>(null);
export async function loadMine() {
  const p = await relicProfile();
  if (p) mine.set(p);
  return p;
}

const after = async <T,>(p: Promise<T | undefined>) => {
  const r = await p;
  if (r !== undefined) void loadMine();
  return r;
};

export const relicDraw = () => after(send<Relic>('relic.draw'));
export const relicBuy = (id: string, price: number) => after(send<{ relic: Relic; seller: string; price: number }>('relic.buy', { id, price }));
export const relicList = (id: string, price: number) => after(send<Relic>('relic.list', { id, price }));
export const relicUnlist = (id: string) => after(send<Relic>('relic.unlist', { id }));
export const relicAvatar = (id: string | null) => after(send('relic.avatar', { id }));
export const relicShowcase = (ids: (string | null)[]) => after(send('relic.showcase', { ids }));
export const relicHide = (id: string, hidden: boolean) => after(send<Relic>('relic.hide', { id, hidden }));
export const relicGrind = (ids: string[]) => after(send<Relic>('relic.grind', { ids }));

/** 대표 유물 */
export const avatarOf = (p: RelicProfile | null | undefined) => (p?.avatar ? p.relics.find((r) => r.id === p.avatar) ?? null : null);
