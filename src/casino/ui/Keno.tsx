import { useEffect, useRef, useState } from 'react';
import { BetPanel, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playKeno } from '../play';
import { hold } from '../reveal';
import { KENO_MAX_PICKS, KENO_NUMBERS, kenoProbs, kenoTable, type KenoRisk } from '../games';
import { I } from '../../components/Icons';
import { sfx } from '../../fx/sound';
import { sparks } from '../../fx/fx';

const RISKS: { value: KenoRisk; label: string }[] = [
  { value: 'classic', label: '클래식' },
  { value: 'low', label: '낮음' },
  { value: 'medium', label: '보통' },
  { value: 'high', label: '높음' },
];
const STEP = 45;

export function KenoGame() {
  const [amount, amountText, setAmount] = useBetAmount('keno');
  const [risk, setRisk] = useState<KenoRisk>(() => (localStorage.getItem('muffin-trade:keno:risk') as KenoRisk) || 'classic');
  const [picks, setPicks] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('muffin-trade:keno:picks') || '[]');
    } catch {
      return [];
    }
  });
  const [drawn, setDrawn] = useState<number[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const alive = useRef(true);
  const gen = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  useEffect(() => {
    localStorage.setItem('muffin-trade:keno:risk', risk);
    localStorage.setItem('muffin-trade:keno:picks', JSON.stringify(picks));
  }, [risk, picks]);

  const toggle = (n: number) => {
    if (drawing) return;
    setDrawn([]);
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < KENO_MAX_PICKS ? [...p, n] : p));
  };
  const autoPick = () => {
    const pool = Array.from({ length: KENO_NUMBERS }, (_, i) => i + 1);
    const out: number[] = [];
    for (let i = 0; i < KENO_MAX_PICKS; i++) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    setDrawn([]);
    setPicks(out);
  };

  const onBet = async (amt: number) => {
    const r = await playKeno({ amount: amt, picks, risk });
    if (!r) return undefined;
    const release = hold(r.rec.payout, undefined, r.rec);
    const my = ++gen.current;
    setDrawing(true);
    setDrawn([]);
    let got = 0;
    for (let i = 1; i <= r.drawn.length; i++) {
      await new Promise((res) => setTimeout(res, STEP));
      if (!alive.current || my !== gen.current) break;
      setDrawn(r.drawn.slice(0, i));
      // 맞힌 번호는 맞힐수록 높은 음 + 반짝, 빗나간 번호는 짧은 틱
      const n = r.drawn[i - 1];
      if (picks.includes(n)) {
        sfx.step(got++);
        sparks(document.querySelectorAll('.kn')[n - 1], 8, ['#a6e43c', '#ffd84a', '#fff'], 40);
      } else sfx.tick(-6);
    }
    release();
    if (my === gen.current) setDrawing(false);
    return r.rec;
  };

  const table = picks.length ? kenoTable(picks.length, risk) : [];
  const probs = picks.length ? kenoProbs(picks.length) : [];
  const hits = picks.filter((n) => drawn.includes(n)).length;
  const done = drawn.length === 10 && !drawing;

  return (
    <GameLayout
      game="keno"
      panel={
        <BetPanel
          game="keno"
          amount={amount}
          amountText={amountText}
          setAmount={setAmount}
          onBet={onBet}
          disabledReason={picks.length ? undefined : '숫자를 고르세요'}
          autoGap={450}
        >
          <SelectField label="위험도" value={risk} options={RISKS} onChange={setRisk} disabled={drawing} />
          <div className="field-pair">
            <button className="btn-ghost" onClick={autoPick} disabled={drawing}>
              <I.Shuffle size={16} /> 자동 선택
            </button>
            <button className="btn-ghost" onClick={() => (setPicks([]), setDrawn([]))} disabled={drawing}>
              <I.Trash size={16} /> 지우기
            </button>
          </div>
        </BetPanel>
      }
      stage={
        <div className="stage keno-stage">
          <RecentStrip game="keno" />
          <div className="keno-grid">
            {Array.from({ length: KENO_NUMBERS }, (_, i) => {
              const n = i + 1;
              const p = picks.includes(n);
              const d = drawn.includes(n);
              return (
                <button key={n} className={'kn' + (p ? ' pick' : '') + (d ? ' drawn' : '') + (p && d ? ' hit' : '')} onClick={() => toggle(n)}>
                  {p && d ? <I.Gem size={22} /> : n}
                </button>
              );
            })}
          </div>
          {picks.length ? (
            <div className="keno-pay">
              <div className="kp-row">
                {table.map((m, h) => (
                  <div
                    key={h}
                    className={'kp' + (done && h === hits ? ' on' : '')}
                    onMouseEnter={() => setHover(h)}
                    onMouseLeave={() => setHover(null)}
                  >
                    {m ? m.toFixed(2) + '×' : '0×'}
                  </div>
                ))}
              </div>
              <div className="kp-row hits">
                {table.map((_, h) => (
                  <div key={h} className="kp-h">
                    {h}
                    <I.Gem size={12} />
                  </div>
                ))}
              </div>
              {hover !== null && (
                <div className="kp-tip muted">
                  {hover}개 적중 · 확률 {(probs[hover] * 100).toFixed(4)}% · 배당 {table[hover].toFixed(2)}×
                </div>
              )}
            </div>
          ) : (
            <div className="stage-note muted">1~10개 숫자를 골라 베팅하세요</div>
          )}
        </div>
      }
      info={<p className="muted">40개 숫자 중 10개를 추첨해요. 고른 숫자가 많이 맞을수록 배당이 커져요. 위험도가 높을수록 적게 맞히면 0, 많이 맞히면 큰 배당.</p>}
    />
  );
}
