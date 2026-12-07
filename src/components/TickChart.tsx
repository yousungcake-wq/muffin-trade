import { useEffect, useRef } from 'react';
import { getFast, getTicks } from '../market/feed';
import type { BinaryPosition } from '../engine/types';
import { fmtLeft } from './binaryStatus';

const C = {
  accent: '#a6e43c',
  ink: '#13200a',
  up: '#2fd27a',
  down: '#ff5c6c',
  muted: '#8193a3',
  grid: 'rgba(255,255,255,0.045)',
  text: '#8193a3',
  tag: '#2a3c4b',
};
const FONT = '11px Outfit Variable, Pretendard Variable, sans-serif';
const BOLD = '600 11px Outfit Variable, Pretendard Variable, sans-serif';
const AXIS_W = 70;
const AXIS_H = 22;
const FUTURE = 0.2; // 기본 오른쪽 여백(미래) 비율
const FUTURE_MAX = 0.6; // 만기선을 보여주려고 늘릴 수 있는 최대 비율
const TIME_STEPS = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].map((s) => s * 1000);

function niceStep(range: number, count: number) {
  const raw = range / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}
const pad2 = (n: number) => String(n).padStart(2, '0');
function fmtClock(t: number, sec: boolean) {
  const d = new Date(t);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}` + (sec ? `:${pad2(d.getSeconds())}` : '');
}
function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, fg: string, align: 'left' | 'right' | 'center' = 'left') {
  ctx.font = BOLD;
  const w = ctx.measureText(text).width + 10;
  const h = 18;
  const x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x0, y - h / 2, w, h, 4);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x0 + 5, y + 0.5);
  return w;
}

/**
 * 바이너리용 실시간 틱 라인 차트 (캔버스).
 * 최우선 호가 중간값을 매끄럽게 따라가며, 진행 중인 바이너리의 진입가·만기선·남은 시간·승패를 그린다.
 */
export function TickChart({ symbol, prec, binaries, windowMs }: { symbol: string; prec: number; binaries: BinaryPosition[]; windowMs: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const props = useRef({ symbol, prec, binaries, windowMs });
  props.current = { symbol, prec, binaries, windowMs };
  const hover = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let w = 0;
    let h = 0;
    let dpr = 1;
    const ro = new ResizeObserver(() => {
      const r = cv.getBoundingClientRect();
      dpr = window.devicePixelRatio || 1;
      w = r.width;
      h = r.height;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    });
    ro.observe(cv);

    let raf = 0;
    let lastFrame = performance.now();
    let disp: number | undefined;
    let lo: number | undefined;
    let hi: number | undefined;
    let win: number | undefined;
    let fut: number | undefined;
    let sym = '';

    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (!w || !h) return;
      const pf = performance.now();
      const dt = Math.min(200, pf - lastFrame);
      lastFrame = pf;
      const { symbol, prec, binaries, windowMs } = props.current;
      if (sym !== symbol) {
        sym = symbol;
        disp = lo = hi = undefined;
      }
      const now = Date.now();
      const ticks = getTicks(symbol);
      const target = getFast(symbol) ?? ticks[ticks.length - 1]?.p;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (target === undefined) {
        ctx.fillStyle = C.muted;
        ctx.font = FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('시세 불러오는 중…', w / 2, h / 2);
        return;
      }
      disp = disp === undefined ? target : disp + (target - disp) * Math.min(1, dt / 90);
      win = win === undefined ? windowMs : win + (windowMs - win) * Math.min(1, dt / 160);

      const pw = w - AXIS_W;
      const ph = h - AXIS_H;
      const mine = binaries.filter((b) => b.symbol === symbol);
      // 진행 중인 만기선이 보이도록 미래 여백을 늘림
      const lastExp = mine.reduce((m, b) => Math.max(m, b.expiresAt), 0);
      const wantFut = Math.min(win * FUTURE_MAX, Math.max(win * FUTURE, lastExp - now + win * 0.06));
      fut = fut === undefined ? wantFut : fut + (wantFut - fut) * Math.min(1, dt / 300);
      const right = now + fut;
      const left = right - win;
      const X = (t: number) => ((t - left) / win!) * pw;

      // 보이는 구간
      let i0 = ticks.length;
      while (i0 > 0 && ticks[i0 - 1].t >= left) i0--;
      if (i0 > 0) i0--; // 왼쪽 가장자리 이어지게
      let mn = disp;
      let mx = disp;
      for (let i = i0; i < ticks.length; i++) {
        const p = ticks[i].p;
        if (p < mn) mn = p;
        if (p > mx) mx = p;
      }
      for (const b of mine) {
        if (b.strike < mn) mn = b.strike;
        if (b.strike > mx) mx = b.strike;
      }
      const minRange = Math.max(disp * 0.00015, Math.pow(10, -prec) * 4);
      if (mx - mn < minRange) {
        const c = (mx + mn) / 2;
        mn = c - minRange / 2;
        mx = c + minRange / 2;
      }
      const padY = (mx - mn) * 0.18;
      const tLo = mn - padY;
      const tHi = mx + padY;
      const k = Math.min(1, dt / 260);
      lo = lo === undefined ? tLo : lo + (tLo - lo) * k;
      hi = hi === undefined ? tHi : hi + (tHi - hi) * k;
      // 값이 범위를 벗어나면 바로 넓힘
      if (tLo < lo) lo = tLo;
      if (tHi > hi) hi = tHi;
      const Y = (p: number) => ph - ((p - lo!) / (hi! - lo!)) * ph;

      // 격자 · 가격 눈금
      ctx.font = FONT;
      ctx.lineWidth = 1;
      const step = niceStep(hi - lo, Math.max(3, Math.floor(ph / 70)));
      const dec = Math.max(prec, Math.min(8, Math.max(0, -Math.floor(Math.log10(step)))));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
        const y = Math.round(Y(p)) + 0.5;
        ctx.strokeStyle = C.grid;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(pw, y);
        ctx.stroke();
        ctx.fillStyle = C.text;
        ctx.fillText(p.toFixed(Math.min(dec, prec + 2)), pw + 8, y);
      }
      // 시간 눈금
      const tStep = TIME_STEPS.find((s) => (s / win!) * pw >= 90) ?? 3600_000;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let t = Math.ceil(left / tStep) * tStep; t <= right; t += tStep) {
        const x = Math.round(X(t)) + 0.5;
        ctx.strokeStyle = C.grid;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, ph);
        ctx.stroke();
        ctx.fillStyle = C.text;
        ctx.fillText(fmtClock(t, tStep < 60_000), x, ph + AXIS_H / 2);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(pw + 0.5, 0);
      ctx.lineTo(pw + 0.5, ph);
      ctx.moveTo(0, ph + 0.5);
      ctx.lineTo(w, ph + 0.5);
      ctx.stroke();

      const xNow = X(now);
      const yNow = Y(disp);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, pw, ph);
      ctx.clip();
      const status = (b: BinaryPosition) => (disp === b.strike ? 'tie' : (b.direction === 'up' ? disp! > b.strike : disp! < b.strike) ? 'win' : 'lose');
      const colorOf = (s: string) => (s === 'win' ? C.up : s === 'lose' ? C.down : C.muted);

      // 가격선 + 영역 (선은 바이너리 표시 위에 다시 그림)
      const line = new Path2D();
      let lx = -Infinity;
      let started = false;
      let firstX = 0;
      for (let i = i0; i < ticks.length; i++) {
        const x = X(ticks[i].t);
        if (x > xNow) break;
        const y = Y(ticks[i].p);
        if (!started) {
          line.moveTo(x, y);
          firstX = x;
          started = true;
        } else if (x - lx < 0.6) {
          continue;
        } else line.lineTo(x, y);
        lx = x;
      }
      if (!started) {
        firstX = xNow;
        line.moveTo(xNow, yNow);
      }
      line.lineTo(xNow, yNow);
      const fill = new Path2D(line);
      fill.lineTo(xNow, ph);
      fill.lineTo(firstX, ph);
      fill.closePath();
      const area = ctx.createLinearGradient(0, 0, 0, ph);
      area.addColorStop(0, 'rgba(166,228,60,0.2)');
      area.addColorStop(1, 'rgba(166,228,60,0)');
      ctx.fillStyle = area;
      ctx.fill(fill);

      // 바이너리: 진입~만기 구간만 선으로. 만기 지점에 작은 방향 배지, 겹치면 오른쪽으로 쌓음.
      // 남은 시간은 만기 시각이 같은 것끼리 묶어서 위쪽에 한 번만.
      const sorted = [...mine].sort((p, q) => p.expiresAt - q.expiresAt || p.openedAt - q.openedAt);
      const R = 8; // 배지 반지름
      const badges: { x: number; y: number }[] = [];
      const clusters: { x: number; t: number; c: string }[] = [];
      for (const b of sorted) {
        const c = colorOf(status(b));
        const ys = Math.round(Y(b.strike)) + 0.5;
        const xo = X(b.openedAt);
        const xe = X(b.expiresAt);
        ctx.strokeStyle = c;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(Math.max(0, xo), ys);
        ctx.lineTo(Math.min(pw, xe), ys);
        ctx.stroke();
        if (xo >= 0) {
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.arc(xo, ys, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // 배지 위치: 만기 지점, 다른 배지와 겹치면 오른쪽으로
        let bx = Math.min(xe, pw - R - 2);
        for (let n = 0; n < 20; n++) {
          const u = badges.find((q) => Math.abs(q.y - ys) < R * 2 + 2 && Math.abs(q.x - bx) < R * 2 + 2);
          if (!u) break;
          bx = u.x + R * 2 + 3;
        }
        if (bx > pw - R - 2) {
          // 오른쪽 끝에 닿으면 끝에서부터 왼쪽으로
          bx = pw - R - 2;
          for (let n = 0; n < 20; n++) {
            if (!badges.some((q) => Math.abs(q.y - ys) < R * 2 + 2 && Math.abs(q.x - bx) < R * 2 + 2)) break;
            bx -= R * 2 + 3;
          }
        }
        badges.push({ x: bx, y: ys });
        if (bx - xe > R) {
          ctx.strokeStyle = c + '80';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(Math.min(xe, pw), ys);
          ctx.lineTo(bx, ys);
          ctx.stroke();
        }
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(bx, ys, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0b1218';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#0b1218';
        ctx.beginPath();
        const d = b.direction === 'up' ? -1 : 1;
        ctx.moveTo(bx - 4, ys - 2 * d);
        ctx.lineTo(bx + 4, ys - 2 * d);
        ctx.lineTo(bx, ys + 3 * d);
        ctx.closePath();
        // ▲는 위로: d=-1이면 꼭짓점이 위
        ctx.fill();
        const last = clusters[clusters.length - 1];
        const cx = Math.min(xe, pw);
        if (last && Math.abs(last.x - cx) < 4) {
          if (c !== last.c) last.c = C.muted;
        } else clusters.push({ x: cx, t: b.expiresAt, c });
      }
      // 만기선 + 남은 시간 (시각이 같은 만기는 하나로)
      ctx.font = BOLD;
      let lastRight = -Infinity;
      for (const k of clusters) {
        if (k.x < pw) {
          ctx.strokeStyle = k.c + '66';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(Math.round(k.x) + 0.5, 24);
          ctx.lineTo(Math.round(k.x) + 0.5, ph);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const remain = k.t - now;
        const text = (remain > 0 ? fmtLeft(remain) : '정산') + (k.x >= pw ? ' →' : '');
        const tw = ctx.measureText(text).width + 10;
        let tx = Math.max(4, Math.min(pw - tw - 2, k.x - tw / 2));
        if (tx < lastRight + 3) tx = lastRight + 3;
        if (tx + tw > pw - 2) continue; // 자리가 없으면 생략 (목록에서 확인)
        pill(ctx, tx, 12, text, k.c === C.muted ? C.tag : k.c, k.c === C.muted ? '#e6edf3' : '#0b1218');
        lastRight = tx + tw;
      }

      ctx.strokeStyle = C.accent;
      ctx.lineWidth = 2.25;
      ctx.lineJoin = 'round';
      ctx.stroke(line);

      // 현재가 수평선 · 점
      ctx.strokeStyle = 'rgba(166,228,60,0.75)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(xNow, Math.round(yNow) + 0.5);
      ctx.lineTo(pw, Math.round(yNow) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      const pulse = (pf % 1400) / 1400;
      ctx.fillStyle = `rgba(166,228,60,${0.35 * (1 - pulse)})`;
      ctx.beginPath();
      ctx.arc(xNow, yNow, 4 + pulse * 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.accent;
      ctx.beginPath();
      ctx.arc(xNow, yNow, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 축 태그: 진입가들, 현재가
      // 진입가는 축에 작은 삼각형만 (현재가 태그를 가리지 않게)
      for (const b of mine) {
        const y = Y(b.strike);
        if (y < 0 || y > ph) continue;
        ctx.fillStyle = colorOf(status(b));
        ctx.beginPath();
        ctx.moveTo(pw + 1, y);
        ctx.lineTo(pw + 7, y - 4);
        ctx.lineTo(pw + 7, y + 4);
        ctx.closePath();
        ctx.fill();
      }
      pill(ctx, pw + 2, Math.max(9, Math.min(ph - 9, yNow)), disp.toFixed(prec), C.accent, C.ink);

      // 십자선
      const hv = hover.current;
      if (hv && hv.x < pw && hv.y < ph) {
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(Math.round(hv.x) + 0.5, 0);
        ctx.lineTo(Math.round(hv.x) + 0.5, ph);
        ctx.moveTo(0, Math.round(hv.y) + 0.5);
        ctx.lineTo(pw, Math.round(hv.y) + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
        const p = lo + ((ph - hv.y) / ph) * (hi - lo);
        const t = left + (hv.x / pw) * win;
        pill(ctx, pw + 2, hv.y, p.toFixed(prec), C.tag, '#e6edf3');
        pill(ctx, hv.x, ph + AXIS_H / 2, fmtClock(t, true), C.tag, '#e6edf3', 'center');
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={ref}
      className="tick-chart"
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        const r = e.currentTarget.getBoundingClientRect();
        hover.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      }}
      onPointerLeave={() => (hover.current = null)}
    />
  );
}
