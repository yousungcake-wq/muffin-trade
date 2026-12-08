import { useEffect, useState, type ReactNode } from 'react';
import { act } from '../engine/store';
import { canAttend, claimAttendance, canOpenBox } from '../engine/game';
import { DAILY_REWARD } from '../engine/config';
import { fmtUsd } from '../lib/format';
import { CASINO_GAMES, go, hrefOf, ui, useGame, useIsMobile, useNow, useUi, type CasinoGame, type Page } from '../ui';
import { GAME_META } from '../casino/meta';
import { useHeld } from '../casino/reveal';
import { I, Logo } from './Icons';
import { FxSettingsMenu, useRollingNumber } from '../fx/FxLayer';
import { fxSettings } from '../fx/settings';
import { useStore } from '../lib/store';

export function useBadges() {
  const now = useNow(5000);
  const attend = useGame((g) => canAttend(g, now));
  const box = useGame((g) => canOpenBox(g, now));
  return { attend, box, any: attend || box };
}

function useCollapsed() {
  const [c, setC] = useState(() => localStorage.getItem('muffin-trade:sb') === '1');
  useEffect(() => localStorage.setItem('muffin-trade:sb', c ? '1' : '0'), [c]);
  return [c, setC] as const;
}

function NavLink({ page, game, icon: Icon, label, badge }: { page: Page; game?: CasinoGame; icon: (p: { size?: number }) => JSX.Element; label: string; badge?: boolean }) {
  const cur = useUi((u) => u.page === page && (game ? u.game === game : true));
  return (
    <a
      className={'sb-link' + (cur ? ' on' : '')}
      href={hrefOf(page, game)}
      onClick={(e) => {
        e.preventDefault();
        go(page, game);
      }}
      title={label}
    >
      <Icon size={18} />
      <span className="sb-label">{label}</span>
      {badge && <i className="dot" />}
    </a>
  );
}

type Fold = Partial<Record<'casino' | 'crypto', boolean>>;
function useFold() {
  const [f, setF] = useState<Fold>(() => {
    try {
      return JSON.parse(localStorage.getItem('muffin-trade:nav') || '{}') as Fold;
    } catch {
      return {};
    }
  });
  useEffect(() => localStorage.setItem('muffin-trade:nav', JSON.stringify(f)), [f]);
  return [f, (k: keyof Fold) => setF((x) => ({ ...x, [k]: !x[k] }))] as const;
}

function Group({ title, folded, onToggle, active, children }: { title: string; folded: boolean; onToggle: () => void; active: boolean; children: ReactNode }) {
  return (
    <div className={'sb-group' + (folded ? ' folded' : '')}>
      <button className={'sb-title sb-fold' + (folded && active ? ' on' : '')} onClick={onToggle} aria-expanded={!folded}>
        <span>{title}</span>
        <I.Chevron size={14} />
      </button>
      <div className="sb-items">{children}</div>
    </div>
  );
}

function SideNav() {
  const b = useBadges();
  const [fold, toggle] = useFold();
  const page = useUi((u) => u.page);
  return (
    <nav className="sb-nav">
      <div className="sb-group">
        <NavLink page="lobby" icon={I.Home} label="로비" />
        <NavLink page="farm" icon={I.Sprout} label="농장" />
      </div>
      <Group title="카지노" folded={!!fold.casino} onToggle={() => toggle('casino')} active={page === 'casino'}>
        {CASINO_GAMES.map((g) => (
          <NavLink key={g} page="casino" game={g} icon={GAME_META[g].icon} label={GAME_META[g].name} />
        ))}
      </Group>
      <Group title="크립토" folded={!!fold.crypto} onToggle={() => toggle('crypto')} active={page === 'futures' || page === 'binary'}>
        <NavLink page="futures" icon={I.Candles} label="선물" />
        <NavLink page="binary" icon={I.Binary} label="바이너리" />
      </Group>
      <div className="sb-group">
        <NavLink page="wallet" icon={I.Wallet} label="지갑 · 보상" badge={b.any} />
        <NavLink page="fairness" icon={I.Shield} label="공정성 검증" />
        <a className="sb-link" href="https://github.com/yousungcake-wq/muffin-trade" target="_blank" rel="noreferrer" title="GitHub">
          <I.Github size={18} />
          <span className="sb-label">소스 코드</span>
        </a>
      </div>
    </nav>
  );
}

function FxButton() {
  const [open, setOpen] = useState(false);
  const sound = useStore(fxSettings, (s) => s.sound);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div className="fx-btn-wrap">
      <button className="icon-btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => setOpen((o) => !o)} aria-label="연출 설정" title="소리 · 진동 · 연출">
        {sound ? <I.Volume size={18} /> : <I.Mute size={18} />}
      </button>
      {open && <FxSettingsMenu onClose={() => setOpen(false)} />}
    </div>
  );
}

function Balance() {
  const bal = useGame((g) => g.balance);
  const held = useHeld();
  const shown = Math.max(0, bal - held);
  const [rolled, up] = useRollingNumber(shown);
  return (
    <div className="hd-balance">
      <button className={'hd-bal' + (up ? ' rolling' : '')} onClick={() => go('wallet')} title="사용 가능 잔고">
        <span className="hd-bal-v">{fmtUsd(rolled)}</span>
        <span className="hd-coin">USDT</span>
      </button>
      <button className="hd-wallet" onClick={() => go('wallet')}>
        <I.Wallet size={16} />
        <span className="hide-sm">지갑</span>
      </button>
    </div>
  );
}

function useWide() {
  const q = '(min-width: 1600px)';
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return m;
}

export function Shell({ children }: { children: ReactNode }) {
  const mobile = useIsMobile();
  const [userCollapsed, setCollapsed] = useCollapsed();
  const drawer = useUi((u) => u.drawer);
  const page = useUi((u) => u.page);
  const wide = useWide();
  // 선물 화면은 공간이 많이 필요해 좁은 데스크톱에서 사이드바를 자동으로 접는다
  const [futuresOpen, setFuturesOpen] = useState(false);
  const autoFold = page === 'futures' && !wide && !futuresOpen;
  const collapsed = userCollapsed || autoFold;
  const toggle = () => {
    if (autoFold) setFuturesOpen(true);
    else if (page === 'futures' && !wide && futuresOpen) setFuturesOpen(false);
    else setCollapsed(!userCollapsed);
  };
  const b = useBadges();
  const setDrawer = (v: boolean) => ui.set((u) => ({ ...u, drawer: v }));
  return (
    <div className={'shell' + (collapsed && !mobile ? ' collapsed' : '')}>
      {!mobile && (
        <aside className="sidebar">
          <div className="sb-head">
            <button className="icon-btn" onClick={toggle} aria-label="사이드바 접기">
              <I.Sidebar size={20} />
            </button>
            {!collapsed && (
              <a href="#/" onClick={(e) => (e.preventDefault(), go('lobby'))} className="sb-logo">
                <Logo />
              </a>
            )}
          </div>
          <SideNav />
        </aside>
      )}
      <div className="shell-main">
        <header className="header">
          <div className="hd-left">
            {(mobile || collapsed) && (
              <a href="#/" onClick={(e) => (e.preventDefault(), go('lobby'))} aria-label="MuffinX">
                <Logo compact={mobile} />
              </a>
            )}
          </div>
          <Balance />
          <div className="hd-right">
            <FxButton />
            {b.attend ? (
              <button className="btn-accent sm" onClick={() => act((s, t) => claimAttendance(s, t))}>
                <I.Gift size={16} />
                <span className="hide-sm">출석 +{DAILY_REWARD.toLocaleString()}</span>
              </button>
            ) : b.box ? (
              <button className="btn-accent sm" onClick={() => go('wallet')}>
                <I.Gift size={16} />
                <span className="hide-sm">랜덤박스</span>
              </button>
            ) : (
              <button className="icon-btn" onClick={() => go('wallet')} aria-label="보상">
                <I.Gift size={18} />
              </button>
            )}
          </div>
        </header>
        <main className={'content page-' + page}>{children}</main>
        {mobile && <BottomNav onMenu={() => setDrawer(true)} badge={b.any} />}
      </div>
      {mobile && drawer && (
        <div className="drawer-back" onClick={() => setDrawer(false)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="sb-head">
              <Logo />
              <button className="icon-btn" onClick={() => setDrawer(false)} aria-label="닫기">
                <I.Close size={20} />
              </button>
            </div>
            <SideNav />
          </aside>
        </div>
      )}
    </div>
  );
}

function BottomNav({ onMenu, badge }: { onMenu: () => void; badge: boolean }) {
  const page = useUi((u) => u.page);
  const [crypto, setCrypto] = useState(false);
  const pick = (p: Page) => {
    setCrypto(false);
    go(p);
  };
  const item = (p: Page, label: string, Icon: (p: { size?: number }) => JSX.Element, on: boolean, dot = false) => (
    <button className={on ? 'on' : ''} onClick={() => go(p)}>
      <Icon size={20} />
      <span>{label}</span>
      {dot && <i className="dot" />}
    </button>
  );
  return (
    <nav className={'bottom-nav' + (crypto ? ' picking' : '')}>
      <button onClick={onMenu}>
        <I.Menu size={20} />
        <span>메뉴</span>
      </button>
      {item('lobby', '카지노', I.Dice, page === 'lobby' || page === 'casino')}
      <button className={page === 'futures' || page === 'binary' || crypto ? 'on' : ''} onClick={() => setCrypto(!crypto)} aria-expanded={crypto}>
        <I.Candles size={20} />
        <span>크립토</span>
      </button>
      {item('farm', '농장', I.Sprout, page === 'farm')}
      {item('wallet', '지갑', I.Wallet, page === 'wallet', badge)}
      {crypto && (
        <>
          <div className="crypto-back" onClick={() => setCrypto(false)} />
          <div className="crypto-pick">
            <button className={page === 'futures' ? 'on' : ''} onClick={() => pick('futures')}>
              <I.Candles size={22} />
              <span>
                <b>선물</b>
                <small>레버리지 롱 · 숏</small>
              </span>
            </button>
            <button className={page === 'binary' ? 'on' : ''} onClick={() => pick('binary')}>
              <I.Binary size={22} />
              <span>
                <b>바이너리</b>
                <small>정해진 시간 뒤 오를까 내릴까</small>
              </span>
            </button>
          </div>
        </>
      )}
    </nav>
  );
}
