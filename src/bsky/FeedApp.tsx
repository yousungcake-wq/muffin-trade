/**
 * 피드 (Bluesky) — MuffinX 안의 전체 화면 앱. #/feed 에서만 지연 로딩된다.
 * 로그인 강제 · 맞춤 알고리즘 · 글/프로필/해시태그/설정 화면 · 'MuffinX 로 돌아가기'
 */
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { backHooks } from '../native';
import { go, leaveFeed } from '../ui';
import { auth, initAuth, signOut } from './auth';
import { back, home, nav, openCompose, openDrawer, push, type Screen } from './nav';
import { algo, sharesOf } from './settings';
import { loadRaw, refreshMix } from './feed';
import { Avatar, Spinner } from './ui/common';
import { Home, TabBar, useTabs, type Tab } from './ui/Home';
import { Login } from './ui/Login';
import { Composer, Lightbox } from './ui/Overlays';
import { Profile } from './ui/Profile';
import { SettingsScreen } from './ui/Settings';
import { TagScreen } from './ui/Tag';
import { Thread } from './ui/Thread';
import { BI } from './ui/icons';
import './bsky.css';

function useWide() {
  const q = '(min-width: 1000px)';
  const [w, setW] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => setW(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return w;
}

export default function FeedApp() {
  const phase = useStore(auth, (a) => a.phase);
  useEffect(() => {
    initAuth();
  }, []);
  // 안드로이드 뒤로가기: 겹친 것 → 이전 화면 → MuffinX
  useEffect(() => {
    const hook = () => {
      if (auth.get().phase === 'in' && back()) return true;
      leaveFeed();
      return true;
    };
    backHooks.unshift(hook);
    return () => {
      const i = backHooks.indexOf(hook);
      if (i >= 0) backHooks.splice(i, 1);
    };
  }, []);

  if (phase === 'boot')
    return (
      <div className="fd-root fd-splash">
        <BI.Sky size={72} />
        <Spinner />
      </div>
    );
  return <div className="fd-root">{phase === 'out' ? <Login /> : <App />}</div>;
}

function ScreenFor({ s, active }: { s: Screen; active: boolean }) {
  switch (s.k) {
    case 'thread':
      return <Thread uri={s.uri} active={active} />;
    case 'profile':
      return <Profile actor={s.actor} active={active} />;
    case 'tag':
      return <TagScreen tag={s.tag} active={active} />;
    case 'settings':
      return <SettingsScreen active={active} />;
    default:
      return null;
  }
}

function goHome() {
  const n = nav.get();
  if (n.stack.length > 1) return home();
  // 홈에서 한 번 더: 맞춤이면 새로고침
  if (n.tab === 'mix') refreshMix();
  else loadRaw(n.tab, true);
}

function App() {
  const wide = useWide();
  const tabs = useTabs();
  const stack = useStore(nav, (n) => n.stack);
  const hiddenChrome = useStore(nav, (n) => n.chromeHidden) && !wide;
  const atHome = stack.length === 1;
  const touch = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      className={'fd-app' + (wide ? ' wide' : '') + (hiddenChrome ? ' chrome-off' : '')}
      onTouchStart={(e) => {
        const t = e.touches[0];
        touch.current = t.clientX < 22 && atHome && !wide ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchMove={(e) => {
        const s = touch.current;
        if (!s) return;
        const t = e.touches[0];
        if (t.clientX - s.x > 50 && Math.abs(t.clientY - s.y) < 40) {
          touch.current = null;
          openDrawer(true);
        }
      }}
    >
      {wide && <LeftNav />}
      <main className="fd-center">
        <section className={'fd-screen home' + (atHome ? ' on' : '')} aria-hidden={!atHome}>
          <HomeHeader tabs={tabs} wide={wide} />
          <Home active={atHome} tabs={tabs} />
          {!wide && (
            <button className="fd-fab" onClick={() => openCompose({})} aria-label="새 글">
              <BI.Pen size={22} />
            </button>
          )}
        </section>
        {stack.slice(1).map((s, i) => {
          const top = i === stack.length - 2;
          return (
            <section key={s.id} className={'fd-screen' + (top ? ' on slide' : '')} aria-hidden={!top}>
              <ScreenFor s={s} active={top} />
            </section>
          );
        })}
      </main>
      {wide && <RightCol />}
      {!wide && <BottomBar />}
      {!wide && <Drawer />}
      <Composer />
      <Lightbox />
    </div>
  );
}

function HomeHeader({ tabs, wide }: { tabs: Tab[]; wide: boolean }) {
  const me = useStore(auth, (a) => a.me);
  return (
    <header className="fd-head">
      {!wide && (
        <div className="fd-head-row">
          <button className="fd-ic" onClick={() => openDrawer(true)} aria-label="메뉴">
            <Avatar src={me?.avatar} name={me?.displayName || me?.handle || '?'} size={30} />
          </button>
          <button className="fd-head-logo" onClick={goHome} aria-label="맨 위로">
            <BI.Sky size={28} />
          </button>
          <button className="fd-ic" onClick={() => push({ k: 'settings' })} aria-label="알고리즘 설정">
            <BI.Sliders size={22} />
          </button>
        </div>
      )}
      <TabBar tabs={tabs} />
    </header>
  );
}

/** 메뉴 항목 (드로어 · 왼쪽 메뉴 공통) */
function useMenu() {
  const me = useStore(auth, (a) => a.me);
  const stack = useStore(nav, (n) => n.stack);
  const top = stack[stack.length - 1];
  return [
    { id: 'home', label: '홈', icon: top.k === 'home' ? BI.HomeFill : BI.Home, on: top.k === 'home', run: goHome },
    { id: 'algo', label: '알고리즘', icon: BI.Sliders, on: top.k === 'settings', run: () => push({ k: 'settings' }) },
    { id: 'me', label: '프로필', icon: BI.User, on: top.k === 'profile' && (top.actor === me?.did || top.actor === me?.handle), run: () => me && push({ k: 'profile', actor: me.did }) },
    { id: 'web', label: '웹 검색', icon: BI.Globe, on: false, run: () => go('browser') },
  ];
}

function BottomBar() {
  const items = useMenu();
  return (
    <nav className="fd-bottom">
      {items.map((it) => (
        <button key={it.id} className={it.on ? 'on' : ''} onClick={it.run} aria-label={it.label}>
          <it.icon size={24} />
        </button>
      ))}
      <button className="fd-bottom-exit" onClick={leaveFeed} aria-label="MuffinX로 돌아가기">
        <BI.Exit size={22} />
        <span>MuffinX</span>
      </button>
    </nav>
  );
}

function Drawer() {
  const open = useStore(nav, (n) => n.drawer);
  const me = useStore(auth, (a) => a.me);
  const items = useMenu();
  return (
    <div className={'fd-drawer-wrap' + (open ? ' open' : '')} onClick={() => openDrawer(false)} aria-hidden={!open}>
      <aside className="fd-drawer" onClick={(e) => e.stopPropagation()}>
        {me && (
          <button className="fd-dr-me" onClick={() => push({ k: 'profile', actor: me.did })}>
            <Avatar src={me.avatar} name={me.displayName || me.handle} size={52} />
            <b>{me.displayName || me.handle}</b>
            <span>@{me.handle}</span>
          </button>
        )}
        <div className="fd-dr-items">
          {items.map((it) => (
            <button
              key={it.id}
              className={it.on ? 'on' : ''}
              onClick={() => {
                openDrawer(false);
                it.run();
              }}
            >
              <it.icon size={24} />
              <span>{it.label}</span>
            </button>
          ))}
        </div>
        <button className="fd-dr-exit" onClick={leaveFeed}>
          <BI.Exit size={20} />
          MuffinX로 돌아가기
        </button>
        <button className="fd-dr-out" onClick={signOut}>
          <BI.Logout size={18} /> 로그아웃
        </button>
      </aside>
    </div>
  );
}

function LeftNav() {
  const me = useStore(auth, (a) => a.me);
  const items = useMenu();
  return (
    <aside className="fd-left-nav">
      <button className="fd-ln-logo" onClick={goHome} aria-label="홈">
        <BI.Sky size={36} />
      </button>
      {items.map((it) => (
        <button key={it.id} className={'fd-ln-item' + (it.on ? ' on' : '')} onClick={it.run}>
          <it.icon size={26} />
          <span>{it.label}</span>
        </button>
      ))}
      <button className="fd-btn blue big fd-ln-new" onClick={() => openCompose({})}>
        <BI.Pen size={18} /> 새 글
      </button>
      <div className="fd-ln-foot">
        <button className="fd-ln-item exit" onClick={leaveFeed}>
          <BI.Exit size={24} />
          <span>MuffinX로 돌아가기</span>
        </button>
        {me && (
          <div className="fd-ln-me">
            <Avatar src={me.avatar} name={me.displayName || me.handle} size={36} />
            <div>
              <b>{me.displayName || me.handle}</b>
              <span>@{me.handle}</span>
            </div>
            <button className="fd-ic sm" onClick={signOut} aria-label="로그아웃" title="로그아웃">
              <BI.Logout size={16} />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

function RightCol() {
  const s = useStore(algo, (x) => x);
  const shares = sharesOf(s.sources);
  return (
    <aside className="fd-right">
      <div className="fd-card">
        <div className="fd-card-h">
          <b>맞춤 피드 구성</b>
          <button className="fd-link" onClick={() => push({ k: 'settings' })}>
            설정
          </button>
        </div>
        {s.sources
          .filter((x) => x.weight > 0)
          .map((x, i) => (
            <div key={x.id} className="fd-share">
              <span>{x.label}</span>
              <i>
                <em style={{ width: shares[x.id] + '%', background: `hsl(${(i * 67 + 205) % 360} 80% 58%)` }} />
              </i>
              <b>{shares[x.id]}%</b>
            </div>
          ))}
        <p className="fd-hint">
          최신성 {s.freshness} · Bluesky 순서 {s.keepOrder}% · 팔로우 +{s.followBoost}%
        </p>
      </div>
      <p className="fd-foot">Bluesky(AT Protocol) 계정으로 보는 MuffinX 피드</p>
    </aside>
  );
}
