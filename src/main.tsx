import './bsky/boot';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startMarket } from './market/feed';
import { startEngine } from './engine/store';
import { startFxWatch } from './fx/watch';
import { startPrefsSync } from './net/prefs';
import { net } from './net/client';
import { useStore } from './lib/store';
import { AuthPage, Splash } from './pages/Auth';
import { APP_VERSION, openExternal, snoozeUpdate, startNative, update, updateHidden } from './native';
import { startBrowser } from './browser/panel';
import { startWatchBonus } from './browser/watch';
import { startActivityLog } from './records/activity';
import { startTicker } from './engine/ticker';
import './fx.css';
import '@fontsource-variable/outfit';
import './styles.css';
import './shell.css';
import './casino.css';
import './browser.css';
import './relic.css';

// 예전(서버 이전) 이 기기 저장 데이터는 쓰지 않는다 — 계정으로 새로 시작
localStorage.removeItem('muffin-trade:v1');
localStorage.removeItem('muffin-trade:lastSeen');
startPrefsSync();
startNative();
startBrowser();
startWatchBonus();
startActivityLog();
startTicker();
// 서버에서 첫 상태를 받은 뒤에 결과 연출 감시를 시작 (예전 기록에 연출이 터지지 않게)
startEngine(startFxWatch);
startMarket();

/** 새 버전 안내: 받을 때까지 앱을 열거나 돌아올 때마다, 그리고 '나중에' 5분 뒤 다시 뜬다 */
function UpdateBanner() {
  const u = useStore(update, (x) => x);
  const hidden = useStore(updateHidden, (x) => x);
  if (!u || hidden) return null;
  return (
    <div className="update-modal" role="dialog" aria-modal="true">
      <div className="um-card">
        <div className="um-badge">UPDATE</div>
        <h2>새 버전이 나왔어요</h2>
        <div className="um-ver">
          <span>{APP_VERSION}</span>
          <b>→</b>
          <span className="new">{u.version}</span>
        </div>
        <p>새 게임과 수정 사항은 업데이트해야 앱에 들어와요. 받은 APK 를 눌러 설치하면 기록은 그대로 이어져요.</p>
        <button className="btn-accent um-go" onClick={() => openExternal(u.url)}>
          지금 업데이트
        </button>
        <button className="um-later" onClick={snoozeUpdate}>
          나중에 (5분 뒤 다시 알림)
        </button>
      </div>
    </div>
  );
}

function Root() {
  const phase = useStore(net, (n) => n.phase);
  const online = useStore(net, (n) => n.online);
  if (phase === 'auth') return <AuthPage />;
  if (phase === 'loading') return <Splash />;
  return (
    <>
      {!online && <div className="net-banner">서버와 다시 연결하는 중…</div>}
      <UpdateBanner />
      <App />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
