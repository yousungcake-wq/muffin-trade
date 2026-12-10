import { useEffect, useRef, useState } from 'react';
import { BetPanel, ProfitField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { Card } from './Hilo';
import { playBaccarat } from '../play';
import { hold } from '../reveal';
import { BAC_PAYOUT, bacTotal, type BacResult, type BacSide } from '../cards';
import { sfx } from '../../fx/sound';

const SIDES: { key: BacSide; label: string }[] = [
  { key: 'player', label: '플레이어' },
  { key: 'tie', label: '타이' },
  { key: 'banker', label: '뱅커' },
];
const KEY = 'muffin-trade:baccarat:side';
/** 카드 한 장 공개 간격 */
const STEP = 260;

export function BaccaratGame() {
  const [amount, amountText, setAmount] = useBetAmount('baccarat');
  const [side, setSide] = useState<BacSide>(() => (localStorage.getItem(KEY) as BacSide) || 'player');
  const [res, setRes] = useState<BacResult | null>(null);
  const [shown, setShown] = useState(0);
  const gen = useRef(0);
  useEffect(() => localStorage.setItem(KEY, side), [side]);

  const onBet = async (amt: number) => {
    const r = await playBaccarat({ amount: amt, side });
    if (!r) return undefined;
    const release = hold(r.rec.payout, undefined, r.rec);
    const my = ++gen.current;
    setRes(r);
    // 카드 순서대로 한 장씩: P1 B1 P2 B2 (P3) (B3)
    const total = r.player.length + r.banker.length;
    for (let i = 1; i <= total; i++) {
      if (my !== gen.current) break;
      setShown(i);
      sfx.tick(i);
      await new Promise((ok) => setTimeout(ok, STEP));
    }
    release();
    return r.rec;
  };

  // 공개 순서 → 각 손에서 몇 장 보이는지
  const order: ('p' | 'b')[] = res ? ['p', 'b', 'p', 'b', ...(res.player.length > 2 ? (['p'] as const) : []), ...(res.banker.length > 2 ? (['b'] as const) : [])] : [];
  const seen = order.slice(0, shown);
  const pN = seen.filter((x) => x === 'p').length;
  const bN = seen.filter((x) => x === 'b').length;
  const done = !!res && shown >= order.length;
  const pCards = res?.player.slice(0, pN) ?? [];
  const bCards = res?.banker.slice(0, bN) ?? [];

  return (
    <GameLayout
      game="baccarat"
      rtp={98.9}
      panel={
        <BetPanel game="baccarat" amount={amount} amountText={amountText} setAmount={setAmount} onBet={onBet} autoGap={400}>
          <div className="bac-sides">
            {SIDES.map((s) => (
              <button key={s.key} className={'bac-side ' + s.key + (side === s.key ? ' on' : '')} onClick={() => setSide(s.key)}>
                <b>{s.label}</b>
                <span>{BAC_PAYOUT[s.key]}×</span>
              </button>
            ))}
          </div>
          <ProfitField amount={amount} multiplier={BAC_PAYOUT[side]} />
        </BetPanel>
      }
      stage={
        <div className="stage bac-stage">
          <RecentStrip game="baccarat" />
          <div className="bac-table">
            {(['player', 'banker'] as const).map((who) => {
              const cs = who === 'player' ? pCards : bCards;
              const win = done && res!.winner === who;
              return (
                <div key={who} className={'bac-hand ' + who + (win ? ' win' : '') + (done && res!.winner === 'tie' ? ' tie' : '')}>
                  <div className="bac-head">
                    <b>{who === 'player' ? '플레이어' : '뱅커'}</b>
                    <span className="bac-total">{cs.length ? bacTotal(cs) : '-'}</span>
                  </div>
                  <div className="bac-cards">
                    {cs.length ? cs.map((c, i) => <Card key={i} card={c} size="sm" />) : <Card card={null} size="sm" />}
                  </div>
                </div>
              );
            })}
          </div>
          <div className={'bac-result ' + (done ? res!.winner : '')}>{done ? (res!.winner === 'tie' ? '타이' : res!.winner === 'player' ? '플레이어 승' : '뱅커 승') : ' '}</div>
        </div>
      }
      info={
        <p className="muted">
          플레이어 · 뱅커 중 9에 가까운 쪽이 이겨요. 플레이어 2배, 뱅커 1.95배, 타이 10배. 타이가 나오면 플레이어 · 뱅커 베팅은 그대로 돌려줘요. 카드는 매번 52장에서 새로 뽑고(무한 덱), 세 번째
          카드는 표준 규칙을 따라요. RTP 플레이어 98.8% · 뱅커 98.9% · 타이 95.2%.
        </p>
      }
    />
  );
}
