/**
 * 서버를 깨우는 'tick' 을 필요한 순간에만 보낸다 (서버는 타이머 없이 쉬어야 무료 한도가 남는다).
 * - 바이너리 만기 직후 · 상자 충전 시각
 * - 선물: 실시간 시세로 지정가 체결/TP·SL 에 닿았을 것 같을 때 바로, 그 밖엔 화면이 보일 때 1분마다
 * - 청산: 실시간 가격(마크 · 최근 체결가 · 호가 중간값 중 하나라도)이 청산가를 넘는 즉시 'liquidate' 를 보낸다.
 *   본인에게 불리하기만 한 요청이라 서버는 시세를 다시 확인하지 않는다.
 * 판정은 언제나 서버가 거래소 데이터로 다시 한다. 여기서는 '지금 확인해 줘' 신호만 보낸다.
 */
import { game, send } from './store';
import { liqPrice, processPrices } from './game';
import { fast, getPrices, market } from '../market/feed';
import { serverNow } from '../net/client';
import type { GameState } from './types';

const MIN_GAP = 2000;
/** 예측으로 보냈는데 서버가 아직 아니라고 하면(마크가격 기준 차이) 이 간격으로만 다시 묻는다 */
const PREDICT_GAP = 5000;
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

  // 실시간 시세로 체결/청산에 닿았는지 미리 살핀다 (상태 사본에서만).
  // 서버처럼 실시간 현재가(최우선 호가 중간값)에 마크-현재가 차이를 더한 값으로도 본다
  // → 마크가격(1초 간격)만 보면 짧게 찍고 돌아온 가격을 놓친다.
  let lastCheck = 0;
  let lastPredict = 0;
  /** 청산 요청을 보낸 포지션 (같은 포지션에 두 번 보내지 않음) */
  const liqSent = new Map<string, number>();
  const checkLiq = (s: GameState) => {
    const m = market.get();
    const live = fast.get();
    const now = Date.now();
    for (const p of Object.values(s.positions)) {
      const key = p.symbol + ':' + p.openedAt + ':' + p.qty;
      const sent = liqSent.get(key);
      if (sent && now - sent < 5000) continue;
      const lp = liqPrice(p);
      const q = live[p.symbol];
      const px = [m.marks[p.symbol], m.tickers[p.symbol]?.last, q && now - q.t < 5000 ? q.p : undefined].filter((x): x is number => x !== undefined && x > 0);
      if (px.some((x) => (p.side === 'long' ? x <= lp : x >= lp))) {
        liqSent.set(key, now);
        void send('liquidate', { symbol: p.symbol }, { quiet: true });
      }
    }
  };
  const check = () => {
    const s = game.get();
    if (!hasFutures(s)) return;
    checkLiq(s);
    const now = Date.now();
    if (now - lastCheck < 300) return;
    lastCheck = now;
    const base = getPrices();
    const live = fast.get();
    const lp: typeof base = {};
    for (const sym of new Set([...Object.keys(s.positions), ...s.orders.map((o) => o.symbol)])) {
      const q = live[sym];
      const b = base[sym];
      if (!q || now - q.t > 5000) continue;
      const basis = b?.mark !== undefined && b?.last !== undefined ? b.mark - b.last : 0;
      lp[sym] = { last: q.p, mark: q.p + basis };
    }
    const lite = () => structuredClone({ ...s, bets: [], trades: [], ledger: [], farm: undefined }) as GameState;
    const hit = processPrices(lite(), base, now).length > 0 || (Object.keys(lp).length > 0 && processPrices(lite(), lp, now).length > 0);
    if (hit && now - lastPredict >= PREDICT_GAP) {
      lastPredict = now;
      last = 0;
      fire();
    }
  };
  market.subscribe(check);
  fast.subscribe(check);

  game.subscribe(plan);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && hasFutures(game.get())) fire();
    plan();
  });
  plan();
}
