import { useEffect } from 'react';
import { Chart } from '../components/Chart';
import { BookPanel, OrderBook } from '../components/OrderBook';
import { AccountPanel, OrderPanel } from '../components/OrderPanel';
import { Positions } from '../components/Positions';
import { SymbolBar } from '../components/SymbolBar';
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
  // 차트 · 호가 · 주문폼을 한 화면에 (보기 전환 없음)
  return (
    <div className="trade-mobile">
      <SymbolBar />
      <div className="m-chart-top panel">
        <Chart />
      </div>
      <div className="m-trade panel">
        <OrderBook rows={6} compact />
        <OrderPanel compact />
      </div>
      <Positions />
      <AccountPanel />
    </div>
  );
}
