import { useEffect, useRef } from 'react';
import {
  createChart,
  CrosshairMode,
  LineStyle,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { fetchKlines } from '../market/api';
import { onKline, watchSymbol } from '../market/feed';
import { liqPrice } from '../engine/game';
import { ui, useGame, useUi } from '../ui';
import { usePrec } from './SymbolBar';

const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'];

export function Chart() {
  const symbol = useUi((u) => u.symbol);
  const interval = useUi((u) => u.interval);
  const prec = usePrec(symbol);
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const candles = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volume = useRef<ISeriesApi<'Histogram'> | null>(null);
  const lines = useRef<IPriceLine[]>([]);
  const pos = useGame((g) => g.positions[symbol]);
  const orders = useGame((g) => g.orders);

  // 차트 생성
  useEffect(() => {
    const el = box.current!;
    const c = createChart(el, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: '#848e9c', fontFamily: 'inherit', attributionLogo: true },
      grid: { vertLines: { color: 'rgba(255,255,255,0.04)' }, horzLines: { color: 'rgba(255,255,255,0.04)' } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
      timeScale: { borderColor: 'rgba(255,255,255,0.08)', timeVisible: true, secondsVisible: false },
    });
    candles.current = c.addCandlestickSeries({
      upColor: '#2ebd85',
      downColor: '#f6465d',
      borderVisible: false,
      wickUpColor: '#2ebd85',
      wickDownColor: '#f6465d',
    });
    volume.current = c.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' } });
    c.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
    };
  }, []);

  // 데이터 로드 + 실시간
  useEffect(() => {
    let alive = true;
    watchSymbol(symbol, interval);
    const minMove = Math.pow(10, -prec);
    candles.current?.applyOptions({ priceFormat: { type: 'price', precision: prec, minMove } });
    candles.current?.setData([]);
    volume.current?.setData([]);
    fetchKlines(symbol, interval, 500)
      .then((data) => {
        if (!alive) return;
        candles.current?.setData(data.map((d) => ({ ...d, time: d.time as UTCTimestamp })));
        volume.current?.setData(
          data.map((d) => ({
            time: d.time as UTCTimestamp,
            value: d.volume,
            color: d.close >= d.open ? 'rgba(46,189,133,0.35)' : 'rgba(246,70,93,0.35)',
          })),
        );
        chart.current?.timeScale().scrollToRealTime();
      })
      .catch(() => {});
    const off = onKline((k, iv) => {
      if (!alive || iv !== interval) return;
      try {
        candles.current?.update({ ...k, time: k.time as UTCTimestamp });
        volume.current?.update({
          time: k.time as UTCTimestamp,
          value: k.volume,
          color: k.close >= k.open ? 'rgba(46,189,133,0.35)' : 'rgba(246,70,93,0.35)',
        });
      } catch {
        /* 초기 데이터 로드 전 */
      }
    });
    return () => {
      alive = false;
      off();
    };
  }, [symbol, interval, prec]);

  // 포지션/주문 가격선
  useEffect(() => {
    const s = candles.current;
    if (!s) return;
    lines.current.forEach((l) => s.removePriceLine(l));
    lines.current = [];
    const add = (price: number, color: string, title: string, style = LineStyle.Dashed) =>
      lines.current.push(s.createPriceLine({ price, color, title, lineStyle: style, lineWidth: 1, axisLabelVisible: true }));
    if (pos) {
      add(pos.entry, pos.side === 'long' ? '#2ebd85' : '#f6465d', `${pos.side === 'long' ? 'LONG' : 'SHORT'} ${pos.leverage}x`, LineStyle.Solid);
      add(liqPrice(pos), '#f0b90b', '청산');
      if (pos.tp) add(pos.tp, '#2ebd85', 'TP');
      if (pos.sl) add(pos.sl, '#f6465d', 'SL');
    }
    for (const o of orders) if (o.symbol === symbol) add(o.price, '#8b93a7', `지정가 ${o.side === 'long' ? '매수' : '매도'}`, LineStyle.Dotted);
  }, [pos, orders, symbol]);

  return (
    <div className="chart-wrap panel">
      <div className="chart-toolbar">
        {INTERVALS.map((iv) => (
          <button key={iv} className={iv === interval ? 'active' : ''} onClick={() => ui.set((u) => ({ ...u, interval: iv }))}>
            {iv}
          </button>
        ))}
      </div>
      <div className="chart" ref={box} />
    </div>
  );
}
