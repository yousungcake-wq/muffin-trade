import { useState } from 'react';
import { BetPanel, ProfitField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { cashoutHilo, guessHilo, startHilo } from '../play';
import { RANK_LABEL, hiloFair, hiloMultiplier, hiloOptions } from '../games';
import { game } from '../../engine/store';
import { useGame } from '../../ui';
import type { HiloCard, HiloGuess } from '../../engine/types';
import { I } from '../../components/Icons';
import { fmtUsd } from '../../lib/format';
import { sfx } from '../../fx/sound';

const SUITS = ['♠', '♥', '♦', '♣'];

export function Card({ card, size = 'md', state }: { card: HiloCard | null; size?: 'sm' | 'md'; state?: 'win' | 'lose' }) {
  if (!card) return <div className={'pcard back ' + size} />;
  const red = card.suit === 1 || card.suit === 2;
  return (
    <div className={'pcard ' + size + (red ? ' red' : '') + (state ? ' ' + state : '')}>
      <span className="pc-rank">{RANK_LABEL[card.rank]}</span>
      <span className="pc-suit">{SUITS[card.suit]}</span>
    </div>
  );
}

const GUESS_ICON: Record<HiloGuess, string> = { higher: '▲', lower: '▼', same: '=', hi: '▲', lo: '▼', skip: '»' };

export function HiloGame() {
  const [amount, amountText, setAmount] = useBetAmount('hilo');
  const active = useGame((g) => g.active.hilo);
  const [ended, setEnded] = useState<{ cards: HiloCard[]; guesses: HiloGuess[]; payout: number; mult: number } | null>(null);
  const [pending, setPending] = useState(false);

  const start = async () => {
    setEnded(null);
    setPending(true);
    await startHilo(amount);
    setPending(false);
  };

  const guess = async (g: HiloGuess) => {
    if (pending) return;
    setPending(true);
    const r = await guessHilo(g);
    setPending(false);
    // 연속 정답일수록 높은 음 (끝난 판은 공통 승패 연출이 맡음)
    if (r && !r.rec) sfx.step(r.guesses.length);
    if (r?.rec) setEnded({ cards: r.cards, guesses: r.guesses, payout: r.rec.payout, mult: r.rec.multiplier });
  };

  const cashout = async () => {
    const g = game.get().active.hilo;
    if (!g || pending) return;
    setPending(true);
    const r = await cashoutHilo();
    setPending(false);
    if (r) setEnded({ cards: g.cards, guesses: g.guesses, payout: r.rec.payout, mult: r.rec.multiplier });
  };

  const cards = active?.cards ?? ended?.cards ?? [];
  const guesses = active?.guesses ?? ended?.guesses ?? [];
  const cur = active ? active.cards[active.cards.length - 1] : (ended?.cards[ended.cards.length - 1] ?? null);
  const opts = active ? hiloOptions(cur!.rank) : [];
  const fair = active ? hiloFair(active.cards, active.guesses) : 1;

  const optsNode = active ? (
    <div className="hilo-opts">
      {opts.map((o) => (
        <button key={o.guess} className="btn-ghost tall" disabled={pending} onClick={() => guess(o.guess)}>
          <span className="ho-label">
            {GUESS_ICON[o.guess]} {o.label}
          </span>
          <span className="ho-meta">
            {hiloMultiplier(fair / o.p).toFixed(2)}× · {(o.p * 100).toFixed(2)}%
          </span>
        </button>
      ))}
      <button className="btn-ghost" disabled={pending} onClick={() => guess('skip')}>
        <I.Skip size={14} /> 건너뛰기
      </button>
    </div>
  ) : null;
  const cashoutBtn = active ? (
    <button className="btn-bet" disabled={!(active.multiplier > 1)} onClick={cashout}>
      캐시아웃{active.multiplier > 1 ? ` ${fmtUsd((active.amount * Math.floor(active.multiplier * 100)) / 100)}` : ''}
    </button>
  ) : null;
  const action = active ? (
    <>
      {optsNode}
      <ProfitField amount={active.amount} multiplier={active.multiplier} />
      {cashoutBtn}
    </>
  ) : (
    <button className="btn-bet" disabled={pending} onClick={start}>
      베팅
    </button>
  );
  const bar = active ? (
    <div className="mb-stack">
      {optsNode}
      {cashoutBtn}
    </div>
  ) : undefined;

  return (
    <GameLayout
      game="hilo"
      panel={
        <BetPanel game="hilo" amount={amount} amountText={amountText} setAmount={setAmount} locked={!!active} action={action} bar={bar} autoable={false} />
      }
      stage={
        <div className="stage hilo-stage">
          <RecentStrip game="hilo" />
          <div className="hilo-main">
            <div className="hilo-hint muted">K · A 는 높음/낮음 중 하나만 고를 수 있어요</div>
            <div className="hilo-cardwrap">
              <Card card={cur} state={ended ? (ended.payout > 0 ? 'win' : 'lose') : undefined} />
            </div>
            {active && <div className="hilo-mult">{active.multiplier.toFixed(2)}×</div>}
            {ended && (
              <div className={'result-pop inline ' + (ended.payout > 0 ? 'win' : 'lose')}>
                <b>{ended.payout > 0 ? ended.mult.toFixed(2) + '×' : '실패'}</b>
                <span>{ended.payout > 0 ? '+' + fmtUsd(ended.payout) + ' USDT' : '다시 도전해 보세요'}</span>
              </div>
            )}
          </div>
          <div className="hilo-history">
            {cards.map((c, i) => (
              <div key={i} className="hh-item">
                <Card card={c} size="sm" />
                {i > 0 && <span className="hh-guess">{GUESS_ICON[guesses[i - 1]]}</span>}
              </div>
            ))}
          </div>
        </div>
      }
      info={<p className="muted">다음 카드가 현재 카드보다 높을지 낮을지 맞혀 배당을 쌓아요. 카드는 매번 52장 덱에서 새로 뽑아요 (복원 추출).</p>}
    />
  );
}
