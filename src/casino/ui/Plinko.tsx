import { useEffect, useRef, useState } from 'react';
import { BetPanel, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playPlinko } from '../play';
import { hold } from '../reveal';
import { sfx } from '../../fx/sound';
import { PLINKO_ROWS, plinkoTable, type PlinkoRisk } from '../games';

interface Ball {
  path: number[];
  t0: number;
  bucket: number;
  done: () => void;
  landed?: boolean;
  seg?: number;
}

const ROW_MS = 115;
const RISKS: { value: PlinkoRisk; label: string }[] = [
  { value: 'low', label: '낮음' },
  { value: 'medium', label: '보통' },
  { value: 'high', label: '높음' },
];

export function bucketColor(k: number, rows: number) {
  const d = Math.abs(k - rows / 2) / (rows / 2); // 0 중앙 → 1 끝
  const hue = 48 - d * 48; // 노랑 → 빨강
  return `hsl(${hue} 95% ${58 - d * 4}%)`;
}

const fmtMult = (m: number) => (m >= 100 ? String(Math.round(m)) : m >= 10 ? m.toFixed(1).replace(/\.0$/, '') : String(m));

export function PlinkoGame() {
  const [amount, amountText, setAmount] = useBetAmount('plinko');
  const [rows, setRows] = useState(() => Number(localStorage.getItem('muffin-trade:plinko:rows')) || 16);
  const [risk, setRisk] = useState<PlinkoRisk>(() => (localStorage.getItem('muffin-trade:plinko:risk') as PlinkoRisk) || 'medium');
  const [inFlight, setInFlight] = useState(0);
  const [hits, setHits] = useState<{ k: number; n: number }[]>([]);
  const balls = useRef<Ball[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const table = plinkoTable(rows, risk);
  const cfg = useRef({ rows, table });
  cfg.current = { rows, table };

  useEffect(() => {
    localStorage.setItem('muffin-trade:plinko:rows', String(rows));
    localStorage.setItem('muffin-trade:plinko:risk', risk);
  }, [rows, risk]);

  // 그리기 루프
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      const w = wrap.current;
      if (!c || !w) return;
      const dpr = window.devicePixelRatio || 1;
      const W = w.clientWidth;
      const H = Math.round(W * 0.78);
      if (c.width !== W * dpr || c.height !== H * dpr) {
        c.width = W * dpr;
        c.height = H * dpr;
        c.style.height = H + 'px';
      }
      const ctx = c.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const R = cfg.current.rows;
      const dx = W / (R + 2.2);
      const top = dx * 0.9;
      const dy = (H - top - dx * 0.4) / R;
      const cx = W / 2;
      const pegR = Math.max(2, dx * 0.1);
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (let r = 0; r < R; r++) {
        for (let j = 0; j < r + 3; j++) {
          ctx.beginPath();
          ctx.arc(cx + (j - (r + 2) / 2) * dx, top + r * dy, pegR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const now = performance.now();
      const ballR = Math.max(4, dx * 0.24);
      ctx.fillStyle = '#a6e43c';
      for (const b of balls.current) {
        const t = (now - b.t0) / ROW_MS;
        const seg = Math.min(R, Math.floor(t));
        const f = Math.min(1, t - seg);
        const xAt = (r: number) => cx + b.path.slice(0, r).reduce((a, d) => a + (d ? 0.5 : -0.5), 0) * dx;
        let x: number, y: number;
        if (t < 0) {
          x = cx;
          y = top - dy;
        } else if (seg >= R) {
          // 마지막 핀에서 바닥 칸까지 곧장 떨어지고, 칸에 닿는 순간 사라진다
          const f2 = (t - R) / 0.5;
          const yLast = top + (R - 1) * dy;
          if (f2 >= 1) {
            if (!b.landed) {
              b.landed = true;
              // 바닥 칸에 '쿵' — 가장자리(높은 배수) 칸일수록 밝게
              sfx.land(Math.abs(b.bucket - R / 2) / (R / 2));
              b.done();
            }
            continue;
          }
          x = xAt(R);
          // 그릴 때 위로 (pegR + ballR*0.6) 만큼 올려 그리므로 그만큼 더해, 공 아래쪽이 캔버스 바닥(=칸 윗면)에 닿게
          y = yLast + (H + pegR + ballR * 0.6 - ballR * 0.8 - yLast) * f2 * f2;
        } else {
          // 핀에 닿을 때마다 가볍게 '톡'
          if (seg > 0 && b.seg !== seg) {
            b.seg = seg;
            sfx.bounce(seg / R);
          }
          const x0 = xAt(seg);
          const x1 = xAt(seg + 1);
          const y0 = top + (seg - 1) * dy;
          const y1 = top + seg * dy;
          x = x0 + (x1 - x0) * f;
          y = y0 + (y1 - y0) * f * f - Math.sin(Math.PI * f) * dy * 0.35 * (seg ? 1 : 0);
        }
        ctx.beginPath();
        ctx.arc(x, y - pegR - ballR * 0.6, ballR, 0, Math.PI * 2);
        ctx.fill();
      }
      balls.current = balls.current.filter((b) => !b.landed);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const onBet = async (amt: number) => {
    const r = await playPlinko({ amount: amt, rows, risk });
    if (!r) return undefined;
    const release = hold(r.rec.payout, (rows + 4) * ROW_MS + 2000, r.rec);
    sfx.drop();
    setInFlight((n) => n + 1);
    balls.current.push({
      path: r.path,
      bucket: r.bucket,
      t0: performance.now(),
      done: () => {
        release();
        setInFlight((n) => n - 1);
        setHits((h) => [...h.slice(-6), { k: r.bucket, n: Math.random() }]);
      },
    });
    return r.rec;
  };

  return (
    <GameLayout
      game="plinko"
      panel={
        <BetPanel game="plinko" amount={amount} amountText={amountText} setAmount={setAmount} onBet={onBet} onPress={sfx.drop} autoGap={280} concurrent>
          <SelectField label="위험도" value={risk} options={RISKS} onChange={setRisk} disabled={inFlight > 0} />
          <SelectField label="줄 수" value={rows} options={PLINKO_ROWS.map((r) => ({ value: r, label: String(r) }))} onChange={setRows} disabled={inFlight > 0} />
        </BetPanel>
      }
      stage={
        <div className="stage plinko-stage">
          <RecentStrip game="plinko" />
          <div className="plinko-board" ref={wrap}>
            <canvas ref={canvas} />
            <div className="plinko-buckets" style={{ padding: `0 ${100 / (rows + 2.2) * 0.6}%` }}>
              {table.map((m, k) => {
                const hit = hits.filter((h) => h.k === k).slice(-1)[0];
                return (
                  <div key={k + '-' + (hit?.n ?? 0)} className={'pb' + (hit ? ' hit' : '')} style={{ background: bucketColor(k, rows) }}>
                    {fmtMult(m)}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      }
      info={<p className="muted">공은 각 줄에서 왼쪽·오른쪽으로 반반 확률로 튀어요. 가장자리일수록 드물고 배당이 커요. 배당표는 RTP 98–99%가 되도록 계산됩니다.</p>}
    />
  );
}
