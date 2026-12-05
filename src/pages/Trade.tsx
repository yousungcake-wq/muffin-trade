import { useState } from 'react';
import { Chart } from '../components/Chart';
import { OrderBook, TradeTape } from '../components/OrderBook';
import { AccountBox, OrderPanel } from '../components/OrderPanel';
import { Positions } from '../components/Positions';
import { SymbolBar } from '../components/SymbolBar';
import { useIsMobile } from '../ui';

export function TradePage() {
  const mobile = useIsMobile();
  return mobile ? <MobileTrade /> : <DesktopTrade />;
}

function DesktopTrade() {
  const [side, setSide] = useState<'book' | 'trades'>('book');
  return (
    <div className="trade-desktop">
      <div className="td-symbol">
        <SymbolBar />
      </div>
      <div className="td-chart">
        <Chart />
      </div>
      <div className="td-book panel">
        <div className="tabs small">
          <button className={side === 'book' ? 'active' : ''} onClick={() => setSide('book')}>
            호가
          </button>
          <button className={side === 'trades' ? 'active' : ''} onClick={() => setSide('trades')}>
            최근 체결
          </button>
        </div>
        {side === 'book' ? <OrderBook rows={14} /> : <TradeTape rows={30} />}
      </div>
      <div className="td-order">
        <OrderPanel />
      </div>
      <div className="td-positions">
        <Positions />
      </div>
    </div>
  );
}

function MobileTrade() {
  const [view, setView] = useState<'chart' | 'trades' | 'none'>('chart');
  return (
    <div className="trade-mobile">
      <SymbolBar />
      <div className="tabs small mt-tabs">
        <button className={view === 'chart' ? 'active' : ''} onClick={() => setView(view === 'chart' ? 'none' : 'chart')}>
          차트
        </button>
        <button className={view === 'trades' ? 'active' : ''} onClick={() => setView(view === 'trades' ? 'none' : 'trades')}>
          최근 체결
        </button>
      </div>
      {view === 'chart' && (
        <div className="mt-chart">
          <Chart />
        </div>
      )}
      {view === 'trades' && (
        <div className="panel mt-trades">
          <TradeTape rows={15} />
        </div>
      )}
      <div className="mt-order">
        <OrderPanel compact />
        <div className="panel mt-book">
          <OrderBook rows={8} compact />
        </div>
      </div>
      <Positions />
      <div className="panel mt-account">
        <AccountBox />
      </div>
    </div>
  );
}
