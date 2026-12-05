import { act } from '../engine/store';
import { canAttend, claimAttendance, isBankrupt } from '../engine/game';
import { fmtUsd } from '../lib/format';
import { go, useAccount, useGame, useMarket, useNow, useUi, type Page } from '../ui';

const NAV: { page: Page; label: string; icon: string }[] = [
  { page: 'trade', label: '선물 거래', icon: '📈' },
  { page: 'assets', label: '자산 · 대출', icon: '🏦' },
  { page: 'wallet', label: '지갑 · 보상', icon: '🎁' },
];

export function TopBar() {
  const page = useUi((u) => u.page);
  const acc = useAccount();
  const connected = useMarket((m) => m.connected);
  const now = useNow(5000);
  const attend = useGame((g) => canAttend(g, now));
  const bankrupt = useGame((g) => isBankrupt(g) && g.boxes > 0);
  return (
    <header className="topbar">
      <a className="logo" href="#/" onClick={(e) => (e.preventDefault(), go('trade'))}>
        <span className="logo-mark">🧁</span>
        <span>
          Muffin<b>Trade</b>
        </span>
      </a>
      <nav className="topnav">
        {NAV.map((n) => (
          <button key={n.page} className={page === n.page ? 'active' : ''} onClick={() => go(n.page)}>
            {n.label}
            {n.page === 'wallet' && (attend || bankrupt) && <i className="dot" />}
          </button>
        ))}
      </nav>
      <div className="topbar-right">
        <span className={'conn ' + (connected ? 'on' : 'off')} title={connected ? '실시간 연결됨' : '연결 중…'} />
        {attend && (
          <button className="btn-gold sm" onClick={() => act((s, t) => claimAttendance(s, t))}>
            출석 +1,000
          </button>
        )}
        <button className="equity-pill" onClick={() => go('wallet')} title="총 자산">
          <span className="muted">총자산</span> <b>{fmtUsd(acc.equity)}</b> <span className="muted">USDT</span>
          {acc.debt > 0 && <span className="debt-tag">부채 {fmtUsd(acc.debt, 0)}</span>}
        </button>
      </div>
    </header>
  );
}

export function BottomNav() {
  const page = useUi((u) => u.page);
  const now = useNow(5000);
  const attend = useGame((g) => canAttend(g, now));
  const bankrupt = useGame((g) => isBankrupt(g) && g.boxes > 0);
  return (
    <nav className="bottomnav">
      {NAV.map((n) => (
        <button key={n.page} className={page === n.page ? 'active' : ''} onClick={() => go(n.page)}>
          <span className="bn-icon">{n.icon}</span>
          <span>{n.label}</span>
          {n.page === 'wallet' && (attend || bankrupt) && <i className="dot" />}
        </button>
      ))}
    </nav>
  );
}
