import { useEffect, useRef, useState } from 'react';
import { BetPanel, NumField, ProfitField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playLimbo } from '../play';
import { hold } from '../reveal';
import { LIMBO_MAX } from '../games';
import { sfx } from '../../fx/sound';

const ANIM = 350;

export function LimboGame() {
  const [amount, amountText, setAmount] = useBetAmount('limbo');
  const [targetText, setTargetText] = useState(() => localStorage.getItem('muffin-trade:limbo:t') || '2.00');
  const [shown, setShown] = useState(1);
  const [res, setRes] = useState<{ v: number; win: boolean } | null>(null);
  const raf = useRef(0);
  const gen = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const target = Number(targetText);
  const valid = target >= 1.01 && target <= LIMBO_MAX;
  const chance = valid ? 99 / target : 0;

  const onBet = async (amt: number) => {
    localStorage.setItem('muffin-trade:limbo:t', targetText);
    const r = await playLimbo({ amount: amt, target });
    if (!r) return undefined;
    const release = hold(r.rec.payout, undefined, r.rec);
    const my = ++gen.current;
    cancelAnimationFrame(raf.current);
    setRes(null);
    await new Promise<void>((done) => {
      const t0 = performance.now();
      let ticks = 0;
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / ANIM);
        const e = 1 - (1 - k) ** 3;
        const v = Math.exp(Math.log(r.result) * e);
        setShown(v);
        // 배수가 오르는 동안 점점 높아지는 틱
        const n = Math.floor(Math.log2(v) * 3);
        if (n > ticks) {
          ticks = n;
          sfx.tick(Math.min(24, n));
        }
        if (my !== gen.current) return done();
        if (k < 1) raf.current = requestAnimationFrame(step);
        else done();
      };
      raf.current = requestAnimationFrame(step);
    });
    release();
    if (my !== gen.current) return r.rec; // 새 베팅이 시작되면 이전 결과 표시는 건너뜀
    setShown(r.result);
    setRes({ v: r.result, win: r.win });
    return r.rec;
  };

  return (
    <GameLayout
      game="limbo"
      panel={
        <BetPanel game="limbo" amount={amount} amountText={amountText} setAmount={setAmount} onBet={onBet} disabledReason={valid ? undefined : '목표 배당 확인'} autoGap={250}>
          <ProfitField amount={amount} multiplier={valid ? target : 0} />
        </BetPanel>
      }
      stage={
        <div className="stage limbo-stage">
          <RecentStrip game="limbo" />
          <div className={'limbo-num ' + (res ? (res.win ? 'win' : 'lose') : '')}>{shown.toFixed(2)}×</div>
          <div className="stage-fields two">
            <NumField label="목표 배당" value={targetText} onChange={setTargetText} suffix="×" />
            <NumField label="승리 확률" value={valid ? chance.toFixed(6).replace(/0+$/, '').replace(/\.$/, '') : '--'} suffix="%" />
          </div>
        </div>
      }
      info={<p className="muted">결과 배당이 목표 이상이면 목표 배당만큼 받아요. 승리 확률 = 99 ÷ 목표 배당 (%).</p>}
    />
  );
}
