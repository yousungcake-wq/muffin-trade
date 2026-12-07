import { Shell } from './components/Shell';
import { Toasts } from './components/Common';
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

/** 바이너리 화면이거나 진행 중인 바이너리가 있으면 빠른 시세(최우선 호가) 구독 */
function useFastFeed(page: string) {
  const symbol = useUi((u) => u.symbol);
  const ready = useMarket((m) => m.ready);
  const open = useGame((g) => g.binary.map((b) => b.symbol).sort().join(','));
  useEffect(() => {
    if (!ready) return;
    watchFast([...(open ? open.split(',') : []), page === 'binary' ? symbol : '']);
  }, [ready, open, page, symbol]);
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
  const error = useMarket((m) => m.error);
  const ready = useMarket((m) => m.ready);
  const needsMarket = page === 'futures' || page === 'binary';
  useFastFeed(page);
  return (
    <Shell>
      {error && needsMarket && <div className="banner">{error}</div>}
      {page === 'lobby' && <LobbyPage />}
      {page === 'casino' && <CasinoPage />}
      {page === 'futures' && (ready ? <TradePage /> : <Skeleton />)}
      {page === 'binary' && (ready ? <BinaryPage /> : <Skeleton />)}
      {page === 'farm' && <FarmPage />}
      {page === 'wallet' && <WalletPage />}
      {page === 'fairness' && <FairnessPage />}
      <Toasts />
    </Shell>
  );
}
