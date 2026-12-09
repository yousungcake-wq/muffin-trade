import { useEffect, useState } from 'react';
import { Chart, INTERVALS } from './Chart';
import { TickChart } from './TickChart';
import { I } from './Icons';
import { toggleChart, useChartSize } from './chartLayout';
import { ui, useUi } from '../ui';
import type { BinaryPosition } from '../engine/types';

export const TICK_WINDOWS: { key: string; label: string; ms: number }[] = [
  { key: '1m', label: '1분', ms: 60_000 },
  { key: '2m', label: '2분', ms: 2 * 60_000 },
  { key: '5m', label: '5분', ms: 5 * 60_000 },
  { key: '15m', label: '15분', ms: 15 * 60_000 },
  { key: '1h', label: '1시간', ms: 75 * 60_000 },
];
const KEY = 'muffin-trade:binary:chart';
type Mode = 'line' | 'candle';
const load = (): { mode: Mode; win: string } => {
  try {
    return { mode: 'line', win: '2m', ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { mode: 'line', win: '2m' };
  }
};

/** 만기를 다 담을 수 있는 가장 짧은 창 (미래 여백은 창의 최대 60%) */
export function windowFor(durationMs: number) {
  return (TICK_WINDOWS.find((w) => w.ms * 0.55 >= durationMs) ?? TICK_WINDOWS[TICK_WINDOWS.length - 1]).key;
}

export function BinaryChart({ symbol, prec, binaries, fit }: { symbol: string; prec: number; binaries: BinaryPosition[]; fit?: { ms: number } }) {
  const [cfg, setCfg] = useState(load);
  const { collapsed } = useChartSize('binary');
  const interval = useUi((u) => u.interval);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(cfg)), [cfg]);
  // 새 베팅의 만기가 화면 밖이면 창을 넓힘
  useEffect(() => {
    if (!fit) return;
    const need = windowFor(fit.ms);
    setCfg((c) => {
      const cur = TICK_WINDOWS.findIndex((w) => w.key === c.win);
      const want = TICK_WINDOWS.findIndex((w) => w.key === need);
      return want > cur ? { ...c, win: need } : c;
    });
  }, [fit]);
  const win = TICK_WINDOWS.find((w) => w.key === cfg.win) ?? TICK_WINDOWS[0];
  const mine = binaries.filter((b) => b.symbol === symbol);

  return (
    <div className={'chart-wrap bin-chart-wrap' + (collapsed ? ' collapsed' : '')}>
      <div className="chart-toolbar bin-toolbar">
        <div className="mini-seg ct-mode">
          <button className={cfg.mode === 'line' ? 'on' : ''} onClick={() => setCfg((c) => ({ ...c, mode: 'line' }))} title="실시간 라인">
            <I.Chart size={14} /> 라인
          </button>
          <button className={cfg.mode === 'candle' ? 'on' : ''} onClick={() => setCfg((c) => ({ ...c, mode: 'candle' }))} title="캔들">
            <I.Candles size={14} /> 캔들
          </button>
        </div>
        <span className="ct-sep" />
        {!collapsed &&
          (cfg.mode === 'line'
            ? TICK_WINDOWS.map((w) => (
                <button key={w.key} className={w.key === cfg.win ? 'on' : ''} onClick={() => setCfg((c) => ({ ...c, win: w.key }))}>
                  {w.label}
                </button>
              ))
            : INTERVALS.map(([iv, label]) => (
                <button key={iv} className={iv === interval ? 'on' : ''} onClick={() => ui.set((u) => ({ ...u, interval: iv }))}>
                  {label}
                </button>
              )))}
        <span className="ct-right muted ct-live">
          <i className="live-dot" />
          {cfg.mode === 'line' ? '호가 중간값 · 실시간' : '최종 체결가'}
        </span>
        <button className={'ct-fold' + (collapsed ? '' : ' open')} onClick={() => toggleChart('binary')} aria-label={collapsed ? '차트 펼치기' : '차트 접기'} title={collapsed ? '차트 펼치기' : '차트 접기'}>
          <span className="ct-fold-label">{collapsed ? '펼치기' : ''}</span>
          <I.Chevron size={16} />
        </button>
      </div>
      {!collapsed && (
        <div className="chart">
          {cfg.mode === 'line' ? <TickChart symbol={symbol} prec={prec} binaries={mine} windowMs={win.ms} /> : <Chart toolbar={false} binaries={mine} />}
        </div>
      )}
    </div>
  );
}
