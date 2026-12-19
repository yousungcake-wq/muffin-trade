import { useEffect, useRef, useState, type ReactNode } from 'react';
import { coverWhile } from '../browser/panel';
import { LevelBadge, LevelPassModal } from './LevelPass';
import { canAttend, canOpenBox } from '../engine/game';
import { fmtUsd } from '../lib/format';
import { GAME_PAGES, goBrowserTab, goGameTab, useCasinoGames, go, hrefOf, ui, useGame, useIsMobile, useNow, useUi, type CasinoGame, type Page } from '../ui';
import { GAME_META } from '../casino/meta';
import { avatarOf, mine } from '../relic/api';
import { Avatar } from '../relic/ui';
import { APP_VERSION, isNative } from '../native';
import { useHeld } from '../casino/reveal';
import { I, Logo } from './Icons';
import { DrawerSettings, FxSettingsMenu, useRollingNumber } from '../fx/FxLayer';
import { fxSettings, LIFT_MAX } from '../fx/settings';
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
  const cur = useUi((u) => (u.page === page || (page === 'browser' && u.page === 'feed')) && (game ? u.game === game : true));
  return (
    <a
      className={'sb-link' + (cur ? ' on' : '')}
      href={hrefOf(page, game)}
      onClick={(e) => {
        e.preventDefault();
        if (page === 'browser') goBrowserTab();
        else go(page, game);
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
  const games = useCasinoGames();
  return (
    <nav className="sb-nav">
      <div className="sb-group">
        <NavLink page="lobby" icon={I.Home} label="홈" />
        <NavLink page="browser" icon={I.Globe} label="브라우저" />
        <NavLink page="farm" icon={I.Sprout} label="농장" />
        <NavLink page="account" icon={I.User} label="내 계정" />
      </div>
      <Group title="카지노" folded={!!fold.casino} onToggle={() => toggle('casino')} active={page === 'casino' || page === 'games'}>
        <NavLink page="games" icon={I.Menu} label="전체보기" />
        {games.map((g) => (
          <NavLink key={g} page="casino" game={g} icon={GAME_META[g].icon} label={GAME_META[g].name} />
        ))}
      </Group>
      <Group title="크립토" folded={!!fold.crypto} onToggle={() => toggle('crypto')} active={page === 'futures' || page === 'binary' || page === 'markets'}>
        <NavLink page="markets" icon={I.Chart} label="전체보기" />
        <NavLink page="futures" icon={I.Candles} label="선물" />
        <NavLink page="binary" icon={I.Binary} label="바이너리" />
      </Group>
      <div className="sb-group">
        <NavLink page="wallet" icon={I.Wallet} label="지갑 · 보상" badge={b.any} />
        <NavLink page="fairness" icon={I.Shield} label="공정성 검증" />
        <NavLink page="invite" icon={I.Gift} label="초대키" />
        <NavLink page="records" icon={I.Lock} label="기록" />
        <a className="sb-link" href="https://github.com/yousungcake-wq/muffin-trade" target="_blank" rel="noreferrer" title="GitHub">
          <I.Github size={18} />
          <span className="sb-label">소스 코드</span>
        </a>
        {isNative && <div className="sb-ver muted">앱 버전 {APP_VERSION}</div>}
      </div>
    </nav>
  );
}

function FxButton() {
  const [open, setOpen] = useState(false);
  const sound = useStore(fxSettings, (s) => s.sound);
  useEffect(() => coverWhile(open), [open]);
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

function Balance({ alert, attend }: { alert: boolean; attend: boolean }) {
  const bal = useGame((g) => g.balance);
  const held = useHeld();
  const shown = Math.max(0, bal - held);
  const [rolled, up] = useRollingNumber(shown);
  // 파산해서 랜덤박스를 열 수 있게 되는 순간 한 번 말풍선으로 알린다
  const [tip, setTip] = useState(false);
  // 앱을 켰을 때 이미 파산 상태여도 (세션에 한 번) 알린다
  const was = useRef(!!sessionStorage.getItem('mx-box-tip'));
  useEffect(() => {
    if (alert && !was.current) {
      setTip(true);
      sessionStorage.setItem('mx-box-tip', '1');
    }
    if (!alert) sessionStorage.removeItem('mx-box-tip');
    was.current = alert;
  }, [alert]);
  useEffect(() => {
    if (!tip) return;
    const t = setTimeout(() => setTip(false), 9000);
    return () => clearTimeout(t);
  }, [tip]);
  const open = () => {
    setTip(false);
    go('wallet');
  };
  return (
    <div className={'hd-balance' + (alert ? ' alert' : '')}>
      <button className={'hd-bal' + (up ? ' rolling' : '')} onClick={open} title="사용 가능 잔고">
        <span className="hd-bal-v">{fmtUsd(rolled)}</span>
        <span className="hd-coin">USDT</span>
      </button>
      <button className="hd-wallet" onClick={open} aria-label={alert ? '파산 랜덤박스 열기' : attend ? '지갑 · 출석 보상 받기' : '지갑'}>
        {alert ? <I.Gift size={17} className="hd-gift" /> : <I.Wallet size={16} />}
        <span className="hide-sm">{alert ? '랜덤박스' : '지갑'}</span>
        {alert ? <i className="hd-badge">!</i> : attend ? <i className="hd-dot" /> : null}
      </button>
      {tip && (
        <button className="hd-tip" onClick={open}>
          <I.Gift size={15} /> 파산 랜덤박스를 열 수 있어요 · 눌러서 열기
        </button>
      )}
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
  // 모바일 베팅 바 띄우기 (설정값 → CSS 변수)
  const lift = useStore(fxSettings, (s) => s.lift);
  useEffect(() => {
    document.documentElement.style.setProperty('--mb-lift', (mobile ? Math.min(lift, LIFT_MAX) : 0) + 'px');
  }, [lift, mobile]);
  const setDrawer = (v: boolean) => ui.set((u) => ({ ...u, drawer: v }));
  // 피드(Bluesky)는 MuffinX 헤더·메뉴·잔액 없이 전체 화면
  if (page === 'feed') return <div className="shell-feed">{children}</div>;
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
          <div className="hd-mid">
            <LevelBadge />
            <Balance alert={b.box} attend={b.attend} />
          </div>
          <div className="hd-right">
            {mobile ? (
              <button className="icon-btn hd-menu" onClick={() => setDrawer(true)} aria-label="메뉴">
                <I.Menu size={22} />
              </button>
            ) : (
              <FxButton />
            )}
          </div>
        </header>
        <main className={'content page-' + page}>{children}</main>
        <LevelPassModal />
        {mobile && <BottomNav />}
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
            <DrawerSettings />
          </aside>
        </div>
      )}
    </div>
  );
}

function BottomNav() {
  const page = useUi((u) => u.page);
  const av = useStore(mine, (m) => avatarOf(m));
  const item = (p: Page, label: string, Icon: (p: { size?: number }) => JSX.Element, on: boolean, dot = false) => (
    <button className={on ? 'on' : ''} onClick={() => (p === 'browser' ? goBrowserTab() : go(p))}>
      <Icon size={20} />
      <span>{label}</span>
      {dot && <i className="dot" />}
    </button>
  );
  return (
    <nav className="bottom-nav">
      {item('lobby', '홈', I.Home, page === 'lobby')}
      <button className={GAME_PAGES.includes(page) ? 'on' : ''} onClick={goGameTab}>
        <I.Dice size={20} />
        <span>게임</span>
      </button>
      {item('browser', '브라우저', I.Globe, page === 'browser' || page === 'feed')}
      {item('farm', '농장', I.Sprout, page === 'farm')}
      <button className={page === 'account' ? 'on' : ''} onClick={() => go('account')}>
        {av ? <Avatar r={av} name="" size={22} /> : <I.User size={20} />}
        <span>계정</span>
      </button>
    </nav>
  );
}
