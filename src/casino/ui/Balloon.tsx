import { useEffect, useRef, useState } from 'react';
import { BetPanel, ProfitField, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { cashoutBalloon, pumpBalloon, startBalloon } from '../play';
import { BALLOON, BALLOON_LEVELS, BALLOON_SLOTS, balloonMax, balloonMultiplier, type BalloonLevel } from '../games';
import { hold } from '../reveal';
import { game } from '../../engine/store';
import { useGame } from '../../ui';
import { fmtUsd } from '../../lib/format';
import { sfx } from '../../fx/sound';

const PUMP = 240;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtX = (m: number) => (m >= 1000 ? Math.round(m).toLocaleString() : m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + '×';
const LV_KEY = 'muffin-trade:balloon:lv';
const T_KEY = 'muffin-trade:balloon:t';
const COLORS: Record<BalloonLevel, [string, string]> = {
  easy: ['#5bd6ff', '#1b6fb0'],
  medium: ['#ff5fa2', '#9b1f63'],
  hard: ['#ffb43d', '#b2500d'],
  expert: ['#c77dff', '#5a189a'],
};

interface Ended {
  level: BalloonLevel;
  popped: boolean;
  pumps: number;
  pop: number;
  payout: number;
  mult: number;
}

export function BalloonGame() {
  const [amount, amountText, setAmount] = useBetAmount('balloon');
  const [level, setLevelRaw] = useState<BalloonLevel>(() => (localStorage.getItem(LV_KEY) as BalloonLevel) || 'medium');
  const active = useGame((g) => g.active.balloon);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [pending, setPending] = useState(false);
  const [pumping, setPumping] = useState(false);
  const [size, setSize] = useState(0);
  const [puff, setPuff] = useState(0);
  const [target, setTarget] = useState(() => Number(localStorage.getItem(T_KEY)) || 3);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const lv = active?.level ?? ended?.level ?? level;
  const max = balloonMax(lv);
  const pumps = active?.pumps ?? ended?.pumps ?? 0;
  useEffect(() => {
    if (active && !pumping) setSize(active.pumps);
  }, [active, pumping]);

  const reset = () => {
    setEnded(null);
    setSize(0);
  };
  const setLevel = (l: BalloonLevel) => {
    setLevelRaw(l);
    reset();
    localStorage.setItem(LV_KEY, l);
  };

  const start = async (amt: number) => {
    reset();
    setPending(true);
    const g = await startBalloon({ amount: amt, level });
    setPending(false);
    return !!g;
  };

  const pump = async () => {
    const g = game.get().active.balloon;
    if (!g || pumping) return;
    const snap = { ...g };
    setPumping(true);
    setPuff((k) => k + 1);
    sfx.rise(Math.min(10, snap.pumps));
    let release = () => {};
    const res = pumpBalloon().then((r) => {
      if (r) release = hold(r.rec?.payout ?? 0, undefined, r.rec);
      return r;
    });
    // 바람을 넣는 동안(부풀어 오르는 중) 결과를 받아 온다
    setSize(snap.pumps + 0.55);
    const [r] = await Promise.all([res, sleep(PUMP)]);
    if (!r) {
      setSize(snap.pumps);
      setPumping(false);
      return;
    }
    if (r.popped) sfx.boom();
    else {
      setSize(r.pumps);
      sfx.step(r.pumps);
    }
    release();
    if (!alive.current) return r;
    setPumping(false);
    if (r.rec) setEnded({ level: snap.level, popped: r.popped, pumps: r.popped ? snap.pumps : r.pumps, pop: r.pop ?? -1, payout: r.rec.payout, mult: r.rec.multiplier });
    return r;
  };

  const cashout = async () => {
    const g = game.get().active.balloon;
    if (!g || pumping) return;
    const r = await cashoutBalloon();
    if (r) setEnded({ level: g.level, popped: false, pumps: g.pumps, pop: r.pop, payout: r.rec.payout, mult: r.rec.multiplier });
    return r?.rec;
  };

  const onAutoBet = async (amt: number) => {
    localStorage.setItem(T_KEY, String(target));
    if (!(await start(amt))) return undefined;
    for (let i = 0; i < target; i++) {
      await sleep(60);
      const r = await pump();
      if (!r) return undefined;
      if (r.rec) return r.rec;
    }
    return cashout();
  };

  const curMult = balloonMultiplier(lv, pumps);
  const nextMult = balloonMultiplier(lv, pumps + 1);
  const canCash = !!active && active.pumps > 0 && !pumping;
  const popped = !!ended?.popped;
  const chance = active ? BALLOON[lv].pins / (BALLOON_SLOTS - active.pumps) : BALLOON[lv].pins / BALLOON_SLOTS;
  // 부피가 배율에 맞춰 커지되 화면 밖으로는 안 나가게 (로그 스케일)
  const scale = 0.55 + 0.5 * Math.min(1, Math.log(1 + size * 1.4) / Math.log(1 + max * 1.4)) + (pumping ? 0.03 : 0);
  const stress = Math.min(1, size / Math.max(4, max * 0.6));
  const [c1, c2] = COLORS[lv];
  const targets = Array.from({ length: Math.min(max, 20) }, (_, i) => ({ value: i + 1, label: `${i + 1}번 (${fmtX(balloonMultiplier(level, i + 1))})` }));

  const levelSeg = (
    <div className="field">
      <span className="field-label">난이도</span>
      <div className="mini-seg full">
        {BALLOON_LEVELS.map((l) => (
          <button key={l} className={l === level ? 'on' : ''} disabled={!!active} onClick={() => setLevel(l)}>
            {BALLOON[l].label}
          </button>
        ))}
      </div>
    </div>
  );

  const pumpBtn = (
    <button className="btn-bet" disabled={pumping} onClick={pump}>
      펌프
      <small>다음 {fmtX(nextMult)}</small>
    </button>
  );
  const cashBtn = active && (
    <button className="btn-cash" disabled={!canCash} onClick={cashout}>
      캐시아웃
      <small>{canCash ? `${fmtUsd(active.amount * curMult)} USDT` : '한 번 이상 펌프하세요'}</small>
    </button>
  );
  const action = active ? (
    <>
      <ProfitField amount={active.amount} multiplier={curMult} />
      <div className="chicken-btns">
        {pumpBtn}
        {cashBtn}
      </div>
    </>
  ) : (
    <button className="btn-bet" disabled={pending} onClick={() => start(amount)}>
      베팅
    </button>
  );
  const bar = active ? (
    <div className="chicken-btns row">
      {cashBtn}
      {pumpBtn}
    </div>
  ) : undefined;

  return (
    <GameLayout
      game="balloon"
      panel={
        <BetPanel game="balloon" amount={amount} amountText={amountText} setAmount={setAmount} locked={!!active} action={action} bar={bar} onBet={onAutoBet} autoGap={500}>
          {levelSeg}
          {!active && <SelectField label="자동 베팅 목표" value={Math.min(target, max)} options={targets} onChange={setTarget} />}
        </BetPanel>
      }
      stage={
        <div className="stage balloon-stage">
          <RecentStrip game="balloon" />
          <div className="bl-sky">
            <div className={'bl-wrap' + (popped ? ' popped' : '') + (stress > 0.7 && !popped ? ' shake' : '')} style={{ ['--s' as string]: scale, ['--stress' as string]: stress }}>
              {!popped && (
                <svg viewBox="-60 -70 120 150" className="bl-balloon">
                  <defs>
                    <radialGradient id="blg" cx="0.35" cy="0.3" r="0.8">
                      <stop offset="0" stopColor="#fff" stopOpacity=".55" />
                      <stop offset="0.25" stopColor={c1} />
                      <stop offset="1" stopColor={c2} />
                    </radialGradient>
                  </defs>
                  <path d="M0 50c-30 0-52-26-52-56S-28-62 0-62 52-36 52-6 30 50 0 50Z" fill="url(#blg)" />
                  <ellipse cx="-22" cy="-30" rx="8" ry="15" fill="#fff" opacity=".35" transform="rotate(-25 -22 -30)" />
                  <path d="M-6 50h12l-6 9z" fill={c2} />
                </svg>
              )}
              {!popped && (
                <div className="bl-mult">
                  <b>{fmtX(active || ended ? curMult : 1)}</b>
                </div>
              )}
              {popped && <Burst color={c1} />}
            </div>
            {!popped && <div className="bl-string" />}
            <div className="bl-pump">
              <div key={puff} className={'bl-handle' + (pumping ? ' push' : '')} />
              <div className="bl-body" />
              {pumping && <span key={'p' + puff} className="bl-air" />}
            </div>
          </div>
          <div className="bl-meter">
            {Array.from({ length: Math.min(max, 24) }, (_, i) => (
              <i key={i} className={(i < pumps ? 'on' : '') + (ended && !ended.popped && ended.pop === i ? ' would' : '') + (popped && i === ended!.pumps ? ' boom' : '')} />
            ))}
          </div>
          {ended && (
            <div className={'result-pop ' + (ended.payout > 0 ? 'win' : 'lose')} onClick={reset}>
              <b>{ended.payout > 0 ? ended.mult.toFixed(2) + '×' : '펑!'}</b>
              <span>
                {ended.payout > 0 ? '+' + fmtUsd(ended.payout) + ' USDT' : `${ended.pumps}번 버텼어요`}
                {!ended.popped && ended.pop < balloonMax(ended.level) ? ` · ${ended.pop + 1}번째에 터질 풍선이었어요` : ''}
              </span>
            </div>
          )}
          <div className="stage-note muted">
            {active ? `${pumps}/${max}번 · 다음 펌프에 터질 확률 ${(chance * 100).toFixed(1)}%` : `${BALLOON[lv].label} · 끝까지 ${fmtX(balloonMultiplier(lv, max))}`}
          </div>
        </div>
      }
      info={
        <p className="muted">
          펌프할 때마다 풍선이 커지고 배율이 올라가요. 몇 번째 펌프에서 터지는지는 베팅할 때 시드로 정해져요. 25칸 중 핀이 쉬움 1 · 보통 3 · 어려움 5 · 극한 10개 있는
          판에서 한 칸씩 고르는 것과 같은 확률이고, 배당 = 0.99 ÷ (그때까지 안 터질 확률).
        </p>
      }
    />
  );
}

function Burst({ color }: { color: string }) {
  return (
    <div className="bl-burst">
      {Array.from({ length: 14 }, (_, i) => (
        <i key={i} style={{ ['--a' as string]: (i / 14) * 360 + 'deg', ['--d' as string]: 70 + ((i * 37) % 50) + 'px', background: i % 3 ? color : '#fff' }} />
      ))}
      <b>POP!</b>
    </div>
  );
}
