import { useMemo, useState } from 'react';
import { act } from '../engine/store';
import { canAttend, claimAttendance, isBankrupt } from '../engine/game';
import { DAILY_REWARD } from '../engine/config';
import { fmtUsd } from '../lib/format';
import { go, selectSymbol, useAccount, useGame, useIsMobile, useMarket, useNow, useUi, type Page } from '../ui';
import { I, Logo } from './Icons';

const NAV: { page: Page; label: string; icon: (p: { size?: number }) => JSX.Element }[] = [
  { page: 'trade', label: '거래', icon: I.Candles },
  { page: 'assets', label: '자산', icon: I.Building },
  { page: 'wallet', label: '포트폴리오', icon: I.Wallet },
];

function useBadges() {
  const now = useNow(5000);
  const attend = useGame((g) => canAttend(g, now));
  const box = useGame((g) => isBankrupt(g) && g.boxes > 0);
  return { attend, box, any: attend || box };
}

export function TopBar() {
  const page = useUi((u) => u.page);
  const acc = useAccount();
  const mobile = useIsMobile();
  const b = useBadges();
  const [menu, setMenu] = useState(false);
  return (
    <header className="topbar">
      <a className="logo-link" href="#/" onClick={(e) => (e.preventDefault(), go('trade'))} aria-label="Muffin Trade">
        <Logo compact={mobile} />
      </a>
      {!mobile && (
        <nav className="topnav">
          {NAV.map((n) => (
            <button key={n.page} className={page === n.page ? 'on' : ''} onClick={() => go(n.page)}>
              {n.label}
              {n.page === 'wallet' && b.any && <i className="dot" />}
            </button>
          ))}
        </nav>
      )}
      <div className="topbar-right">
        {b.attend ? (
          <button className="pill cream" onClick={() => act((s, t) => claimAttendance(s, t))}>
            출석 +{DAILY_REWARD.toLocaleString()}
          </button>
        ) : (
          <button className="pill" onClick={() => go('wallet')}>
            <span className="muted">자산</span>
            <span>{fmtUsd(acc.equity)}</span>
          </button>
        )}
        {!mobile && (
          <a className="circle-btn" href="https://github.com/yousungcake-wq/muffin-trade" target="_blank" rel="noreferrer" aria-label="GitHub">
            <I.Github size={16} />
          </a>
        )}
        {mobile && (
          <button className="menu-btn" onClick={() => setMenu(true)} aria-label="메뉴">
            <I.Menu size={22} />
            {b.any && <i className="dot" />}
          </button>
        )}
      </div>
      {menu && <MenuSheet onClose={() => setMenu(false)} />}
    </header>
  );
}

function MenuSheet({ onClose }: { onClose: () => void }) {
  const page = useUi((u) => u.page);
  const acc = useAccount();
  const b = useBadges();
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <Logo />
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            <I.Close size={20} />
          </button>
        </div>
        <div className="sheet-equity">
          <span className="muted">계정 자산가치</span>
          <b>{fmtUsd(acc.equity)} USDT</b>
          {acc.debt > 0 && <span className="down">부채 {fmtUsd(acc.debt)}</span>}
        </div>
        <nav className="sheet-nav">
          {NAV.map((n) => (
            <button
              key={n.page}
              className={page === n.page ? 'on' : ''}
              onClick={() => {
                go(n.page);
                onClose();
              }}
            >
              <n.icon size={18} />
              <span>{n.label}</span>
              {n.page === 'wallet' && b.any && <i className="dot static" />}
              <I.ArrowRight size={14} className="muted push" />
            </button>
          ))}
        </nav>
        <a className="sheet-foot muted" href="https://github.com/yousungcake-wq/muffin-trade" target="_blank" rel="noreferrer">
          <I.Github size={14} /> 오픈소스 · GitHub
        </a>
      </div>
    </div>
  );
}

export function StatusBar() {
  const connected = useMarket((m) => m.connected);
  const latency = useMarket((m) => m.latency);
  const list = useMarket((m) => m.list);
  const tickers = useMarket((m) => m.tickers);
  const movers = useMemo(
    () =>
      list
        .slice(0, 40)
        .map((s) => tickers[s])
        .filter(Boolean)
        .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
        .slice(0, 8),
    // 1분에 한 번 정도만 바뀌면 충분
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, Math.floor(Date.now() / 60_000)],
  );
  const notices = ['수수료 0% · 펀딩비 미부과', '청산은 마크 가격이 청산 가격을 넘을 때만', '매일 00:00 KST 출석 보상 · 가판대 갱신'];
  return (
    <footer className="statusbar">
      <span className={'sb-conn ' + (connected ? 'up' : 'gold')}>
        <I.Signal size={14} />
        {connected ? `연결됨 ${latency ? Math.min(latency, 9999) + 'ms' : ''}` : '연결 중'}
      </span>
      <div className="sb-ticker">
        <div className="sb-track">
          {[0, 1].map((k) => (
            <span key={k} className="sb-group" aria-hidden={k === 1}>
              {notices.map((n) => (
                <span key={n} className="sb-item">
                  {n}
                </span>
              ))}
              {movers.map((t) => (
                <button key={t.symbol} className="sb-item" onClick={() => selectSymbol(t.symbol)}>
                  {t.symbol} <span className={t.changePct >= 0 ? 'up' : 'down'}>{(t.changePct >= 0 ? '+' : '') + t.changePct.toFixed(2)}%</span>
                </button>
              ))}
            </span>
          ))}
        </div>
      </div>
      <span className="sb-right muted">모의 거래 · 실제 자금 아님</span>
    </footer>
  );
}
