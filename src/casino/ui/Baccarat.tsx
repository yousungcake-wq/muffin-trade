import { useEffect, useMemo, useRef, useState } from 'react';
import { BetPanel, ProfitField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { Card } from './Hilo';
import { playBaccarat } from '../play';
import { hold } from '../reveal';
import { BAC_PAYOUT, bacTotal, bacValue, type BacResult, type BacSide } from '../cards';
import { useGame } from '../../ui';
import { useRevealed } from '../../fx/watch';
import { sfx } from '../../fx/sound';

const SIDES: { key: BacSide; label: string }[] = [
  { key: 'player', label: '플레이어' },
  { key: 'tie', label: '타이' },
  { key: 'banker', label: '뱅커' },
];
const NAME: Record<BacSide, string> = { player: '플레이어', banker: '뱅커', tie: '타이' };
const KEY = 'muffin-trade:baccarat:side';
const FAST_KEY = 'muffin-trade:baccarat:fast';

/** 진행 한 단계: 이때까지 보이는 카드 수와 설명 */
interface Step {
  p: number;
  b: number;
  text: string;
  /** 다음 단계까지 (ms) */
  wait: number;
  card?: boolean;
}

/** 표준 세 번째 카드 규칙을 한 단계씩 풀어서 설명 */
function stepsOf(r: BacResult): Step[] {
  const CARD = 650;
  const TALK = 1100;
  const out: Step[] = [];
  const p2 = bacTotal(r.player.slice(0, 2));
  const b2 = bacTotal(r.banker.slice(0, 2));
  out.push({ p: 1, b: 0, text: '플레이어 첫 카드', wait: CARD, card: true });
  out.push({ p: 1, b: 1, text: '뱅커 첫 카드', wait: CARD, card: true });
  out.push({ p: 2, b: 1, text: `플레이어 ${p2}`, wait: CARD, card: true });
  out.push({ p: 2, b: 2, text: `뱅커 ${b2}`, wait: TALK, card: true });
  if (p2 >= 8 || b2 >= 8) {
    const who = p2 >= 8 && b2 >= 8 ? '둘 다' : p2 >= 8 ? '플레이어' : '뱅커';
    out.push({ p: 2, b: 2, text: `내추럴! ${who} ${Math.max(p2, b2)} — 아무도 카드를 더 받지 않아요`, wait: TALK });
  } else {
    let p = 2;
    let p3: number | null = null;
    if (r.player.length > 2) {
      out.push({ p, b: 2, text: `플레이어 ${p2} — 5 이하라 한 장 더 받아요`, wait: TALK });
      p = 3;
      p3 = bacValue(r.player[2]);
      out.push({ p, b: 2, text: `플레이어 세 번째 카드 ${p3} → ${r.pt}`, wait: TALK, card: true });
    } else out.push({ p, b: 2, text: `플레이어 ${p2} — 6 · 7 은 멈춰요`, wait: TALK });
    const draws = r.banker.length > 2;
    let why: string;
    if (p3 === null) why = draws ? `뱅커 ${b2} — 플레이어가 멈추면 5 이하는 한 장 더` : `뱅커 ${b2} — 6 이상이라 멈춰요`;
    else if (b2 <= 2) why = `뱅커 ${b2} — 0–2 는 항상 한 장 더`;
    else if (b2 === 3) why = `뱅커 3 — 플레이어 세 번째가 8 이 아니면 받아요 (${p3})`;
    else if (b2 === 4) why = `뱅커 4 — 플레이어 세 번째가 2–7 이면 받아요 (${p3})`;
    else if (b2 === 5) why = `뱅커 5 — 플레이어 세 번째가 4–7 이면 받아요 (${p3})`;
    else if (b2 === 6) why = `뱅커 6 — 플레이어 세 번째가 6 · 7 이면 받아요 (${p3})`;
    else why = '뱅커 7 — 멈춰요';
    if (p3 !== null && b2 >= 3 && b2 <= 6) why += draws ? ' → 받음' : ' → 멈춤';
    out.push({ p, b: 2, text: why, wait: TALK });
    if (draws) out.push({ p, b: 3, text: `뱅커 세 번째 카드 ${bacValue(r.banker[2])} → ${r.bt}`, wait: TALK, card: true });
  }
  out.push({ p: r.player.length, b: r.banker.length, text: `플레이어 ${r.pt} : 뱅커 ${r.bt}`, wait: 0 });
  return out;
}

/** 지난 판 기록판 (구슬판): 세로 6칸씩, 이긴 쪽 색 */
function Road() {
  const bets = useGame((g) => g.bets);
  const all = useRevealed(bets);
  const list = useMemo(
    () =>
      all
        .filter((b) => b.game === 'baccarat' && b.result !== undefined)
        .slice(0, 72)
        .reverse(),
    [all],
  );
  const n = { p: 0, b: 0, t: 0 };
  for (const b of list) b.result === 0 ? n.p++ : b.result === 1 ? n.b++ : n.t++;
  const cols = Math.max(12, Math.ceil(list.length / 6));
  return (
    <div className="bac-road">
      <div className="bac-road-head">
        <span>기록</span>
        <span className="rp">P {n.p}</span>
        <span className="rb">B {n.b}</span>
        <span className="rt">T {n.t}</span>
      </div>
      <div className="bac-road-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {Array.from({ length: cols * 6 }, (_, i) => {
          const b = list[i];
          const k = b ? ['p', 'b', 't'][b.result!] : '';
          return <i key={i} className={k}>{k ? k.toUpperCase() : ''}</i>;
        })}
      </div>
    </div>
  );
}

export function BaccaratGame() {
  const [amount, amountText, setAmount] = useBetAmount('baccarat');
  const [side, setSide] = useState<BacSide>(() => (localStorage.getItem(KEY) as BacSide) || 'player');
  const [fast, setFast] = useState(() => localStorage.getItem(FAST_KEY) === '1');
  const [res, setRes] = useState<BacResult | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [done, setDone] = useState(false);
  const gen = useRef(0);
  useEffect(() => localStorage.setItem(KEY, side), [side]);
  useEffect(() => localStorage.setItem(FAST_KEY, fast ? '1' : '0'), [fast]);
  useEffect(() => () => void gen.current++, []);

  const onBet = async (amt: number) => {
    const r = await playBaccarat({ amount: amt, side });
    if (!r) return undefined;
    const release = hold(r.rec.payout, 20_000, r.rec);
    const my = ++gen.current;
    setRes(r);
    setDone(false);
    const steps = stepsOf(r);
    for (const st of steps) {
      if (my !== gen.current) break;
      setStep(st);
      if (st.card) sfx.tick(st.p + st.b);
      // 빠른 진행: 설명 없이 카드만 짧게
      const wait = fast ? (st.card ? 220 : 0) : st.wait;
      if (wait) await new Promise((ok) => setTimeout(ok, wait));
    }
    if (my === gen.current) setDone(true);
    release();
    return r.rec;
  };

  const pCards = res?.player.slice(0, step?.p ?? 0) ?? [];
  const bCards = res?.banker.slice(0, step?.b ?? 0) ?? [];
  const winner = done && res ? res.winner : null;

  return (
    <GameLayout
      game="baccarat"
      rtp={98.9}
      panel={
        <BetPanel game="baccarat" amount={amount} amountText={amountText} setAmount={setAmount} onBet={onBet} autoGap={500}>
          <div className="bac-sides">
            {SIDES.map((s) => (
              <button key={s.key} className={'bac-side ' + s.key + (side === s.key ? ' on' : '')} onClick={() => setSide(s.key)}>
                <b>{s.label}</b>
                <span>{BAC_PAYOUT[s.key]}×</span>
              </button>
            ))}
          </div>
          <ProfitField amount={amount} multiplier={BAC_PAYOUT[side]} />
          <label className="bac-fast">
            <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} /> 빠른 진행 (설명 생략)
          </label>
        </BetPanel>
      }
      stage={
        <div className="stage bac-stage">
          <RecentStrip game="baccarat" />
          <div className="bac-table">
            {(['player', 'banker'] as const).map((who) => {
              const cs = who === 'player' ? pCards : bCards;
              return (
                <div key={who} className={'bac-hand ' + who + (winner === who ? ' win' : '') + (winner === 'tie' ? ' tie' : '') + (side === who ? ' mine' : '')}>
                  <div className="bac-head">
                    <b>{NAME[who]}</b>
                    <span className="bac-total">{cs.length ? bacTotal(cs) : '-'}</span>
                  </div>
                  <div className="bac-cards">{cs.length ? cs.map((c, i) => <Card key={i} card={c} size="sm" />) : <Card card={null} size="sm" />}</div>
                </div>
              );
            })}
          </div>
          <div className={'bac-say' + (winner ? ' ' + winner : '')}>
            {winner ? (winner === 'tie' ? `타이 ${res!.pt} : ${res!.bt}` : `${NAME[winner]} 승 · ${res!.pt} : ${res!.bt}`) : (step?.text ?? `${NAME[side]}에 걸고 베팅하세요`)}
          </div>
          <Road />
        </div>
      }
      info={
        <p className="muted">
          플레이어 · 뱅커 중 9에 가까운 쪽이 이겨요 (10 · J · Q · K 는 0, 합의 끝자리만). 플레이어 2배, 뱅커 1.95배, 타이 10배. 타이가 나오면 플레이어 · 뱅커 베팅은 그대로 돌려줘요. 세 번째 카드는 표준
          규칙: 누구든 처음 두 장이 8 · 9 면 끝(내추럴), 플레이어는 5 이하면 받고, 뱅커는 자기 점수와 플레이어 세 번째 카드에 따라 받아요. 카드는 매번 52장에서 새로 뽑아요(무한 덱). RTP 플레이어 98.8% ·
          뱅커 98.9% · 타이 95.2%.
        </p>
      }
    />
  );
}
