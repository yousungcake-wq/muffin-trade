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
import { toggleChart, useChartLayout } from './chartLayout';
import { I } from './Icons';
import type { BinaryPosition } from '../engine/types';
import { binaryStatus, fmtLeft } from './binaryStatus';

const INTERVALS: [string, string][] = [
  ['1m', '1m'],
  ['5m', '5m'],
  ['15m', '15m'],
  ['1h', '1H'],
  ['4h', '4H'],
  ['1d', '1D'],
  ['1w', '1W'],
];

interface ChartProps {
  collapsible?: boolean;
  /** false면 툴바 없이 차트만 (바이너리처럼 바깥에서 툴바를 그릴 때) */
  toolbar?: boolean;
  /** 주어지면 선물 포지션 대신 바이너리 진입가·남은 시간을 가격선으로 */
  binaries?: BinaryPosition[];
}

export { INTERVALS };

export function Chart({ collapsible = false, toolbar = true, binaries }: ChartProps) {
  const collapsed = useChartLayout((c) => c.collapsed) && collapsible;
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
      layout: { background: { color: 'transparent' }, textColor: '#8193a3', fontFamily: 'Outfit Variable, Pretendard Variable, sans-serif', fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: 'rgba(255,255,255,0.035)' }, horzLines: { color: 'rgba(255,255,255,0.035)' } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#555', labelBackgroundColor: '#2a3c4b' },
        horzLine: { color: '#555', labelBackgroundColor: '#2a3c4b' },
      },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
      timeScale: { borderColor: 'rgba(255,255,255,0.08)', timeVisible: true, secondsVisible: false },
    });
    candles.current = c.addCandlestickSeries({
      upColor: '#2fd27a',
      downColor: '#ff5c6c',
      borderVisible: false,
      wickUpColor: '#2fd27a',
      wickDownColor: '#ff5c6c',
    });
    volume.current = c.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' } });
    c.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      candles.current = null;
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
    // 가격대가 크게 다른 종목으로 바꿔도 새 시세를 찾아가게: 세로 축을 자동으로 되돌린다
    chart.current?.priceScale('right').applyOptions({ autoScale: true });
    fetchKlines(symbol, interval, 500)
      .then((data) => {
        if (!alive) return;
        candles.current?.setData(data.map((d) => ({ ...d, time: d.time as UTCTimestamp })));
        chart.current?.priceScale('right').applyOptions({ autoScale: true });
        volume.current?.setData(
          data.map((d) => ({
            time: d.time as UTCTimestamp,
            value: d.volume,
            color: d.close >= d.open ? 'rgba(31,203,135,0.4)' : 'rgba(245,108,106,0.4)',
          })),
        );
        chart.current?.timeScale().scrollToRealTime();
      })
      .catch(() => {});
    const off = onKline((k, iv, sym) => {
      if (!alive || iv !== interval || sym !== symbol) return;
      try {
        candles.current?.update({ ...k, time: k.time as UTCTimestamp });
        volume.current?.update({
          time: k.time as UTCTimestamp,
          value: k.volume,
          color: k.close >= k.open ? 'rgba(31,203,135,0.4)' : 'rgba(245,108,106,0.4)',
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

  // 바이너리 진입가선 (남은 시간·승패 1초마다 갱신)
  useEffect(() => {
    const s = candles.current;
    if (!s || !binaries) return;
    let mine: IPriceLine[] = [];
    const draw = () => {
      mine.forEach((l) => s.removePriceLine(l));
      mine = [];
      const now = Date.now();
      for (const b of binaries) {
        if (b.symbol !== symbol) continue;
        const st = binaryStatus(b);
        const color = st === 'win' ? '#2fd27a' : st === 'lose' ? '#ff5c6c' : '#8193a3';
        mine.push(
          s.createPriceLine({
            price: b.strike,
            color,
            title: `${b.direction === 'up' ? '▲' : '▼'} ${b.amount} · ${fmtLeft(b.expiresAt - now)}`,
            lineStyle: LineStyle.Solid,
            lineWidth: 2,
            axisLabelVisible: true,
          }),
        );
      }
    };
    draw();
    const t = setInterval(draw, 1000);
    return () => {
      clearInterval(t);
      // 차트가 먼저 해제됐을 수 있음
      if (candles.current === s) mine.forEach((l) => s.removePriceLine(l));
    };
  }, [binaries, symbol]);

  // 포지션/주문 가격선
  useEffect(() => {
    const s = candles.current;
    if (!s || binaries) return;
    lines.current.forEach((l) => s.removePriceLine(l));
    lines.current = [];
    const add = (price: number, color: string, title: string, style = LineStyle.Dashed) =>
      lines.current.push(s.createPriceLine({ price, color, title, lineStyle: style, lineWidth: 1, axisLabelVisible: true }));
    if (pos) {
      add(pos.entry, pos.side === 'long' ? '#2fd27a' : '#ff5c6c', `${pos.side === 'long' ? 'LONG' : 'SHORT'} ${pos.leverage}x`, LineStyle.Solid);
      add(liqPrice(pos), '#e6bc8b', '청산');
      if (pos.tp) add(pos.tp, '#2fd27a', 'TP');
      if (pos.sl) add(pos.sl, '#ff5c6c', 'SL');
    }
    for (const o of orders) if (o.symbol === symbol) add(o.price, '#cacacb', `지정가 ${o.side === 'long' ? '매수' : '매도'}`, LineStyle.Dotted);
  }, [pos, orders, symbol, binaries]);

  return (
    <div className={'chart-wrap panel' + (collapsed ? ' collapsed' : '')}>
      {toolbar && (
      <div className="chart-toolbar">
        {INTERVALS.map(([iv, label]) => (
          <button key={iv} className={iv === interval ? 'on' : ''} onClick={() => ui.set((u) => ({ ...u, interval: iv }))}>
            {label}
          </button>
        ))}
        <span className="ct-right muted">최종 가격 · {symbol}</span>
        {collapsible && (
          <button className={'ct-fold' + (collapsed ? '' : ' open')} onClick={() => toggleChart()} aria-label={collapsed ? '차트 펼치기' : '차트 접기'} title={collapsed ? '차트 펼치기' : '차트 접기'}>
            <span className="ct-fold-label">{collapsed ? '차트 펼치기' : ''}</span>
            <I.Chevron size={16} />
          </button>
        )}
      </div>
      )}
      <div className="chart" ref={box} />
    </div>
  );
}
