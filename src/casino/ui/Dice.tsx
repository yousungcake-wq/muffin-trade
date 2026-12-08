import { useRef, useState } from 'react';
import { BetPanel, NumField, ProfitField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playDice } from '../play';
import { hold } from '../reveal';
import * as R from '../games';
import { I } from '../../components/Icons';
import { sfx } from '../../fx/sound';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const r2 = (v: number) => Math.round(v * 100) / 100;

export function DiceGame() {
  const [amount, amountText, setAmount] = useBetAmount('dice');
  const [target, setTarget] = useState(() => Number(localStorage.getItem('muffin-trade:dice:t')) || 50.5);
  const [over, setOver] = useState(() => localStorage.getItem('muffin-trade:dice:o') !== '0');
  const [last, setLast] = useState<{ roll: number; win: boolean; n: number } | null>(null);
  const [multText, setMultText] = useState<string | null>(null);
  const [chanceText, setChanceText] = useState<string | null>(null);
  const n = useRef(0);

  const chance = R.diceChance(target, over);
  const mult = R.diceMultiplier(chance);
  const setT = (t: number) => {
    const lo = over ? 100 - R.DICE_MAX_CHANCE : R.DICE_MIN_CHANCE;
    const hi = over ? 100 - R.DICE_MIN_CHANCE : R.DICE_MAX_CHANCE;
    const v = r2(clamp(t, lo, hi));
    setTarget(v);
    localStorage.setItem('muffin-trade:dice:t', String(v));
  };
  const setChance = (c: number) => setT(over ? 100 - c : c);
  const flip = () => {
    setOver(!over);
    localStorage.setItem('muffin-trade:dice:o', over ? '0' : '1');
    setTarget(r2(100 - target));
  };

  const onBet = async (amt: number) => {
    const r = await playDice({ amount: amt, target, over });
    if (!r) return undefined;
    const release = hold(r.rec.payout, undefined, r.rec);
    setLast({ roll: r.roll, win: r.win, n: ++n.current });
    sfx.tap();
    await new Promise((res) => setTimeout(res, 200));
    release();
    return r.rec;
  };

  const pct = (v: number) => v + '%';
  return (
    <GameLayout
      game="dice"
      panel={
        <BetPanel game="dice" amount={amount} amountText={amountText} setAmount={setAmount} onBet={onBet} autoGap={200}>
          <ProfitField amount={amount} multiplier={mult} />
        </BetPanel>
      }
      stage={
        <div className="stage dice-stage">
          <RecentStrip game="dice" />
          <div className="dice-area">
            <div className="dice-scale">
              {[0, 25, 50, 75, 100].map((v) => (
                <span key={v} style={{ left: pct(v) }}>
                  {v}
                </span>
              ))}
            </div>
            <div className="dice-track">
              <div className="dice-bar">
                <div className={over ? 'lose' : 'win'} style={{ width: pct(target) }} />
                <div className={over ? 'win' : 'lose'} style={{ width: pct(100 - target) }} />
              </div>
              <input
                type="range"
                className="dice-range"
                min={0}
                max={100}
                step={0.01}
                value={target}
                onChange={(e) => setT(Number(e.target.value))}
                aria-label="목표 숫자"
              />
              <div className="dice-rail">
                {last && (
                  <div className={'dice-marker ' + (last.win ? 'win' : 'lose')} style={{ left: pct(last.roll) }}>
                    <span key={last.n}>{last.roll.toFixed(2)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="stage-fields three">
            <NumField
              label="배당"
              value={multText ?? mult.toFixed(4)}
              onChange={(v) => {
                setMultText(v);
                const m = Number(v);
                if (m >= 1.0102) setChance(99 / m);
              }}
              suffix="×"
              onBlur={() => setMultText(null)}
            />
            <NumField
              label={over ? '이상 (Roll Over)' : '미만 (Roll Under)'}
              value={target.toFixed(2)}
              right={
                <button className="field-btn" onClick={flip} aria-label="방향 바꾸기">
                  <I.Refresh size={14} />
                </button>
              }
            />
            <NumField
              label="승리 확률"
              value={chanceText ?? chance.toFixed(2)}
              onChange={(v) => {
                setChanceText(v);
                const c = Number(v);
                if (c >= 0.01 && c <= 98) setChance(c);
              }}
              suffix="%"
              onBlur={() => setChanceText(null)}
            />
          </div>
        </div>
      }
      info={<p className="muted">0.00 ~ 100.00 사이 숫자가 나와요. 목표보다 높게(또는 낮게) 나오면 승리. 배당 = 99 ÷ 승리 확률.</p>}
    />
  );
}
