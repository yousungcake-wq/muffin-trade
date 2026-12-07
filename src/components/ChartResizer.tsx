import { useRef } from 'react';
import { CHART_MAX, CHART_MAX_M, CHART_MIN, CHART_MIN_M, DEFAULT_H, chartLayout, layoutKeys, useChartSize, type ChartScope } from './chartLayout';

/** 차트 아래 끌어서 높이 조절 (마우스·터치). 더블클릭(탭)하면 기본 높이 */
export function ChartResizer({ mobile, scope = 'trade' }: { mobile?: boolean; scope?: ChartScope }) {
  const { collapsed } = useChartSize(scope);
  const drag = useRef<{ y: number; h: number } | null>(null);
  if (collapsed) return null;
  const keys = layoutKeys(scope);
  const key = mobile ? keys.mh : keys.h;
  const [min, max] = mobile ? [CHART_MIN_M, Math.min(CHART_MAX_M, window.innerHeight - 200)] : [CHART_MIN, CHART_MAX];
  const end = () => {
    drag.current = null;
    document.body.classList.remove('resizing');
  };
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
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => chartLayout.set((c) => ({ ...c, [key]: mobile ? DEFAULT_H[scope].m : DEFAULT_H[scope].d }))}
    >
      <i />
    </div>
  );
}
