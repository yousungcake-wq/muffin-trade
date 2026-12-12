/**
 * 유물 특성: 유물마다 게임 하나에 경험치를 더 주는 특성이 1개씩.
 * 유물 id 로 정해지므로 기존 유물도 따로 옮길 것 없이 특성이 생기고, 절대 바뀌지 않는다.
 * 보너스 크기는 유물 희귀도(무드)에 따라. 진열장(6칸)에 올린 유물만 효과가 있고, 게임별 합계는 TRAIT_CAP 까지.
 */
import { moodOf, type Relic } from './catalog';

export type XpGame =
  | 'dice'
  | 'limbo'
  | 'mines'
  | 'hilo'
  | 'plinko'
  | 'keno'
  | 'crash'
  | 'chicken'
  | 'moles'
  | 'flip'
  | 'viper'
  | 'balloon'
  | 'slot'
  | 'yacht'
  | 'blackjack'
  | 'binary'
  | 'futures';

/** 특성이 붙을 수 있는 게임 (DEADLOCK 은 새벽 한정이라 제외). 'yacht' 는 내린 바카라 자리 — 순서를 지켜야 다른 유물의 특성이 안 바뀐다 */
export const TRAIT_GAMES: XpGame[] = ['dice', 'limbo', 'mines', 'hilo', 'plinko', 'keno', 'crash', 'chicken', 'moles', 'flip', 'viper', 'balloon', 'slot', 'yacht', 'blackjack', 'binary', 'futures'];

export const TRAIT_LABEL: Record<XpGame, string> = {
  dice: 'Dice',
  limbo: 'Limbo',
  mines: 'Mines',
  hilo: 'HiLo',
  plinko: 'Plinko',
  keno: 'Keno',
  crash: 'Crash',
  chicken: 'Chicken',
  moles: 'Moles',
  flip: 'Flip',
  viper: 'Viper',
  balloon: 'Balloon',
  slot: 'Slot',
  yacht: 'Yacht',
  blackjack: 'Blackjack',
  binary: '바이너리',
  futures: '선물',
};

/** 무드(일반 … 신화)별 추가 XP % */
export const TRAIT_PCT = [5, 8, 12, 16, 20, 25];
/** 같은 게임 보너스 합계 상한 % */
export const TRAIT_CAP = 50;

function fnv(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export interface Trait {
  game: XpGame;
  pct: number;
}

export function traitOf(r: Pick<Relic, 'id' | 'type' | 'model' | 'bg' | 'sym'>): Trait {
  return { game: TRAIT_GAMES[fnv('trait:' + r.id) % TRAIT_GAMES.length], pct: TRAIT_PCT[moodOf(r)] ?? TRAIT_PCT[0] };
}

/** 진열장 유물들 → 게임별 추가 XP % (상한 적용) */
export function boostsOf(relics: Pick<Relic, 'id' | 'type' | 'model' | 'bg' | 'sym'>[]): Partial<Record<XpGame, number>> {
  const out: Partial<Record<XpGame, number>> = {};
  for (const r of relics) {
    const t = traitOf(r);
    out[t.game] = Math.min(TRAIT_CAP, (out[t.game] ?? 0) + t.pct);
  }
  return out;
}
