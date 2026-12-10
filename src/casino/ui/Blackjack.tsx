import { useState } from 'react';
import { BetPanel, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { Card } from './Hilo';
import { actBlackjack, startBlackjack } from '../play';
import { bjTotal, canSplitCards, isBlackjack } from '../cards';
import type { BjAction } from '../engine';
import { useGame } from '../../ui';
import type { BjHand, HiloCard } from '../../engine/types';
import { fmtUsd } from '../../lib/format';
import { sfx } from '../../fx/sound';

const totalText = (cs: HiloCard[]) => {
  if (!cs.length) return '';
  if (isBlackjack(cs)) return 'BJ';
  const t = bjTotal(cs);
  return t.soft && t.total < 21 ? `${t.total - 10} / ${t.total}` : String(t.total);
};

type Ended = { hands: BjHand[]; dealer: HiloCard[]; payout: number; amount: number };

export function BlackjackGame() {
  const [amount, amountText, setAmount] = useBetAmount('blackjack');
  const active = useGame((g) => g.active.blackjack);
  const balance = useGame((g) => g.balance);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [pending, setPending] = useState(false);

  const finish = (r: { rec?: { payout: number; amount: number }; hands?: BjHand[]; dealer?: HiloCard[] } | undefined) => {
    if (r?.rec && r.hands && r.dealer) setEnded({ hands: r.hands, dealer: r.dealer, payout: r.rec.payout, amount: r.rec.amount });
  };

  const start = async () => {
    if (pending) return;
    setEnded(null);
    setPending(true);
    const r = await startBlackjack(amount);
    setPending(false);
    sfx.tick(0);
    finish(r);
  };

  const act = async (a: BjAction) => {
    if (pending) return;
    setPending(true);
    const r = await actBlackjack(a);
    setPending(false);
    if (r && !r.rec) sfx.tick(1);
    finish(r);
  };

  const hands = active?.hands ?? ended?.hands ?? [];
  const dealer = active?.dealer ?? ended?.dealer ?? [];
  const idx = active?.idx ?? -1;
  const h = active ? active.hands[active.idx] : null;
  const canDbl = !!h && h.cards.length === 2 && balance >= h.amount;
  const canSplit = !!active && active.hands.length === 1 && !!h && canSplitCards(h.cards) && balance >= h.amount;

  const buttons = active ? (
    <div className="bj-acts">
      <button className="btn-ghost tall" disabled={pending} onClick={() => act('hit')}>
        히트
      </button>
      <button className="btn-ghost tall" disabled={pending} onClick={() => act('stand')}>
        스탠드
      </button>
      <button className="btn-ghost tall" disabled={pending || !canDbl} onClick={() => act('double')}>
        더블
      </button>
      <button className="btn-ghost tall" disabled={pending || !canSplit} onClick={() => act('split')}>
        스플릿
      </button>
    </div>
  ) : null;

  const action = active ? (
    buttons
  ) : (
    <button className="btn-bet" disabled={pending} onClick={start}>
      딜
    </button>
  );

  const result = (hand: BjHand) => {
    if (!ended) return undefined;
    const p = bjTotal(hand.cards).total;
    const d = bjTotal(ended.dealer).total;
    if (p > 21) return 'lose';
    if (d > 21 || p > d) return 'win';
    if (p === d) return 'push';
    return 'lose';
  };

  return (
    <GameLayout
      game="blackjack"
      rtp={99.4}
      panel={<BetPanel game="blackjack" amount={amount} amountText={amountText} setAmount={setAmount} locked={!!active} action={action} bar={active ? <div className="mb-stack">{buttons}</div> : undefined} autoable={false} />}
      stage={
        <div className="stage bj-stage">
          <RecentStrip game="blackjack" />
          <div className="bj-table">
            <div className="bj-row dealer">
              <div className="bj-label">
                딜러 {dealer.length > 0 && <span className="bj-total">{active ? totalText(dealer.slice(0, 1)) : totalText(dealer)}</span>}
              </div>
              <div className="bj-cards">
                {dealer.length ? dealer.map((c, i) => <Card key={i} card={c} size="sm" />) : <Card card={null} size="sm" />}
                {active && <Card card={null} size="sm" />}
              </div>
            </div>
            <div className="bj-mid muted">블랙잭 3:2 · 딜러 소프트 17 스탠드 · 인슈어런스 없음</div>
            <div className={'bj-row player' + (hands.length > 1 ? ' split' : '')}>
              {(hands.length ? hands : [{ cards: [], amount } as BjHand]).map((hd, i) => {
                const st = result(hd);
                return (
                  <div key={i} className={'bj-hand' + (i === idx ? ' cur' : '') + (st ? ' ' + st : '')}>
                    <div className="bj-cards">{hd.cards.length ? hd.cards.map((c, j) => <Card key={j} card={c} size="sm" />) : <Card card={null} size="sm" />}</div>
                    <div className="bj-label">
                      {hd.cards.length > 0 && <span className="bj-total">{totalText(hd.cards)}</span>}
                      {hd.cards.length > 0 && <span className="muted"> · {fmtUsd(hd.amount)}{hd.doubled ? ' (더블)' : ''}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {ended && (
            <div className={'result-pop inline ' + (ended.payout > ended.amount ? 'win' : ended.payout === ended.amount ? '' : 'lose')}>
              <b>{ended.payout > ended.amount ? (ended.payout / ended.amount).toFixed(2) + '×' : ended.payout === ended.amount ? '푸시' : '패배'}</b>
              <span>{ended.payout > 0 ? fmtUsd(ended.payout) + ' USDT' : '다시 도전해 보세요'}</span>
            </div>
          )}
        </div>
      }
      info={
        <p className="muted">
          21에 가깝게, 넘지 않게. 블랙잭은 3:2(2.5배), 이기면 2배, 비기면 원금. 딜러는 17 이상(소프트 17 포함)에서 멈추고, 처음 두 장이 블랙잭이면 바로 끝나요(피크). 처음 두 장에서 더블, 같은 점수면 한
          번 스플릿(에이스는 한 장씩, 스플릿 후 더블 가능). 카드는 매번 52장에서 새로 뽑아요(무한 덱). 기본 전략 RTP 약 99.4%. 경험치는 베팅액의 절반.
        </p>
      }
    />
  );
}
