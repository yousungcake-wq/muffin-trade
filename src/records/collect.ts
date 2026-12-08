/** 내보낼 기록 모으기: 지갑 요약 · 사용 기록 전부 · 최근 500게임 · 거래/입출금 내역 · 진행 중인 것 · 기기 정보 */
import { activity } from './activity';
import { recent, settings } from '../browser/panel';
import { game } from '../engine/store';
import { getPrices } from '../market/feed';
import { accountOf } from '../ui';
import { APP_VERSION, isNative } from '../native';
import { getUsername } from '../net/auth';

const SKIP = new Set(['muffin-trade:token']);

export async function collect() {
  const s = game.get();
  const prices = getPrices();
  const acc = accountOf(s, prices);
  const prefs: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k.startsWith('muffin-trade:') && !SKIP.has(k)) prefs[k] = (localStorage.getItem(k) ?? '').slice(0, 4000);
  }
  const marks: Record<string, number> = {};
  for (const p of Object.values(s.positions)) marks[p.symbol] = prices[p.symbol]?.mark ?? prices[p.symbol]?.last ?? p.entry;
  return {
    v: 1,
    at: Date.now(),
    app: APP_VERSION,
    user: getUsername(),
    device: { native: isNative, ua: navigator.userAgent, lang: navigator.language, screen: `${screen.width}x${screen.height}`, tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
    wallet: {
      total: Math.max(0, acc.equity),
      available: acc.available,
      futuresMargin: acc.posMargin + acc.orderMargin,
      positionMargin: acc.posMargin,
      orderMargin: acc.orderMargin,
      upnl: acc.upnl,
      inPlay: acc.inPlay,
      marks,
    },
    activity: await activity(),
    browser: { recent: recent.get(), settings: settings.get() },
    bets: s.bets.slice(0, 500),
    game: { ...s, bets: undefined },
    prefs,
  };
}
