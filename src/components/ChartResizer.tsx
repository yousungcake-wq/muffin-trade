import { useRef } from 'react';
import { CHART_MAX, CHART_MAX_M, CHART_MIN, CHART_MIN_M, chartLayout, useChartLayout } from './chartLayout';

/** 차트 아래 끌어서 높이 조절 (마우스·터치). 더블클릭(탭)하면 기본 높이 */
export function ChartResizer({ mobile }: { mobile?: boolean }) {
  const collapsed = useChartLayout((c) => c.collapsed);
  const drag = useRef<{ y: number; h: number } | null>(null);
  if (collapsed) return null;
  const key = mobile ? 'mh' : 'h';
  const [min, max] = mobile ? [CHART_MIN_M, Math.min(CHART_MAX_M, window.innerHeight - 200)] : [CHART_MIN, CHART_MAX];
  return (
    <div
      className="chart-resizer"
      role="separator"
      aria-orientation="horizontal"
      aria-label="차트 높이 조절"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, h: chartLayout.get()[key] };
        document.body.classList.add('resizing');
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const h = Math.round(Math.min(max, Math.max(min, d.h + e.clientY - d.y)));
        chartLayout.set((c) => (c[key] === h ? c : { ...c, [key]: h }));
      }}
      onPointerUp={() => {
        drag.current = null;
        document.body.classList.remove('resizing');
      }}
      onPointerCancel={() => {
        drag.current = null;
        document.body.classList.remove('resizing');
      }}
      onDoubleClick={() => chartLayout.set((c) => ({ ...c, [key]: mobile ? 300 : 600 }))}
    >
      <i />
    </div>
  );
}
