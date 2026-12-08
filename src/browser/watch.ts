/**
 * 영상 시청 보너스: 브라우저에서 영상이 재생되는 동안 30초마다 서버에 신호를 보낸다.
 * 시간 계산과 지급은 서버(watchTick)가 한다. 재생이 시작될 때·멈출 때도 한 번씩 보낸다.
 */
import { send } from '../engine/store';
import { WATCH_TICK_MS } from '../engine/game';
import { browserAvailable, panel } from './panel';

let timer: ReturnType<typeof setInterval> | null = null;
const tick = () => void send('watchTick', undefined, { quiet: true });

const watching = () => {
  const p = panel.get();
  return p.playing && p.hasVideo && p.mode !== 'hidden';
};

export function startWatchBonus() {
  if (!browserAvailable) return;
  let on = false;
  const sync = () => {
    const now = watching();
    if (now === on) return;
    on = now;
    // 시작: 기준 시각을 남김 / 멈춤: 마지막 구간을 더함
    tick();
    if (timer) clearInterval(timer);
    timer = now ? setInterval(tick, WATCH_TICK_MS) : null;
  };
  panel.subscribe(sync);
  sync();
}
