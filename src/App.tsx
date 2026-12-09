import { Shell } from './components/Shell';
import { Toasts } from './components/Common';
import { FxLayer } from './fx/FxLayer';
import { TradePage } from './pages/Trade';
import { WalletPage } from './pages/Wallet';
import { LobbyPage } from './pages/Lobby';
import { CasinoPage } from './pages/Casino';
import { BinaryPage } from './pages/Binary';
import { FairnessPage } from './pages/Fairness';
import { FarmPage } from './pages/Farm';
import { useEffect } from 'react';
import { useGame, useMarket, useUi } from './ui';
import { watchFast } from './market/feed';
import { GamesPage } from './pages/Games';
import { MarketsPage } from './pages/Markets';
import { BrowserPage } from './pages/Browser';
import { RecordsPage } from './pages/Records';
import { InvitePage } from './pages/Invite';
import { RelicPage } from './pages/Relic';
import { ProfilePage } from './pages/Profile';
import { loadMine } from './relic/api';

/**
 * 빠른 시세(최우선 호가)는 어느 화면에 있든 계속 받는다.
 * 선택 심볼 + 바이너리 상위 10개 + 진행 중 바이너리 · 선물 포지션 심볼 → 다른 페이지에 다녀와도 틱 차트가 끊기지 않는다.
 */
function useFastFeed() {
  const symbol = useUi((u) => u.symbol);
  const ready = useMarket((m) => m.ready);
  const top = useMarket((m) => m.list.slice(0, 10).slice().sort().join(','));
  const open = useGame((g) => [...g.binary.map((b) => b.symbol), ...Object.keys(g.positions)].sort().join(','));
  useEffect(() => {
    if (!ready) return;
    watchFast([...(open ? open.split(',') : []), ...(top ? top.split(',') : []), symbol]);
  }, [ready, open, top, symbol]);
}

function Skeleton() {
  return (
    <div className="skeleton">
      <div className="sk sk-bar" />
      <div className="sk-grid">
        <div className="sk" />
        <div className="sk" />
        <div className="sk" />
      </div>
    </div>
  );
}

export function App() {
  const page = useUi((u) => u.page);
  // 대표 유물(하단 메뉴 계정 아이콘)을 처음에 한 번
  useEffect(() => void loadMine(), []);
  const error = useMarket((m) => m.error);
  const ready = useMarket((m) => m.ready);
  const needsMarket = page === 'futures' || page === 'binary' || page === 'markets';
  useFastFeed();
  return (
    <Shell>
      {error && needsMarket && <div className="banner">{error}</div>}
      {page === 'lobby' && <LobbyPage />}
      {page === 'games' && <GamesPage />}
      {page === 'markets' && (ready ? <MarketsPage /> : <Skeleton />)}
      {page === 'browser' && <BrowserPage />}
      {page === 'casino' && <CasinoPage />}
      {page === 'futures' && (ready ? <TradePage /> : <Skeleton />)}
      {page === 'binary' && (ready ? <BinaryPage /> : <Skeleton />)}
      {page === 'farm' && <FarmPage />}
      {page === 'wallet' && <WalletPage />}
      {page === 'fairness' && <FairnessPage />}
      {page === 'records' && <RecordsPage />}
      {page === 'invite' && <InvitePage />}
      {page === 'relic' && <RelicPage />}
      {page === 'account' && <ProfilePage />}
      <Toasts />
      <FxLayer />
    </Shell>
  );
}
