import { StatusBar, TopBar } from './components/TopBar';
import { Toasts } from './components/Common';
import { TradePage } from './pages/Trade';
import { AssetsPage } from './pages/Assets';
import { WalletPage } from './pages/Wallet';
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
  return (
    <div className="app">
      <TopBar />
      {error && <div className="banner">{error}</div>}
      <main className={'main page-' + page}>
        {page === 'trade' && (ready ? <TradePage /> : <Skeleton />)}
        {page === 'assets' && <AssetsPage />}
        {page === 'wallet' && <WalletPage />}
      </main>
      <StatusBar />
      <Toasts />
    </div>
  );
}
