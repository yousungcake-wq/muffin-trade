import { CryptoSwitch } from '../components/Shell';
import { useEffect } from 'react';
import { Chart } from '../components/Chart';
import { BookPanel, OrderBook } from '../components/OrderBook';
import { AccountPanel, OrderPanel } from '../components/OrderPanel';
import { Positions } from '../components/Positions';
import { SymbolBar } from '../components/SymbolBar';
import { useIsMobile, useUi } from '../ui';
import { watchSymbol } from '../market/feed';
import { ChartResizer } from '../components/ChartResizer';
import { useChartLayout } from '../components/chartLayout';

export function TradePage() {
  const symbol = useUi((u) => u.symbol);
  const interval = useUi((u) => u.interval);
  // 차트가 없는 화면(모바일 주문 보기)에서도 호가·체결 스트림 유지
  useEffect(() => watchSymbol(symbol, interval), [symbol, interval]);
  return useIsMobile() ? <MobileTrade /> : <DesktopTrade />;
}

function DesktopTrade() {
  const h = useChartLayout((c) => c.h);
  const collapsed = useChartLayout((c) => c.collapsed);
  return (
    <div
      className={'trade-desktop' + (collapsed ? ' chart-collapsed' : '')}
      style={{ gridTemplateRows: collapsed ? '60px 40px minmax(460px, auto) auto' : `60px ${h}px auto auto` }}
    >
      <div className="a-sym">
        <SymbolBar />
      </div>
      <div className="a-chart">
        <Chart collapsible />
        <ChartResizer />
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
  // 차트 · 호가 · 주문폼을 한 화면에 (보기 전환 없음). 차트는 접거나 높이 조절 가능
  const mh = useChartLayout((c) => c.mh);
  const collapsed = useChartLayout((c) => c.collapsed);
  return (
    <div className="trade-mobile">
      <CryptoSwitch />
      <SymbolBar />
      <div className="m-chart-wrap">
        <div className="m-chart-top panel" style={{ height: collapsed ? 34 : mh }}>
          <Chart collapsible />
        </div>
        <ChartResizer mobile />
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
