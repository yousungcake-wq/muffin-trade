import { BottomNav, TopBar } from './components/TopBar';
import { Toasts } from './components/Common';
import { TradePage } from './pages/Trade';
import { AssetsPage } from './pages/Assets';
import { WalletPage } from './pages/Wallet';
import { useMarket, useUi } from './ui';

export function App() {
  const page = useUi((u) => u.page);
  const error = useMarket((m) => m.error);
  const ready = useMarket((m) => m.ready);
  return (
    <div className="app">
      <TopBar />
      {error && <div className="banner danger">{error}</div>}
      <main className={'main page-' + page}>
        {page === 'trade' && (ready ? <TradePage /> : <div className="loading">🧁 시장 데이터를 굽는 중…</div>)}
        {page === 'assets' && <AssetsPage />}
        {page === 'wallet' && <WalletPage />}
      </main>
      <footer className="footer muted small">
        Muffin Trade는 실제 돈이 오가지 않는 <b>모의 선물거래 게임</b>입니다. 시세 데이터: Aster 공개 API · 차트:{' '}
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
          TradingView Lightweight Charts™
        </a>{' '}
        ·{' '}
        <a href="https://github.com/yousungcake-wq/muffin-trade" target="_blank" rel="noreferrer">
          GitHub
        </a>
      </footer>
      <BottomNav />
      <Toasts />
    </div>
  );
}
