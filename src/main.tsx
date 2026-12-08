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
import './fx.css';
import '@fontsource-variable/outfit';
import './styles.css';
import './shell.css';
import './casino.css';

// 예전(서버 이전) 이 기기 저장 데이터는 쓰지 않는다 — 계정으로 새로 시작
localStorage.removeItem('muffin-trade:v1');
localStorage.removeItem('muffin-trade:lastSeen');
startPrefsSync();
// 서버에서 첫 상태를 받은 뒤에 결과 연출 감시를 시작 (예전 기록에 연출이 터지지 않게)
startEngine(startFxWatch);
startMarket();

function Root() {
  const phase = useStore(net, (n) => n.phase);
  const online = useStore(net, (n) => n.online);
  if (phase === 'auth') return <AuthPage />;
  if (phase === 'loading') return <Splash />;
  return (
    <>
      {!online && <div className="net-banner">서버와 다시 연결하는 중…</div>}
      <App />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
