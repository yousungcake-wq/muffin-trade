import { useEffect, useState } from 'react';
import { Chart } from '../components/Chart';
import { BookPanel, OrderBook, TradeTape } from '../components/OrderBook';
import { AccountPanel, OrderPanel } from '../components/OrderPanel';
import { Positions } from '../components/Positions';
import { SymbolBar } from '../components/SymbolBar';
import { I } from '../components/Icons';
import { useIsMobile, useUi } from '../ui';
import { watchSymbol } from '../market/feed';

export function TradePage() {
  const symbol = useUi((u) => u.symbol);
  const interval = useUi((u) => u.interval);
  // 차트가 없는 화면(모바일 주문 보기)에서도 호가·체결 스트림 유지
  useEffect(() => watchSymbol(symbol, interval), [symbol, interval]);
  return useIsMobile() ? <MobileTrade /> : <DesktopTrade />;
}

function DesktopTrade() {
  return (
    <div className="trade-desktop">
      <div className="a-sym">
        <SymbolBar />
      </div>
      <div className="a-chart">
        <Chart />
      </div>
      <div className="a-book">
        <BookPanel />
      </div>
      <div className="a-order">
        <OrderPanel />
      </div>
      <div className="a-pos">
        <Positions />
      </div>
      <div className="a-acct">
        <AccountPanel />
      </div>
    </div>
  );
}

function MobileTrade() {
  const [view, setView] = useState<'trade' | 'chart'>('trade');
  return (
    <div className="trade-mobile">
      <SymbolBar />
      {view === 'trade' ? (
        <div className="m-trade panel">
          <OrderBook rows={6} compact />
          <OrderPanel compact />
        </div>
      ) : (
        <div className="m-chart">
          <Chart />
          <div className="panel m-tape">
            <TradeTape rows={12} />
          </div>
        </div>
      )}
      <Positions />
      <AccountPanel />
      <div className="float-toggle" role="tablist">
        <button className={view === 'trade' ? 'on' : ''} onClick={() => setView('trade')} aria-label="주문">
          <I.Book size={20} />
        </button>
        <button className={view === 'chart' ? 'on' : ''} onClick={() => setView('chart')} aria-label="차트">
          <I.Candles size={20} />
        </button>
      </div>
    </div>
  );
}
