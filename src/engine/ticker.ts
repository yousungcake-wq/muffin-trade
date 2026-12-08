/**
 * 서버를 깨우는 'tick' 을 필요한 순간에만 보낸다 (서버는 타이머 없이 쉬어야 무료 한도가 남는다).
 * - 바이너리 만기 직후 · 상자 충전 시각
 * - 선물: 실시간 시세로 지정가 체결/TP·SL/청산에 닿았을 것 같을 때 바로, 그 밖엔 화면이 보일 때 1분마다
 * 판정은 언제나 서버가 거래소 데이터로 다시 한다. 여기서는 '지금 확인해 줘' 신호만 보낸다.
 */
import { game, send } from './store';
import { processPrices } from './game';
import { getPrices, market } from '../market/feed';
import { serverNow } from '../net/client';
import type { GameState } from './types';

const MIN_GAP = 2000;
const FUTURES_IDLE = 60_000;

const hasFutures = (s: GameState) => Object.keys(s.positions).length > 0 || s.orders.length > 0;

export function startTicker() {
  let last = 0;
  let inflight = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const fire = () => {
    const now = Date.now();
    if (inflight || now - last < MIN_GAP) return;
    last = now;
    inflight = true;
    void send('tick', undefined, { quiet: true }).finally(() => (inflight = false));
  };

  const plan = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const s = game.get();
    const now = serverNow();
    let t = Infinity;
    for (const b of s.binary) t = Math.min(t, b.expiresAt + 1200);
    if (s.nextBoxAt !== null) t = Math.min(t, s.nextBoxAt + 300);
    if (hasFutures(s) && !document.hidden) t = Math.min(t, Math.max(last, now) + FUTURES_IDLE);
    if (!Number.isFinite(t)) return;
    timer = setTimeout(
      () => {
        fire();
        plan();
      },
      Math.min(2_000_000_000, Math.max(500, t - now)),
    );
  };

  // 실시간 시세로 체결/청산에 닿았는지 미리 살핀다 (상태 사본에서만)
  let lastCheck = 0;
  market.subscribe(() => {
    const s = game.get();
    if (!hasFutures(s)) return;
    const now = Date.now();
    if (now - lastCheck < 400) return;
    lastCheck = now;
    const copy = structuredClone({ ...s, bets: [], trades: [], ledger: [], farm: undefined }) as GameState;
    if (processPrices(copy, getPrices(), now).length) fire();
  });

  game.subscribe(plan);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && hasFutures(game.get())) fire();
    plan();
  });
  plan();
}
