import { Shell } from './components/Shell';
import { Toasts } from './components/Common';
import { TradePage } from './pages/Trade';
import { WalletPage } from './pages/Wallet';
import { LobbyPage } from './pages/Lobby';
import { CasinoPage } from './pages/Casino';
import { BinaryPage } from './pages/Binary';
import { FairnessPage } from './pages/Fairness';
import { useMarket, useUi } from './ui';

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
  return (
    <Shell>
      {error && needsMarket && <div className="banner">{error}</div>}
      {page === 'lobby' && <LobbyPage />}
      {page === 'casino' && <CasinoPage />}
      {page === 'futures' && (ready ? <TradePage /> : <Skeleton />)}
      {page === 'binary' && (ready ? <BinaryPage /> : <Skeleton />)}
      {page === 'wallet' && <WalletPage />}
      {page === 'fairness' && <FairnessPage />}
      <Toasts />
    </Shell>
  );
}
