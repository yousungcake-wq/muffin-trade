/**
 * 피드 (Bluesky) — MuffinX 안의 전체 화면 앱. #/feed 에서만 지연 로딩된다.
 * 하단 탭: 홈 · 검색 · 메시지 · 프로필. 드로어/왼쪽 메뉴에 알고리즘 · 웹 검색 · MuffinX 로 돌아가기.
 * 뒤로가기는 피드 안에서 먼저 한 단계씩 (nav.ts), 다 닫혀 있으면 MuffinX 로.
 */
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { backHooks } from '../native';
import { go, leaveFeed } from '../ui';
import { auth, initAuth, signOut } from './auth';
import { attachHistory, backInside, nav, openCompose, openDrawer, push, switchRoot, type Root, type Screen } from './nav';
import { algo, sharesOf } from './settings';
import { loadRaw, refreshMix } from './feed';
import { loadConvos, unread } from './chat';
import { askFilesOnEnter, bulk, closeBulk, filesAsk, requestAllFiles, stopBulk } from './download';
import { Avatar, Spinner } from './ui/common';
import { Home, TabBar, useTabs, type Tab } from './ui/Home';
import { Login } from './ui/Login';
import { Composer, Lightbox, VideoPlayer } from './ui/Overlays';
import { PostSheet } from './ui/Sheet';
import { FollowsScreen } from './ui/People';
import { Profile } from './ui/Profile';
import { SettingsScreen } from './ui/Settings';
import { TagScreen } from './ui/Tag';
import { Thread } from './ui/Thread';
import { SearchScreen } from './ui/Search';
import { ChatList, ConvoScreen, NewChat } from './ui/Chat';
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
  // 휴대폰 뒤로가기 → 피드 안 기록 (popstate)
  useEffect(() => attachHistory(), []);
  // 안드로이드 뒤로가기 버튼: 피드 안에서 닫을 게 있으면 그것부터, 없으면 MuffinX 로
  useEffect(() => {
    const hook = () => {
      if (backInside()) return true;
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
  return (
    <div className="fd-root">
      {phase === 'out' ? <Login /> : <App />}
      <FilesAsk />
    </div>
  );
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
    case 'convo':
      return <ConvoScreen id={s.convo} active={active} />;
    case 'newchat':
      return <NewChat active={active} />;
    case 'follows':
      return <FollowsScreen actor={s.actor} which={s.which} name={s.name} active={active} />;
  }
}

/** 하단 탭 누르기: 다른 탭이면 이동, 같은 탭이면 맨 위로(홈은 새로고침) */
function tapRoot(r: Root) {
  const n = nav.get();
  if (n.root !== r || n.stack.length) return switchRoot(r);
  if (r === 'home') {
    if (n.tab === 'mix') refreshMix();
    else loadRaw(n.tab, true);
  }
  if (r === 'chat') loadConvos();
}

function App() {
  const wide = useWide();
  const tabs = useTabs();
  const me = useStore(auth, (a) => a.me);
  const root = useStore(nav, (n) => n.root);
  const visited = useStore(nav, (n) => n.visited);
  const stack = useStore(nav, (n) => n.stack);
  const hiddenChrome = useStore(nav, (n) => n.chromeHidden) && !wide;
  const atRoot = stack.length === 0;
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    askFilesOnEnter();
    // 안 읽은 메시지 배지
    loadConvos();
    const t = setInterval(() => loadConvos(), 60_000);
    return () => clearInterval(t);
  }, []);

  const rootPane = (r: Root) => {
    if (!visited.includes(r) && r !== root) return null;
    const on = atRoot && root === r;
    return (
      <section key={r} className={'fd-screen fd-r-' + r + (on ? ' on' : '')} aria-hidden={!on}>
        {r === 'home' && (
          <>
            <HomeHeader tabs={tabs} wide={wide} />
            <Home active={on} tabs={tabs} />
            {!wide && (
              <button className="fd-fab" onClick={() => openCompose({})} aria-label="새 글">
                <BI.Pen size={22} />
              </button>
            )}
          </>
        )}
        {r === 'search' && <SearchScreen active={on} />}
        {r === 'chat' && <ChatList active={on} />}
        {r === 'me' && me && <Profile actor={me.did} active={on} root />}
      </section>
    );
  };

  return (
    <div
      className={'fd-app' + (wide ? ' wide' : '') + (hiddenChrome ? ' chrome-off' : '') + (stack[stack.length - 1]?.k === 'convo' ? ' in-convo' : '')}
      onTouchStart={(e) => {
        const t = e.touches[0];
        touch.current = t.clientX < 22 && atRoot && !wide ? { x: t.clientX, y: t.clientY } : null;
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
        {(['home', 'search', 'chat', 'me'] as Root[]).map(rootPane)}
        {stack.map((s, i) => {
          const top = i === stack.length - 1;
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
      <VideoPlayer />
      <PostSheet />
      <BulkModal />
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
          <button className="fd-head-logo" onClick={() => tapRoot('home')} aria-label="맨 위로">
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

type Item = { id: string; label: string; icon: (p: { size?: number }) => JSX.Element; on: boolean; run: () => void; badge?: number };

/** 하단 탭 4개 */
function useRoots(): Item[] {
  const root = useStore(nav, (n) => n.root);
  const atRoot = useStore(nav, (n) => n.stack.length === 0);
  const n = useStore(unread, (x) => x);
  const on = (r: Root) => root === r && atRoot;
  return [
    { id: 'home', label: '홈', icon: on('home') ? BI.HomeFill : BI.Home, on: on('home'), run: () => tapRoot('home') },
    { id: 'search', label: '검색', icon: BI.Search, on: on('search'), run: () => tapRoot('search') },
    { id: 'chat', label: '메시지', icon: on('chat') ? BI.ChatFill : BI.Chat, on: on('chat'), run: () => tapRoot('chat'), badge: n },
    { id: 'me', label: '프로필', icon: BI.User, on: on('me'), run: () => tapRoot('me') },
  ];
}

/** 드로어 · 왼쪽 메뉴에만 있는 것 */
function useExtras(): Item[] {
  const top = useStore(nav, (n) => n.stack[n.stack.length - 1]);
  return [
    { id: 'algo', label: '알고리즘', icon: BI.Sliders, on: top?.k === 'settings', run: () => push({ k: 'settings' }) },
    { id: 'web', label: '웹 검색', icon: BI.Globe, on: false, run: () => go('browser') },
  ];
}

function Badge({ n }: { n?: number }) {
  if (!n) return null;
  return <em className="fd-badge">{n > 99 ? '99+' : n}</em>;
}

function BottomBar() {
  const items = useRoots();
  return (
    <nav className="fd-bottom">
      <button className="fd-bottom-muffin" onClick={() => go('lobby')} aria-label="MuffinX 홈">
        <BI.Muffin size={24} />
      </button>
      {items.map((it) => (
        <button key={it.id} className={it.on ? 'on' : ''} onClick={it.run} aria-label={it.label}>
          <span className="fd-bi">
            <it.icon size={24} />
            <Badge n={it.badge} />
          </span>
        </button>
      ))}
    </nav>
  );
}

function Drawer() {
  const open = useStore(nav, (n) => n.drawer);
  const me = useStore(auth, (a) => a.me);
  const items = [...useRoots(), ...useExtras()];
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
              onClick={it.run}
            >
              <span className="fd-bi">
                <it.icon size={24} />
                <Badge n={it.badge} />
              </span>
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
  const items = [...useRoots(), ...useExtras()];
  return (
    <aside className="fd-left-nav">
      <button className="fd-ln-logo" onClick={() => tapRoot('home')} aria-label="홈">
        <BI.Sky size={36} />
      </button>
      {items.map((it) => (
        <button key={it.id} className={'fd-ln-item' + (it.on ? ' on' : '')} onClick={it.run}>
          <span className="fd-bi">
            <it.icon size={26} />
            <Badge n={it.badge} />
          </span>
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

/** 모든 파일 접근 권한 안내 (앱) */
function FilesAsk() {
  const a = useStore(filesAsk, (x) => x);
  if (!a) return null;
  const close = (run: boolean) => {
    filesAsk.set(null);
    if (run) a.then?.();
  };
  return (
    <div className="fd-modal center" onClick={() => close(false)}>
      <div className="fd-dialog" onClick={(e) => e.stopPropagation()}>
        <BI.Download size={30} />
        <h3>모든 파일 접근 권한</h3>
        <p>피드의 영상을 휴대폰의 다운로드/MuffinX 폴더에 저장하려면 '모든 파일에 대한 접근 권한'을 허용해 주세요. 설정 화면에서 MuffinX 를 켜면 돼요.</p>
        <button
          className="fd-btn blue big"
          onClick={() => {
            requestAllFiles();
            close(false);
          }}
        >
          설정 열기
        </button>
        <button className="fd-btn ghost big" onClick={() => close(a.why === 'download')}>
          {a.why === 'download' ? '권한 없이 받기' : '나중에'}
        </button>
      </div>
    </div>
  );
}

/** 계정 미디어 전체 저장 진행 */
function BulkModal() {
  const b = useStore(bulk, (x) => x);
  if (!b) return null;
  const pct = b.total ? Math.round(((b.saved + b.failed) / b.total) * 100) : 0;
  const running = b.phase === 'scan' || b.phase === 'save';
  return (
    <div className="fd-modal center">
      <div className="fd-dialog">
        <BI.Download size={30} />
        <h3>@{b.handle} 미디어 저장</h3>
        {b.phase === 'scan' && (
          <p>
            글 {b.posts.toLocaleString()}개 확인 중 · 미디어 {b.total.toLocaleString()}개
          </p>
        )}
        {b.phase !== 'scan' && (
          <>
            <div className="fd-progress">
              <i style={{ width: pct + '%' }} />
            </div>
            <p>
              {b.saved.toLocaleString()} / {b.total.toLocaleString()} 저장{b.failed ? ` · 실패 ${b.failed}` : ''}
              {b.phase === 'done' && ' · 끝났어요'}
              {b.phase === 'error' && ' · 중간에 멈췄어요'}
            </p>
          </>
        )}
        {running ? (
          <button className="fd-btn ghost big" onClick={stopBulk}>
            멈추기
          </button>
        ) : (
          <button className="fd-btn blue big" onClick={closeBulk}>
            닫기
          </button>
        )}
      </div>
    </div>
  );
}
