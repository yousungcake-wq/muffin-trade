import { useState } from 'react';
import { BetPanel, ProfitField, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { startMines } from '../play';
import { cashoutMines, revealMine } from '../engine';
import { MINES_TILES, minesMultiplier } from '../games';
import { act, game } from '../../engine/store';
import { useGame } from '../../ui';
import { I } from '../../components/Icons';
import { fmtUsd } from '../../lib/format';
import { sfx } from '../../fx/sound';
import { popText, sparks, vibrate } from '../../fx/fx';

interface Ended {
  layout: number[];
  revealed: number[];
  hit: number | null;
  payout: number;
  mult: number;
}

const MINE_OPTS = Array.from({ length: 24 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function MinesGame() {
  const [amount, amountText, setAmount] = useBetAmount('mines');
  const [mines, setMines] = useState(() => Number(localStorage.getItem('muffin-trade:mines:n')) || 3);
  const active = useGame((g) => g.active.mines);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [tab, setTab] = useState<'manual' | 'auto'>('manual');
  const [picks, setPicks] = useState<number[]>([]);
  const [autoReveal, setAutoReveal] = useState<number[]>([]);
  const [pending, setPending] = useState(false);

  const setM = (n: number) => {
    setMines(n);
    localStorage.setItem('muffin-trade:mines:n', String(n));
  };

  const finish = (layout: number[], revealed: number[], hit: number | null, payout: number, mult: number) => setEnded({ layout, revealed, hit, payout, mult });

  const start = async (amt: number) => {
    setEnded(null);
    setPending(true);
    const ok = await startMines({ amount: amt, mines });
    setPending(false);
    return ok !== undefined;
  };

  const reveal = (tile: number) => {
    const g = game.get().active.mines;
    if (!g || pending) return;
    const r = act((s, now) => revealMine(s, tile, now));
    if (r && !r.hit) {
      // 보석: 열수록 음이 오르고, 많이 열면 심장 박동
      const n = g.revealed.length + 1;
      const el = document.querySelectorAll('.mines-grid .tile')[tile];
      sfx.step(n);
      sparks(el, 6 + Math.min(n, 10), ['#7fd3ff', '#a6e43c', '#fff'], 40 + n * 3);
      popText(el, minesMultiplier(g.mines, n).toFixed(2) + '×');
      vibrate(12);
      if (n >= 3 && !r.rec) setTimeout(() => sfx.heart(), 220);
    }
    if (r?.rec) finish(g.layout, [...g.revealed, tile], r.hit ? tile : null, r.rec.payout, r.rec.multiplier);
    return r;
  };

  const cashout = () => {
    const g = game.get().active.mines;
    if (!g) return;
    const rec = act((s, now) => cashoutMines(s, now));
    if (rec) finish(g.layout, g.revealed, null, rec.payout, rec.multiplier);
  };

  const randomTile = () => {
    const g = game.get().active.mines;
    if (!g) return;
    const free = Array.from({ length: MINES_TILES }, (_, i) => i).filter((i) => !g.revealed.includes(i));
    reveal(free[Math.floor(Math.random() * free.length)]);
  };

  /** 자동: 미리 고른 칸을 차례로 열고 모두 안전하면 캐시아웃 */
  const onAutoBet = async (amt: number) => {
    if (!picks.length) return undefined;
    if (!(await start(amt))) return undefined;
    setAutoReveal([]);
    for (const t of picks) {
      await sleep(90);
      const r = reveal(t);
      if (!r) return undefined;
      setAutoReveal((x) => [...x, t]);
      if (r.rec) return r.rec;
    }
    const g = game.get().active.mines!;
    const rec = act((s, now) => cashoutMines(s, now));
    if (rec) finish(g.layout, g.revealed, null, rec.payout, rec.multiplier);
    return rec;
  };

  const revealed = active?.revealed ?? [];
  const curMult = active ? minesMultiplier(active.mines, revealed.length) : 0;
  const nextMult = active ? minesMultiplier(active.mines, revealed.length + 1) : minesMultiplier(mines, 1);
  const gems = MINES_TILES - (active?.mines ?? mines);

  const action = active ? (
    <>
      <div className="field-pair">
        <div className="stat-box">
          <span className="muted">지뢰</span>
          <b>{active.mines}</b>
        </div>
        <div className="stat-box">
          <span className="muted">보석</span>
          <b>{gems - revealed.length}</b>
        </div>
      </div>
      <ProfitField amount={active.amount} multiplier={curMult || 1} />
      <button className="btn-ghost" onClick={randomTile}>
        <I.Shuffle size={16} /> 랜덤 선택
      </button>
      <button className="btn-bet" disabled={!revealed.length} onClick={cashout}>
        캐시아웃{revealed.length ? ` ${fmtUsd(active.amount * curMult)}` : ''}
      </button>
    </>
  ) : (
    <button className="btn-bet" disabled={pending} onClick={() => start(amount)}>
      베팅
    </button>
  );

  const bar = active ? (
    <div className="mb-row">
      <button className="btn-ghost mb-side" onClick={randomTile} aria-label="랜덤 선택">
        <I.Shuffle size={18} />
      </button>
      <div className="mb-main">
        <button className="btn-bet" disabled={!revealed.length} onClick={cashout}>
          {revealed.length ? `캐시아웃 ${fmtUsd(active.amount * curMult)}` : '칸을 여세요'}
          <small>
            {curMult ? curMult.toFixed(2) : '1.00'}× · 다음 {nextMult.toFixed(2)}×
          </small>
        </button>
      </div>
    </div>
  ) : undefined;

  const tileState = (i: number) => {
    if (active) return revealed.includes(i) ? 'gem open' : 'closed';
    if (ended) {
      const mine = ended.layout.includes(i);
      const opened = ended.revealed.includes(i);
      return (mine ? 'mine' : 'gem') + (opened ? ' open' : ' dim') + (ended.hit === i ? ' boom' : '');
    }
    return tab === 'auto' && picks.includes(i) ? 'closed picked' : 'closed';
  };

  const onTile = (i: number) => {
    if (active) {
      if (tab === 'manual') reveal(i);
      return;
    }
    if (tab === 'auto') {
      setEnded(null);
      setPicks((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length < gems ? [...p, i] : p));
    }
  };

  return (
    <GameLayout
      game="mines"
      panel={
        <BetPanel
          game="mines"
          amount={amount}
          amountText={amountText}
          setAmount={setAmount}
          locked={!!active}
          action={action}
          bar={bar}
          onBet={onAutoBet}
          onTabChange={setTab}
          disabledReason={tab === 'auto' && !picks.length ? '칸을 먼저 고르세요' : undefined}
          autoGap={600}
        >
          {!active && <SelectField label="지뢰 수" value={mines} options={MINE_OPTS} onChange={setM} />}
          {!active && tab === 'auto' && (
            <p className="muted small">
              판에서 열 칸을 고르세요 ({picks.length}개 · 성공 시 {minesMultiplier(mines, picks.length || 1).toFixed(2)}×)
            </p>
          )}
        </BetPanel>
      }
      stage={
        <div className="stage mines-stage">
          <RecentStrip game="mines" />
          <div className="mines-grid">
            {Array.from({ length: MINES_TILES }, (_, i) => {
              const st = tileState(i);
              return (
                <button key={i} className={'tile ' + st + (autoReveal.includes(i) && active ? ' open' : '')} onClick={() => onTile(i)} disabled={!!ended && !active && tab === 'manual'}>
                  {st.includes('mine') ? <BombArt /> : st.includes('gem') ? <GemArt /> : null}
                </button>
              );
            })}
          </div>
          {ended && (
            <div className={'result-pop ' + (ended.payout > 0 ? 'win' : 'lose')} onClick={() => setEnded(null)}>
              <b>{ended.payout > 0 ? ended.mult.toFixed(2) + '×' : '폭발'}</b>
              <span>{ended.payout > 0 ? '+' + fmtUsd(ended.payout) + ' USDT' : '다시 도전해 보세요'}</span>
            </div>
          )}
          <div className="stage-note muted">
            {active ? `다음 칸 ${nextMult.toFixed(2)}×` : `첫 칸 ${minesMultiplier(mines, 1).toFixed(2)}× · 지뢰 ${mines}개`}
          </div>
        </div>
      }
      info={<p className="muted">25칸 중 지뢰를 피해 보석을 열수록 배당이 올라가요. 언제든 캐시아웃할 수 있어요. 배당 = 0.99 ÷ (연속으로 안전할 확률).</p>}
    />
  );
}

function GemArt() {
  return (
    <svg viewBox="-24 -24 48 48" className="tile-art">
      <path d="M-14-10h28l9 11L0 22-23 1z" fill="#3ddc97" />
      <path d="M-14-10h28l9 11h-46z" fill="#9ff7cf" />
      <path d="M-23 1h46M-6-10 0 22M6-10 0 22" stroke="#178a57" strokeWidth="1.5" fill="none" />
    </svg>
  );
}

function BombArt() {
  return (
    <svg viewBox="-24 -24 48 48" className="tile-art">
      <circle cx="-2" cy="4" r="15" fill="#ff5c6c" />
      <circle cx="-7" cy="-1" r="4" fill="#ffb3bb" />
      <path d="M8-8 14-14" stroke="#ffd36e" strokeWidth="3" strokeLinecap="round" />
      <circle cx="16" cy="-16" r="3.5" fill="#ffd36e" />
    </svg>
  );
}
