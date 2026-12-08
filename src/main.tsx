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
import { openExternal, startNative, update } from './native';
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

function UpdateBanner() {
  const u = useStore(update, (x) => x);
  if (!u) return null;
  return (
    <div className="update-banner">
      <span>새 버전 {u.version}이 나왔어요</span>
      <button className="btn-accent sm" onClick={() => openExternal(u.url)}>
        받기
      </button>
      <button className="ub-x" aria-label="닫기" onClick={() => update.set(null)}>
        ×
      </button>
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
