import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BetPanel, ProfitField, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { cashoutChicken, startChicken, stepChicken } from '../play';
import { CHICKEN, CHICKEN_LEVELS, chickenMultiplier, type ChickenLevel } from '../games';
import { hold } from '../reveal';
import { game } from '../../engine/store';
import { useGame } from '../../ui';
import { fmtUsd } from '../../lib/format';
import { sfx } from '../../fx/sound';

const HOP = 260;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtX = (m: number) => (m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + '×';

interface Ended {
  level: ChickenLevel;
  crossed: number;
  death: number;
  dead: boolean;
  payout: number;
  mult: number;
}

export function ChickenGame() {
  const [amount, amountText, setAmount] = useBetAmount('chicken');
  const [level, setLevelRaw] = useState<ChickenLevel>(() => (localStorage.getItem('muffin-trade:chicken:lv') as ChickenLevel) || 'medium');
  const live = useGame((g) => g.active.chicken);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [pending, setPending] = useState(false);
  const [hopping, setHopping] = useState(false);
  // 뛰는 동안은 뛰기 직전 상태를 보여 준다. 응답이 먼저 와도 사고 · 배율이 닭보다 먼저 보이지 않게
  const snapRef = useRef(live);
  const active = hopping ? snapRef.current : live;
  // 화면에 보이는 닭 위치 (0 = 출발 인도, n = n번째 차선). 엔진 상태와 따로 관리해 애니메이션이 튀지 않게
  const [spot, setSpot] = useState(0);
  const [hopKey, setHopKey] = useState(0);
  const [x, setX] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState(() => Number(localStorage.getItem('muffin-trade:chicken:t')) || 3);
  const road = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const lv = active?.level ?? ended?.level ?? level;
  const cfg = CHICKEN[lv];
  const crossed = active?.crossed ?? ended?.crossed ?? 0;

  // 새로고침 뒤 진행 중 게임 복원
  useEffect(() => {
    if (live && !hopping) setSpot(live.crossed);
  }, [live, hopping]);
  const setLevel = (l: ChickenLevel) => {
    setLevelRaw(l);
    setEnded(null);
    setSpot(0);
    localStorage.setItem('muffin-trade:chicken:lv', l);
  };

  // 닭 좌표 측정 + 화면 안에 들어오도록 가로 스크롤
  useLayoutEffect(() => {
    const measure = () => {
      const el = track.current?.querySelector<HTMLElement>(`[data-lane="${spot}"]`);
      if (el) setX(el.offsetLeft + el.offsetWidth / 2);
    };
    measure();
    // 카메라: 닭 이동과 같은 시간·곡선으로 도로를 스크롤 (따로 움직이면 끊겨 보임)
    const r = road.current;
    const el = track.current?.querySelector<HTMLElement>(`[data-lane="${spot}"]`);
    let raf = 0;
    if (r && el) {
      const to = Math.max(0, Math.min(r.scrollWidth - r.clientWidth, el.offsetLeft + el.offsetWidth / 2 - r.clientWidth * 0.35));
      const from = r.scrollLeft;
      const t0 = performance.now() - 8; // CSS 전환이 먼저 시작하므로 반 프레임 앞당김
      const ease = (k: number) => 1 - (1 - k) ** 3;
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / HOP);
        r.scrollLeft = from + (to - from) * ease(k);
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      if (Math.abs(to - from) > 1) raf = requestAnimationFrame(tick);
    }
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [spot, lv]);

  const start = async (amt: number) => {
    setEnded(null);
    setSpot(0);
    setPending(true);
    const g = await startChicken({ amount: amt, level });
    setPending(false);
    return !!g;
  };

  const step = async () => {
    const g = game.get().active.chicken;
    if (!g || hopping) return;
    const snap = { ...g };
    snapRef.current = snap;
    // 깡충 뛰는 동안 서버 결과를 받아 온다 (응답 시간이 애니메이션에 가려진다)
    setHopping(true);
    setSpot(snap.crossed + 1);
    setHopKey((k) => k + 1);
    let release = () => {};
    // 결과가 오자마자(화면 반영 전) 지급액을 숨겨 둔다
    const res = stepChicken().then((r) => {
      if (r) release = hold(r.rec?.payout ?? 0, undefined, r.rec);
      return r;
    });
    const [r] = await Promise.all([res, sleep(HOP)]);
    if (!r) {
      setSpot(snap.crossed);
      setHopping(false);
      return;
    }
    if (!r.dead) sfx.step(snap.crossed + 1);
    release();
    if (!alive.current) return r;
    setHopping(false);
    if (r.rec)
      setEnded({ level: snap.level, crossed: r.dead ? snap.crossed : snap.crossed + 1, death: r.death ?? -1, dead: r.dead, payout: r.rec.payout, mult: r.rec.multiplier });
    return r;
  };

  const cashout = async () => {
    const g = game.get().active.chicken;
    if (!g || hopping) return;
    const r = await cashoutChicken();
    if (r) setEnded({ level: g.level, crossed: g.crossed, death: r.death, dead: false, payout: r.rec.payout, mult: r.rec.multiplier });
    return r?.rec;
  };

  const onAutoBet = async (amt: number) => {
    localStorage.setItem('muffin-trade:chicken:t', String(target));
    if (!(await start(amt))) return undefined;
    for (let i = 0; i < target; i++) {
      await sleep(60);
      const r = await step();
      if (!r) return undefined;
      if (r.rec) return r.rec;
    }
    return cashout();
  };

  const curMult = chickenMultiplier(lv, crossed);
  const nextMult = chickenMultiplier(lv, crossed + 1);
  const deadLane = ended?.dead ? ended.death : null;
  const canCash = !!live && live.crossed > 0 && !hopping;
  const targets = Array.from({ length: CHICKEN[level].lanes }, (_, i) => ({ value: i + 1, label: `${i + 1}칸 (${fmtX(chickenMultiplier(level, i + 1))})` }));

  const levelSeg = (
    <div className="field">
      <span className="field-label">난이도</span>
      <div className="mini-seg full">
        {CHICKEN_LEVELS.map((l) => (
          <button key={l} className={l === level ? 'on' : ''} disabled={!!active} onClick={() => setLevel(l)}>
            {CHICKEN[l].label}
          </button>
        ))}
      </div>
    </div>
  );

  const goBtn = (
    <button className="btn-bet chicken-go" disabled={hopping} onClick={step}>
      건너기
      <small>다음 {fmtX(nextMult)}</small>
    </button>
  );
  const cashBtn = active && (
    <button className="btn-cash" disabled={!canCash} onClick={cashout}>
      캐시아웃
      <small>{canCash ? `${fmtUsd(active.amount * curMult)} USDT` : '한 칸 이상 건너세요'}</small>
    </button>
  );

  const action = active ? (
    <>
      <ProfitField amount={active.amount} multiplier={curMult} />
      <div className="chicken-btns">
        {goBtn}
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
      {goBtn}
    </div>
  ) : undefined;

  return (
    <GameLayout
      game="chicken"
      panel={
        <BetPanel game="chicken" amount={amount} amountText={amountText} setAmount={setAmount} locked={!!active} action={action} bar={bar} onBet={onAutoBet} autoGap={500}>
          {levelSeg}
          {!active && <SelectField label="자동 베팅 목표" value={Math.min(target, CHICKEN[level].lanes)} options={targets} onChange={setTarget} />}
        </BetPanel>
      }
      stage={
        <div className="stage chicken-stage">
          <RecentStrip game="chicken" />
          <div className="chicken-road" ref={road}>
            <div className="cr-track" ref={track}>
              <div className="cr-side start" data-lane={0} />
              {Array.from({ length: cfg.lanes }, (_, i) => {
                const n = i + 1; // 이 차선을 건너면 n칸
                const crash = deadLane === i;
                const passed = n <= spot && !crash;
                const wouldDie = ended && !ended.dead && ended.death === i;
                return (
                  <div key={i} data-lane={n} className={'cr-lane' + (passed ? ' passed' : '') + (crash ? ' crash' : '') + (wouldDie ? ' would' : '') + (active && n === spot + 1 && !hopping ? ' next' : '')}>
                    {crash ? <Car lane={i} hit /> : <Car lane={i} stopped={passed || !!ended} />}
                    <div className={'cr-barrier' + (passed ? ' down' : '')} />
                    <div className={'cr-mult' + (passed ? ' got' : '')}>{fmtX(chickenMultiplier(lv, n))}</div>
                  </div>
                );
              })}
              <div className="cr-side finish" data-lane={cfg.lanes + 1}>
                <span>FINISH</span>
              </div>
              {x !== null && (
                <div className="cr-chicken" style={{ transform: `translateX(${x}px)` }}>
                  <ChickenArt key={hopKey} hop={hopKey > 0 && hopping} dead={deadLane !== null} />
                </div>
              )}
            </div>
          </div>
          {ended && (
            <div className={'result-pop ' + (ended.payout > 0 ? 'win' : 'lose')} onClick={() => (setEnded(null), setSpot(0))}>
              <b>{ended.payout > 0 ? ended.mult.toFixed(2) + '×' : '쾅!'}</b>
              <span>
                {ended.payout > 0 ? '+' + fmtUsd(ended.payout) + ' USDT' : `${ended.crossed}칸 건넜어요`}
                {!ended.dead && ended.death < CHICKEN[ended.level].lanes ? ` · ${ended.death + 1}번째 차선에서 사고였어요` : ''}
              </span>
            </div>
          )}
          <div className="stage-note muted">
            {active ? `${crossed}/${cfg.lanes}칸 · 다음 ${fmtX(nextMult)} · 차선마다 ${Math.round((cfg.cars / 25) * 100)}% 확률로 사고` : `${cfg.label} · ${cfg.lanes}차선 · 끝까지 ${fmtX(chickenMultiplier(lv, cfg.lanes))}`}
          </div>
        </div>
      }
      info={
        <p className="muted">
          차선을 하나 건널 때마다 배당이 올라가요. 어느 차선에서 사고가 나는지는 베팅할 때 시드로 정해져요. 배당 = 0.99 ÷ (그 칸까지 무사할 확률). 쉬움 4% · 보통 12% ·
          어려움 20% · 극한 40%.
        </p>
      }
    />
  );
}

function ChickenArt({ hop, dead }: { hop?: boolean; dead?: boolean }) {
  return (
    <svg viewBox="-30 -34 60 64" className={'chicken-art' + (hop ? ' hop' : '') + (dead ? ' dead' : '')}>
      <ellipse cx="0" cy="26" rx="16" ry="4" fill="rgba(0,0,0,.35)" />
      <path d="M-6 16v8M6 16v8" stroke="#ff9b2f" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="-2" cy="4" rx="17" ry="15" fill="#fff" />
      <circle cx="7" cy="-11" r="10.5" fill="#fff" />
      <path d="M2-24c1.5-5 7.5-5 7.5 0 2.5-4 7.5-1.5 6 2.5" fill="#ff5c6c" />
      <path d="M17-12l7.5 2.5-7.5 3z" fill="#ffb02e" />
      {dead ? (
        <path d="M7-15l5 5M12-15l-5 5" stroke="#1b2a3a" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <circle cx="10" cy="-12" r="2.2" fill="#1b2a3a" />
      )}
      <path d="M-15 3c5 5 11 5 14 0" stroke="#e3dccd" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

const CAR_COLORS = ['#ff5c6c', '#5b8cff', '#ffcf3f', '#b04dff', '#16b5c9', '#ff9b4a'];

function Car({ lane, hit, stopped }: { lane: number; hit?: boolean; stopped?: boolean }) {
  const c = CAR_COLORS[lane % CAR_COLORS.length];
  // 차선마다 속도·시작 시점이 다르게 (결정적으로)
  const dur = 1.6 + ((lane * 37) % 13) / 10;
  const delay = -(((lane * 53) % 17) / 10);
  return (
    <div className={'cr-car' + (hit ? ' hit' : '') + (stopped ? ' stopped' : '')} style={hit ? undefined : { animationDuration: dur + 's', animationDelay: delay + 's' }}>
      <svg viewBox="0 0 30 50" width="30" height="50">
        <rect x="1" y="2" width="28" height="46" rx="8" fill="rgba(0,0,0,.3)" transform="translate(1 2)" />
        <rect x="1" y="2" width="28" height="46" rx="8" fill={c} />
        <rect x="5" y="30" width="20" height="10" rx="3" fill="#cfe6ff" opacity=".85" />
        <rect x="5" y="9" width="20" height="7" rx="3" fill="#cfe6ff" opacity=".6" />
        <rect x="4" y="44" width="6" height="3" rx="1.5" fill="#fff4b0" />
        <rect x="20" y="44" width="6" height="3" rx="1.5" fill="#fff4b0" />
      </svg>
    </div>
  );
}
