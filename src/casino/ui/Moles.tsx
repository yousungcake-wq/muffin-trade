import { useEffect, useRef, useState } from 'react';
import { BetPanel, ProfitField, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playMoles } from '../play';
import { MOLES_HOLES, molesMultiplier } from '../games';
import { hold } from '../reveal';
import { I } from '../../components/Icons';
import { fmtUsd } from '../../lib/format';

const POP = 55; // 두더지 하나씩 올라오는 간격(ms)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MOLE_OPTS = Array.from({ length: MOLES_HOLES - 1 }, (_, i) => ({ value: i + 1, label: `${i + 1}마리` }));

interface Res {
  layout: number[];
  picks: number[];
  win: boolean;
  payout: number;
  mult: number;
}

export function MolesGame() {
  const [amount, amountText, setAmount] = useBetAmount('moles');
  const [moles, setMolesRaw] = useState(() => Number(localStorage.getItem('muffin-trade:moles:n')) || 3);
  const [picks, setPicks] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('muffin-trade:moles:p') || '[]');
    } catch {
      return [];
    }
  });
  const [up, setUp] = useState<number[]>([]);
  const [res, setRes] = useState<Res | null>(null);
  const [whack, setWhack] = useState(0);
  const gen = useRef(0);
  useEffect(() => localStorage.setItem('muffin-trade:moles:p', JSON.stringify(picks)), [picks]);

  const setMoles = (n: number) => {
    setMolesRaw(n);
    localStorage.setItem('muffin-trade:moles:n', String(n));
    setPicks((p) => p.slice(0, n));
  };
  const clearRound = () => {
    gen.current++;
    setRes(null);
    setUp([]);
  };
  const toggle = (i: number) => {
    clearRound();
    setPicks((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length < moles ? [...p, i] : [...p.slice(1), i]));
  };
  const random = () => {
    clearRound();
    const n = Math.max(1, Math.min(moles, picks.length || 1));
    const pool = Array.from({ length: MOLES_HOLES }, (_, i) => i);
    const out: number[] = [];
    for (let i = 0; i < n; i++) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    setPicks(out);
  };

  const mult = molesMultiplier(moles, picks.length);

  const onBet = async (amt: number) => {
    const r = await playMoles({ amount: amt, moles, picks });
    if (!r) return undefined;
    const release = hold(r.rec.payout, undefined, r.rec);
    const my = ++gen.current;
    setRes(null);
    setUp([]);
    setWhack((w) => w + 1);
    for (const h of r.layout) {
      await sleep(POP);
      if (my !== gen.current) break;
      setUp((u) => [...u, h]);
    }
    await sleep(260);
    release();
    if (my === gen.current) setRes({ layout: r.layout, picks: [...picks], win: r.win, payout: r.rec.payout, mult: r.rec.multiplier });
    return r.rec;
  };

  const holeState = (i: number) => {
    const picked = picks.includes(i);
    const mole = up.includes(i);
    let c = 'hole';
    if (picked) c += ' picked';
    if (mole) c += ' up';
    if (res) c += picked ? (mole ? ' hit' : ' miss') : '';
    return c;
  };

  return (
    <GameLayout
      game="moles"
      panel={
        <BetPanel
          game="moles"
          amount={amount}
          amountText={amountText}
          setAmount={setAmount}
          onBet={onBet}
          autoGap={400}
          disabledReason={picks.length ? undefined : '구멍을 고르세요'}
          betLabel="내리치기"
        >
          <SelectField label="두더지 수" value={moles} options={MOLE_OPTS} onChange={setMoles} />
          <ProfitField amount={amount} multiplier={mult} />
          <div className="field-pair">
            <button className="btn-ghost" onClick={random}>
              <I.Shuffle size={16} /> 랜덤
            </button>
            <button className="btn-ghost" disabled={!picks.length} onClick={() => (clearRound(), setPicks([]))}>
              <I.Trash size={16} /> 지우기
            </button>
          </div>
        </BetPanel>
      }
      stage={
        <div className="stage moles-stage">
          <RecentStrip game="moles" />
          <div className="moles-grid" key={whack}>
            {Array.from({ length: MOLES_HOLES }, (_, i) => (
              <button key={i} className={holeState(i)} onClick={() => toggle(i)} aria-label={`${i + 1}번 구멍`} aria-pressed={picks.includes(i)}>
                <MoleHole />
              </button>
            ))}
          </div>
          {res && (
            <div className={'result-pop ' + (res.win ? 'win' : 'lose')} onClick={clearRound}>
              <b>{res.win ? res.mult.toFixed(2) + '×' : '헛방!'}</b>
              <span>{res.win ? '+' + fmtUsd(res.payout) + ' USDT' : `${res.picks.filter((p) => res.layout.includes(p)).length}/${res.picks.length} 명중`}</span>
            </div>
          )}
          <div className="stage-note muted">
            {picks.length ? `${picks.length}곳 선택 · 모두 명중하면 ${mult.toFixed(2)}×` : `두더지 ${moles}마리가 숨어 있어요. 구멍을 최대 ${moles}곳 고르세요`}
          </div>
        </div>
      }
      info={<p className="muted">9개 구멍 중 두더지가 나올 곳을 고르고 내리쳐요. 고른 구멍에 전부 두더지가 있어야 이겨요. 배당 = 0.99 ÷ (고른 곳이 모두 두더지일 확률).</p>}
    />
  );
}

function MoleHole() {
  return (
    <svg viewBox="-50 -60 100 100" className="mole-svg">
      <ellipse cx="0" cy="20" rx="40" ry="14" fill="#2a1a10" />
      <g className="mole-body">
        <path d="M-24 22v-34a24 24 0 0 1 48 0v34z" fill="#8a5a3c" />
        <ellipse cx="0" cy="-2" rx="14" ry="11" fill="#c99a76" />
        <circle cx="-8" cy="-16" r="3.2" fill="#1b2a3a" className="mole-eye" />
        <circle cx="8" cy="-16" r="3.2" fill="#1b2a3a" className="mole-eye" />
        <ellipse cx="0" cy="-7" rx="5.5" ry="4" fill="#ff8fa0" />
        <path d="M-4 3h8" stroke="#6d4329" strokeWidth="2" strokeLinecap="round" />
        <g className="mole-daze">
          <path d="M-12-20l8 8M-4-20l-8 8M4-20l8 8M12-20l-8 8" stroke="#1b2a3a" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      </g>
      <path d="M-40 20a40 14 0 0 0 80 0v20h-80z" fill="var(--mole-ground, #1e2d3a)" />
      <path d="M-40 20a40 14 0 0 0 80 0" stroke="#4a2f1f" strokeWidth="4" fill="none" />
      <g className="mole-hammer">
        <g transform="translate(16 -26) rotate(38)">
          <rect x="-3.5" y="-4" width="7" height="34" rx="3" fill="#ffd9a8" />
          <rect x="-17" y="-20" width="34" height="17" rx="6" fill="#c3f27a" />
          <rect x="-17" y="-20" width="34" height="5" rx="2.5" fill="#e4ffb8" />
        </g>
      </g>
      <g className="mole-stars">
        <path d="M-30-30l3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6-4.5-4 6-1z" fill="#ffd257" />
        <path d="M32-26l2.4 4.8 4.8.8-3.6 3.2.8 4.8-4.4-2.4-4.4 2.4.8-4.8-3.6-3.2 4.8-.8z" fill="#ffd257" />
      </g>
    </svg>
  );
}
