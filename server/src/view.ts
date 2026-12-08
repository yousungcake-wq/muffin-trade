/**
 * 클라이언트에 보내는 상태에서 아직 공개되면 안 되는 값을 가린다.
 * - 현재 서버 시드 (해시만 공개, 시드 교체 때 previous 로 공개)
 * - 진행 중 마인 배치 · 치킨 사고 차선 · 플립 남은 동전 · 크래시 폭발 배당
 */
import type { GameState } from '../../src/engine/types';

export function viewState(s: GameState): GameState {
  // lastSeen 은 서버 내부용 (가격 확인 시각) — 바뀔 때마다 보내지 않도록 가린다
  const v: GameState = { ...s, lastSeen: 0, fair: { ...s.fair, serverSeed: '' }, active: { ...s.active } };
  const a = v.active;
  if (a.mines) a.mines = { ...a.mines, layout: [] };
  if (a.chicken) a.chicken = { ...a.chicken, death: -1 };
  if (a.flip) a.flip = { ...a.flip, coins: a.flip.coins.slice(0, a.flip.picks.length) };
  if (a.crash) a.crash = { ...a.crash, crashPoint: 0 };
  return v;
}

export function hideRound<T extends object>(r: T): T {
  const o = { ...r } as Record<string, unknown>;
  if ('layout' in o) o.layout = [];
  if ('death' in o) o.death = -1;
  if ('coins' in o && 'picks' in o) o.coins = (o.coins as number[]).slice(0, (o.picks as number[]).length);
  if ('crashPoint' in o) o.crashPoint = 0;
  return o as T;
}
