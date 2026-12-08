import { useEffect, useRef, useState } from 'react';
import { BetPanel, ProfitField, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { cashoutFlip, pickFlip, startFlip } from '../play';
import { FLIP_MAX, flipMultiplier } from '../games';
import { hold } from '../reveal';
import { game } from '../../engine/store';
import { useGame } from '../../ui';
import { I, MuffinShape } from '../../components/Icons';
import { fmtUsd } from '../../lib/format';
import { sfx } from '../../fx/sound';

const SPIN = 650;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SIDE = ['앞면', '뒷면'];
const TARGETS = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: `${i + 1}연속 (${flipMultiplier(i + 1).toFixed(2)}×)` }));

interface View {
  coins: number[];
  picks: number[];
}
interface Ended {
  payout: number;
  mult: number;
}

export function FlipGame() {
  const [amount, amountText, setAmount] = useBetAmount('flip');
  const active = useGame((g) => g.active.flip);
  // 애니메이션 동안에는 엔진 상태보다 한 박자 늦게 보여줌
  const [view, setView] = useState<View | null>(null);
  const [face, setFace] = useState(0);
  const [spinKey, setSpinKey] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [pending, setPending] = useState(false);
  const [autoSide, setAutoSide] = useState<number>(() => Number(localStorage.getItem('muffin-trade:flip:side')) || 0);
  const [target, setTarget] = useState(() => Number(localStorage.getItem('muffin-trade:flip:t')) || 3);
  const alive = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  // 새로고침 뒤 진행 중 게임 복원
  useEffect(() => {
    if (active && !view && !spinning) setView({ coins: active.coins.slice(0, active.picks.length), picks: active.picks });
  }, [active, view, spinning]);

  const start = async (amt: number) => {
    setEnded(null);
    setPending(true);
    const g = await startFlip(amt);
    setPending(false);
    if (g) setView({ coins: [], picks: [] });
    return !!g;
  };

  const pick = async (side: number) => {
    const g = game.get().active.flip;
    if (!g || spinning || busy.current) return;
    busy.current = true;
    const r = await pickFlip(side).finally(() => (busy.current = false));
    if (!r) return;
    const release = hold(r.rec?.payout ?? 0, undefined, r.rec);
    setSpinning(true);
    setFace(r.coin);
    setSpinKey((k) => k + 1);
    await sleep(SPIN);
    if (r.correct && !r.rec) sfx.step(game.get().active.flip?.picks.length ?? 1);
    release();
    if (!alive.current) return r;
    setSpinning(false);
    setView((v) => ({ coins: [...(v?.coins ?? []), r.coin], picks: [...(v?.picks ?? []), side] }));
    if (r.rec) setEnded({ payout: r.rec.payout, mult: r.rec.multiplier });
    return r;
  };

  const cashout = async () => {
    if (busy.current || spinning) return;
    busy.current = true;
    const r = await cashoutFlip().finally(() => (busy.current = false));
    if (r) setEnded({ payout: r.rec.payout, mult: r.rec.multiplier });
    return r?.rec;
  };

  const onAutoBet = async (amt: number) => {
    localStorage.setItem('muffin-trade:flip:side', String(autoSide));
    localStorage.setItem('muffin-trade:flip:t', String(target));
    if (!(await start(amt))) return undefined;
    for (let i = 0; i < target; i++) {
      await sleep(120);
      const r = await pick(autoSide === 2 ? (Math.random() < 0.5 ? 0 : 1) : autoSide);
      if (!r) return undefined;
      if (r.rec) return r.rec;
    }
    return cashout();
  };

  const wins = view ? view.picks.filter((p, i) => p === view.coins[i]).length : 0;
  const streak = active ? active.picks.length : 0;
  const shownStreak = active && !spinning ? streak : wins;
  const curMult = flipMultiplier(shownStreak);
  const nextMult = flipMultiplier(shownStreak + 1);
  const canCash = !!active && streak > 0 && !spinning;

  const action = active ? (
    <>
      <ProfitField amount={active.amount} multiplier={curMult} />
      <div className="flip-picks">
        <button className="btn-ghost tall" disabled={spinning} onClick={() => pick(0)}>
          <Coin side={0} small /> 앞면
        </button>
        <button className="btn-ghost tall" disabled={spinning} onClick={() => pick(1)}>
          <Coin side={1} small /> 뒷면
        </button>
      </div>
      <button className="btn-ghost" disabled={spinning} onClick={() => pick(Math.random() < 0.5 ? 0 : 1)}>
        <I.Shuffle size={16} /> 랜덤
      </button>
      <button className="btn-bet" disabled={!canCash} onClick={cashout}>
        {canCash ? `캐시아웃 ${fmtUsd(active.amount * curMult)}` : '앞면 또는 뒷면을 고르세요'}
      </button>
    </>
  ) : (
    <button className="btn-bet" disabled={pending} onClick={() => start(amount)}>
      베팅
    </button>
  );

  const bar = active ? (
    <div className="mb-stack">
      <div className="flip-picks">
        <button className="btn-ghost tall" disabled={spinning} onClick={() => pick(0)}>
          <Coin side={0} small /> 앞면
        </button>
        <button className="btn-ghost tall" disabled={spinning} onClick={() => pick(1)}>
          <Coin side={1} small /> 뒷면
        </button>
      </div>
      <button className="btn-bet" disabled={!canCash} onClick={cashout}>
        {canCash ? `캐시아웃 ${fmtUsd(active.amount * curMult)}` : '골라 주세요'}
        <small>
          {curMult.toFixed(2)}× · 다음 {nextMult.toFixed(2)}×
        </small>
      </button>
    </div>
  ) : undefined;

  const ladder = Array.from({ length: FLIP_MAX }, (_, i) => i + 1);

  return (
    <GameLayout
      game="flip"
      panel={
        <BetPanel game="flip" amount={amount} amountText={amountText} setAmount={setAmount} locked={!!active} action={action} bar={bar} onBet={onAutoBet} autoGap={500}>
          {!active && (
            <>
              <div className="field">
                <span className="field-label">자동 베팅 선택</span>
                <div className="mini-seg full">
                  {['앞면', '뒷면', '랜덤'].map((l, i) => (
                    <button key={l} className={autoSide === i ? 'on' : ''} onClick={() => setAutoSide(i)}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <SelectField label="자동 베팅 목표" value={target} options={TARGETS} onChange={setTarget} />
            </>
          )}
        </BetPanel>
      }
      stage={
        <div className="stage flip-stage">
          <RecentStrip game="flip" />
          <div className="flip-ladder">
            {ladder.map((n) => (
              <span key={n} className={'fl-step' + (n <= shownStreak ? ' done' : '') + (n === shownStreak + 1 && active ? ' next' : '')}>
                {flipMultiplier(n) >= 1000 ? Math.floor(flipMultiplier(n)).toLocaleString() : flipMultiplier(n).toFixed(2)}×
              </span>
            ))}
          </div>
          <div className="flip-coin-area">
            <div key={spinKey} className={'flip-coin' + (spinKey ? ' spin' : '') + ' face-' + face}>
              <div className="fc-face fc-front">
                <Coin side={0} />
              </div>
              <div className="fc-face fc-back">
                <Coin side={1} />
              </div>
            </div>
            <div className="flip-shadow" />
          </div>
          <div className="flip-history">
            {(view?.coins ?? []).map((c, i) => (
              <span key={i} className={'fh ' + (view!.picks[i] === c ? 'ok' : 'bad')} title={`${SIDE[view!.picks[i]]} 선택 → ${SIDE[c]}`}>
                <Coin side={c} small />
              </span>
            ))}
            {!view?.coins.length && <span className="muted small">{active ? '앞면 또는 뒷면을 고르세요' : '베팅하면 동전을 던질 수 있어요'}</span>}
          </div>
          {ended && (
            <div className={'result-pop ' + (ended.payout > 0 ? 'win' : 'lose')} onClick={() => setEnded(null)}>
              <b>{ended.payout > 0 ? ended.mult.toFixed(2) + '×' : '아쉬워요'}</b>
              <span>{ended.payout > 0 ? '+' + fmtUsd(ended.payout) + ' USDT' : `${wins}연속에서 멈췄어요`}</span>
            </div>
          )}
        </div>
      }
      info={<p className="muted">동전 결과는 베팅할 때 시드로 미리 정해져요. 맞힐 때마다 배당이 두 배가 되고(0.99 × 2ⁿ), 최대 {FLIP_MAX}연속까지. 한 번이라도 맞힌 뒤에는 언제든 캐시아웃할 수 있어요.</p>}
    />
  );
}

export function Coin({ side, small }: { side: number; small?: boolean }) {
  const s = small ? 18 : 132;
  return side === 0 ? (
    <svg width={s} height={s} viewBox="-50 -50 100 100" className="coin-svg">
      <circle r="49" fill="#b8790d" />
      <circle r="45" fill="#ffd257" />
      <circle r="36" fill="none" stroke="#e7a92a" strokeWidth="3" />
      <g transform="scale(2.2) translate(-16 -18.5)">
        <MuffinShape fill="#9a5b0d" />
      </g>
    </svg>
  ) : (
    <svg width={s} height={s} viewBox="-50 -50 100 100" className="coin-svg">
      <circle r="49" fill="#3e4f8f" />
      <circle r="45" fill="#9db4ff" />
      <circle r="36" fill="none" stroke="#7690e6" strokeWidth="3" />
      <path d="M-15-15 15 15M15-15-15 15" stroke="#2a3678" strokeWidth="9" strokeLinecap="round" />
    </svg>
  );
}
