import { useEffect, useRef, useState } from 'react';
import { BetPanel, NumField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { cashoutCrash, startCrash } from '../play';
import { CRASH_K, crashMultiplierAt, crashTimeFor } from '../games';
import { game } from '../../engine/store';
import { serverNow } from '../../net/client';
import { useGame } from '../../ui';
import { fmtUsd } from '../../lib/format';
import type { BetRecord } from '../../engine/types';
import { sfx } from '../../fx/sound';

export function CrashGame() {
  const [amount, amountText, setAmount] = useBetAmount('crash');
  const [autoText, setAutoText] = useState(() => localStorage.getItem('muffin-trade:crash:auto') ?? '2.00');
  const active = useGame((g) => g.active.crash);
  const lastBet = useGame((g) => g.bets.find((b) => b.game === 'crash'));
  const [pending, setPending] = useState(false);
  const [view, setView] = useState<{ m: number; phase: 'idle' | 'wait' | 'run' | 'crashed'; cashed?: number; crashAt?: number }>({ m: 1, phase: 'idle' });
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const ended = useRef<BetRecord | null>(null);
  const autoNum = Number(autoText);
  const autoValid = autoText === '' || autoNum >= 1.01;

  const onBet = async (amt: number): Promise<BetRecord | undefined> => {
    localStorage.setItem('muffin-trade:crash:auto', autoText);
    setPending(true);
    ended.current = null;
    const ok = await startCrash({ amount: amt, autoCashout: autoText === '' ? undefined : autoNum });
    setPending(false);
    if (ok === undefined) return undefined;
    // 라운드가 끝날 때까지 대기 (자동 베팅용)
    return new Promise((res) => {
      const t = setInterval(() => {
        if (!game.get().active.crash) {
          clearInterval(t);
          res(game.get().bets.find((b) => b.game === 'crash'));
        }
      }, 100);
    });
  };

  const cashing = useRef(false);
  const cashout = async () => {
    if (cashing.current) return;
    cashing.current = true;
    const r = await cashoutCrash().finally(() => (cashing.current = false));
    if (r) ended.current = r.rec;
  };

  // 애니메이션
  useEffect(() => {
    let raf = 0;
    let lastHum = 0;
    let lastBeat = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const s = game.get();
      const g = s.active.crash;
      // 라운드 일정은 서버 시각 기준
      const now = serverNow();
      let m = 1;
      let phase: 'idle' | 'wait' | 'run' | 'crashed' = 'idle';
      let elapsed = 0;
      let crashAt: number | undefined;
      let cashed: number | undefined;
      if (g) {
        if (now < g.startAt) phase = 'wait';
        else {
          phase = 'run';
          elapsed = now - g.startAt;
          // 폭발 지점은 서버만 안다 → 끝났다는 소식이 올 때까지 계속 오른다
          m = crashMultiplierAt(elapsed);
        }
      } else {
        const b = s.bets.find((x) => x.game === 'crash');
        if (b && now - b.time < 60_000) {
          phase = 'crashed';
          crashAt = b.result;
          cashed = b.payout > 0 ? b.multiplier : undefined;
          m = b.result ?? 1;
          elapsed = crashTimeFor(m);
        }
      }
      setView((v) => (v.m === m && v.phase === phase && v.cashed === cashed ? v : { m, phase, cashed, crashAt }));
      // 오를수록 높아지는 상승음 + 2배부터 빨라지는 심장 박동 + 달아오르는 화면 (내가 탄 판만)
      const t = performance.now();
      const heat = phase === 'run' ? Math.min(1, Math.log10(m) / 1.3) : 0;
      wrap.current?.style.setProperty('--heat', heat.toFixed(3));
      if (phase === 'run' && g) {
        if (t - lastHum > 170) {
          lastHum = t;
          sfx.hum(m);
        }
        const gap = Math.max(380, 1100 - (m - 2) * 120);
        if (m >= 2 && t - lastBeat > gap) {
          lastBeat = t;
          sfx.heart();
        }
      }
      paint(elapsed, phase, g?.autoCashout, cashed);
    };
    const paint = (elapsed: number, phase: string, auto?: number, cashed?: number) => {
      const c = canvas.current;
      const w = wrap.current;
      if (!c || !w) return;
      const dpr = window.devicePixelRatio || 1;
      const W = w.clientWidth;
      const H = w.clientHeight;
      if (c.width !== W * dpr || c.height !== H * dpr) {
        c.width = W * dpr;
        c.height = H * dpr;
      }
      const ctx = c.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const padL = 44;
      const padB = 28;
      const tMax = Math.max(10_000, elapsed * 1.15);
      const mMax = Math.max(2, crashMultiplierAt(tMax) * 1.05);
      const X = (t: number) => padL + (t / tMax) * (W - padL - 12);
      const Y = (m: number) => H - padB - ((m - 1) / (mMax - 1)) * (H - padB - 16);
      // 축 눈금
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.font = '11px Outfit Variable, sans-serif';
      const stepM = mMax <= 3 ? 0.5 : mMax <= 6 ? 1 : mMax <= 20 ? 5 : Math.pow(10, Math.floor(Math.log10(mMax)));
      for (let v = 1; v <= mMax; v += stepM) {
        ctx.beginPath();
        ctx.moveTo(padL, Y(v));
        ctx.lineTo(W, Y(v));
        ctx.stroke();
        ctx.fillText(v.toFixed(v < 10 ? 1 : 0) + '×', 6, Y(v) + 4);
      }
      const stepT = tMax <= 20_000 ? 2000 : tMax <= 60_000 ? 10_000 : 30_000;
      for (let t = 0; t <= tMax; t += stepT) ctx.fillText(Math.round(t / 1000) + 's', X(t) - 6, H - 8);
      if (auto && phase !== 'crashed') {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(240,180,106,.6)';
        ctx.beginPath();
        ctx.moveTo(padL, Y(auto));
        ctx.lineTo(W, Y(auto));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (phase === 'run' || phase === 'crashed') {
        const crashed = phase === 'crashed';
        const col = crashed ? (cashed ? '#2fd27a' : '#ff5c6c') : '#a6e43c';
        ctx.beginPath();
        ctx.moveTo(X(0), Y(1));
        const n = 80;
        for (let i = 1; i <= n; i++) {
          const t = (elapsed * i) / n;
          ctx.lineTo(X(t), Y(Math.exp(CRASH_K * t)));
        }
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, col + '55');
        grad.addColorStop(1, col + '00');
        ctx.lineTo(X(elapsed), Y(1));
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(X(0), Y(1));
        for (let i = 1; i <= n; i++) {
          const t = (elapsed * i) / n;
          ctx.lineTo(X(t), Y(Math.exp(CRASH_K * t)));
        }
        ctx.strokeStyle = col;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(X(elapsed), Y(Math.exp(CRASH_K * elapsed)), 7, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const running = view.phase === 'run';
  const action = active ? (
    <button className="btn-bet" disabled={!running || view.m < 1.01} onClick={cashout}>
      {view.phase === 'wait' ? '시작 중…' : `캐시아웃 ${fmtUsd(active.amount * view.m)}`}
    </button>
  ) : undefined;

  return (
    <GameLayout
      game="crash"
      panel={
        <BetPanel
          game="crash"
          amount={amount}
          amountText={amountText}
          setAmount={setAmount}
          onBet={onBet}
          busy={pending}
          locked={!!active}
          action={action}
          bar={action}
          disabledReason={autoValid ? undefined : '자동 캐시아웃 확인'}
          autoGap={900}
        >
          <NumField label="자동 캐시아웃" hint="비우면 수동" value={autoText} onChange={setAutoText} disabled={!!active} suffix="×" />
        </BetPanel>
      }
      stage={
        <div className="stage crash-stage">
          <RecentStrip game="crash" limit={10} />
          <div className="crash-canvas" ref={wrap}>
            <canvas ref={canvas} />
            <div className={'crash-center ' + view.phase + (view.cashed ? ' cashed' : '')}>
              {view.phase === 'wait' ? (
                <span className="crash-wait">곧 시작해요</span>
              ) : (
                <>
                  <b>{view.m.toFixed(2)}×</b>
                  {view.phase === 'crashed' && <span>{view.cashed ? `${view.cashed.toFixed(2)}× 캐시아웃` : '폭발!'}</span>}
                  {view.phase === 'idle' && <span className="muted">베팅하면 라운드가 시작돼요</span>}
                </>
              )}
            </div>
          </div>
          {lastBet && view.phase === 'crashed' && (
            <div className="stage-note muted">
              지난 라운드 {lastBet.payout > 0 ? `+${fmtUsd(lastBet.payout)} USDT` : `-${fmtUsd(lastBet.amount)} USDT`}
            </div>
          )}
        </div>
      }
      info={
        <p className="muted">
          배당이 1.00×부터 올라가다 무작위 지점에서 폭발해요. 폭발 전에 캐시아웃하면 그 배당을 받아요. 자동 캐시아웃은 창을 닫아도 시간 기준으로 정산돼요. P(폭발 ≥ x) = 0.99 ÷ x.
        </p>
      }
    />
  );
}
