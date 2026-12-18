/**
 * Dig: 드릴 세 대 중 하나를 고르고 목표 깊이(배당)를 정한다. 세 대가 동시에 파 내려가고,
 * 고른 드릴이 목표선을 넘으면 목표 배당을 받는다. 깊이는 로그 눈금 (1× 지표면 → 아래로 갈수록 큰 배당).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BetPanel, NumField, ProfitField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playDig } from '../play';
import { hold } from '../reveal';
import { DIG_DRILLS, DIG_MAX, DIG_MIN } from '../trio';
import { DrillArt, DRILL_HUE, GemArt } from './trioArt';
import { noise, sfx, tone } from '../../fx/sound';
import { popText, shake, sparks, vibrate } from '../../fx/fx';

const T_KEY = 'muffin-trade:dig:t';
const D_KEY = 'muffin-trade:dig:d';
const FAST_KEY = 'muffin-trade:dig:fast';

/** 지층: 배당 구간마다 색 (위 → 아래) */
const STRATA: { to: number; c: string; name: string }[] = [
  { to: 2, c: '#7a5233', name: '흙' },
  { to: 10, c: '#5e3d24', name: '점토' },
  { to: 100, c: '#45464f', name: '암반' },
  { to: 1_000, c: '#2f3140', name: '심층암' },
  { to: 10_000, c: '#2a2150', name: '수정층' },
  { to: Infinity, c: '#5a1a12', name: '맨틀' },
];
const TICKS = [1, 1.5, 2, 3, 5, 10, 20, 50, 100, 1e3, 1e4, 1e5, 1e6];
const fmtX = (m: number) =>
  (m >= 1e6
    ? (m / 1e6).toFixed(m % 1e6 ? 1 : 0) + 'M'
    : m >= 1e4
      ? Math.round(m / 1e3) + 'K'
      : m >= 1e3
        ? (m / 1e3).toFixed(m % 1e3 ? 1 : 0) + 'K'
        : m >= 100
          ? Math.round(m).toString()
          : m.toFixed(2)) + '×';
/** 장식용 광물 (깊이 · 가로 위치 · 보석 색) */
const ORES: [number, number, number][] = [
  [1.3, 12, 1],
  [1.8, 82, 2],
  [3.5, 30, 3],
  [7, 68, 0],
  [16, 14, 4],
  [40, 88, 5],
  [180, 44, 6],
  [700, 20, 4],
  [3000, 76, 5],
  [25_000, 34, 6],
  [300_000, 62, 0],
];

const snd = {
  start() {
    tone(90, 0.25, { type: 'sawtooth', vol: 0.08, slide: 140 });
  },
  grind(i: number) {
    noise(0.05, { vol: 0.05, freq: 300 + (i % 5) * 120, type: 'bandpass', q: 2 });
  },
  stop(win: boolean) {
    noise(0.16, { vol: 0.16, freq: 500, type: 'lowpass' });
    if (win) tone(660, 0.18, { type: 'triangle', vol: 0.16 });
  },
  pass() {
    tone(988, 0.1, { type: 'triangle', vol: 0.18 });
    tone(1318, 0.16, { type: 'triangle', vol: 0.14, delay: 0.06 });
  },
};

export function DigGame() {
  const [amount, amountText, setAmount] = useBetAmount('dig');
  const [targetText, setTargetText] = useState(() => localStorage.getItem(T_KEY) || '2.00');
  const [drill, setDrill] = useState(() => Math.min(DIG_DRILLS - 1, Math.max(0, Number(localStorage.getItem(D_KEY)) || 0)));
  const [fast, setFast] = useState(() => localStorage.getItem(FAST_KEY) === '1');
  /** 드릴마다 지금 깊이 (배당) */
  const [now, setNow] = useState<number[]>(() => new Array(DIG_DRILLS).fill(1));
  const [stopped, setStopped] = useState<boolean[]>(() => new Array(DIG_DRILLS).fill(true));
  const [res, setRes] = useState<{ win: boolean; result: number; drill: number } | null>(null);
  const [passed, setPassed] = useState(false);
  const [scale, setScale] = useState(10);
  const raf = useRef(0);
  const gen = useRef(0);
  const alive = useRef(true);
  const lineEl = useRef<HTMLDivElement>(null);
  const tipEls = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cancelAnimationFrame(raf.current);
    };
  }, []);
  useEffect(() => localStorage.setItem(FAST_KEY, fast ? '1' : '0'), [fast]);
  useEffect(() => localStorage.setItem(D_KEY, String(drill)), [drill]);
  // 목표를 바꾸면 화면 눈금도 목표에 맞춰 다시
  useEffect(() => setScale(10), [targetText]);

  const target = Number(targetText);
  const valid = target >= DIG_MIN && target <= DIG_MAX;
  const chance = valid ? 99 / target : 0;
  // 화면 아래 끝 깊이: 목표가 화면 2/3 쯤 오게. 굴리는 동안에는 결과까지 보이게 넓힌다
  const idleScale = Math.max(10, valid ? Math.pow(target, 1.5) : 10);
  const D = Math.min(DIG_MAX * 1.5, Math.max(idleScale, scale));
  const y = (m: number) => Math.min(100, (Math.log(Math.max(1, m)) / Math.log(D)) * 100);

  const onBet = async (amt: number) => {
    localStorage.setItem(T_KEY, targetText);
    const pick = drill;
    const r = await playDig({ amount: amt, target, drill: pick });
    if (!r) return undefined;
    const release = hold(r.rec.payout, undefined, r.rec);
    const my = ++gen.current;
    cancelAnimationFrame(raf.current);
    setRes(null);
    setPassed(false);
    const deepest = Math.max(...r.depths);
    setScale(Math.max(Math.pow(target, 1.5), Math.pow(deepest, 1.1) * 1.3, 10));
    setNow(new Array(DIG_DRILLS).fill(1));
    setStopped(new Array(DIG_DRILLS).fill(false));
    snd.start();
    // 드릴마다 걸리는 시간: 깊을수록 길게 (로그), 빠르게 모드는 짧게
    const k = fast ? 0.45 : 1;
    const durs = r.depths.map((d) => (520 + 300 * Math.log10(Math.max(1, d))) * k);
    const total = Math.max(...durs);
    const fired = new Array(DIG_DRILLS).fill(false);
    let passFired = false;
    let grind = 0;
    await new Promise<void>((done) => {
      const t0 = performance.now();
      const step = (t: number) => {
        if (my !== gen.current || !alive.current) return done();
        const el = t - t0;
        const cur = r.depths.map((d, i) => {
          const q = Math.min(1, el / durs[i]);
          const e = 1 - (1 - q) ** 3;
          return Math.exp(Math.log(d) * e);
        });
        setNow(cur);
        if (Math.floor(el / 60) > grind) {
          grind = Math.floor(el / 60);
          if (el < total) snd.grind(grind);
        }
        if (!passFired && cur[pick] >= target) {
          passFired = true;
          setPassed(true);
          snd.pass();
          sparks(lineEl.current, 14, ['#a6e43c', '#fff'], 80);
        }
        r.depths.forEach((_, i) => {
          if (!fired[i] && el >= durs[i]) {
            fired[i] = true;
            setStopped((s) => s.map((x, j) => (j === i ? true : x)));
            if (i === pick) {
              snd.stop(r.win);
              sparks(tipEls.current[i], 12, ['#c9a27a', '#fff2'], 50);
              if (r.win && target >= 10) shake(1);
            }
          }
        });
        if (el < total) raf.current = requestAnimationFrame(step);
        else done();
      };
      raf.current = requestAnimationFrame(step);
    });
    release();
    if (my !== gen.current || !alive.current) return r.rec;
    setNow(r.depths);
    setStopped(new Array(DIG_DRILLS).fill(true));
    setRes({ win: r.win, result: r.result, drill: pick });
    if (r.win) {
      vibrate(25);
      popText(tipEls.current[pick], fmtX(target), target >= 10 ? 'gold' : '');
    }
    return r.rec;
  };

  const strata = useMemo(() => {
    let from = 1;
    return STRATA.map((s) => {
      const out = { ...s, top: y(from), h: y(Math.min(s.to, D * 2)) - y(from) };
      from = s.to;
      return out;
    }).filter((s) => s.h > 0 && s.top < 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [D]);
  const ticks = TICKS.filter((t) => t > 1 && t <= D && y(t) <= 96);
  const running = stopped.some((x) => !x);

  return (
    <GameLayout
      game="dig"
      panel={
        <BetPanel
          game="dig"
          amount={amount}
          amountText={amountText}
          setAmount={setAmount}
          onBet={onBet}
          onPress={sfx.thud}
          disabledReason={valid ? undefined : '목표 배당 확인'}
          autoGap={fast ? 200 : 400}
        >
          <div className="dg-pick">
            <span className="muted small">드릴</span>
            <div className="dg-seg">
              {Array.from({ length: DIG_DRILLS }, (_, i) => (
                <button
                  key={i}
                  className={drill === i ? 'on' : ''}
                  disabled={running}
                  onClick={() => setDrill(i)}
                  style={{ '--dh': DRILL_HUE[i] } as CSSProperties}
                >
                  <i className="dg-dot" /> {i + 1}번
                </button>
              ))}
            </div>
          </div>
          <ProfitField amount={amount} multiplier={valid ? target : 0} />
          <label className={'yt-tg gm-fast' + (fast ? ' on' : '')}>
            <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />
            빠르게
          </label>
        </BetPanel>
      }
      stage={
        <div className={'stage dg-stage' + (fast ? ' fast' : '')}>
          <RecentStrip game="dig" />
          <div className="dg-pit">
            <div className="dg-sky">
              {Array.from({ length: DIG_DRILLS }, (_, i) => (
                <button
                  key={i}
                  className={'dg-rig' + (drill === i ? ' mine' : '')}
                  disabled={running}
                  onClick={() => setDrill(i)}
                  aria-label={`${i + 1}번 드릴 고르기`}
                  style={{ left: `${((i + 1) * 100) / (DIG_DRILLS + 1)}%` }}
                >
                  {drill === i && <span className="dg-tag">MY</span>}
                </button>
              ))}
            </div>
            <div className="dg-ground">
              <div className="dg-strata">
                {strata.map((s) => (
                  <div key={s.name} className="dg-layer" style={{ top: s.top + '%', height: s.h + '%', background: s.c }}>
                    <span>{s.name}</span>
                  </div>
                ))}
                {ORES.filter(([m]) => m < D).map(([m, x, c], i) => (
                  <svg key={i} className="dg-ore" viewBox="-50 -50 100 100" style={{ top: y(m) + '%', left: x + '%' }}>
                    <GemArt color={c} />
                  </svg>
                ))}
                <div className="dg-ticks">
                  {ticks.map((t) => (
                    <span key={t} style={{ top: y(t) + '%' }}>
                      {fmtX(t)}
                    </span>
                  ))}
                </div>
              </div>
              {valid && (
                <div ref={lineEl} className={'dg-target' + (passed ? ' passed' : '') + (res && !res.win ? ' missed' : '')} style={{ top: y(target) + '%' }}>
                  <span>목표 {fmtX(target)}</span>
                </div>
              )}
              {now.map((m, i) => (
                <div
                  key={i}
                  className={'dg-shaft' + (drill === i ? ' mine' : '') + (stopped[i] ? ' stop' : '')}
                  style={{ left: `${((i + 1) * 100) / (DIG_DRILLS + 1)}%` }}
                >
                  <div className="dg-hole" style={{ height: y(m) + '%' }} />
                  <div ref={(el) => (tipEls.current[i] = el)} className="dg-drill" style={{ top: y(m) + '%' }}>
                    <svg viewBox="-30 -92 60 96">
                      <DrillArt hue={DRILL_HUE[i]} spin={stopped[i] ? 0 : Math.log(m) * 4} />
                    </svg>
                    {(running || res) && <span className={'dg-read' + (drill === i ? ' mine' : '') + (res && m >= target ? ' ok' : '')}>{fmtX(m)}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="stage-fields two">
            <NumField label="목표 배당" value={targetText} onChange={setTargetText} suffix="×" />
            <NumField label="승리 확률" value={valid ? chance.toFixed(6).replace(/0+$/, '').replace(/\.$/, '') : '--'} suffix="%" />
          </div>
        </div>
      }
      info={
        <p className="muted">
          드릴 세 대가 동시에 파 내려가요. 드릴마다 닿는 깊이는 따로 정해지고, 내가 고른 드릴이 목표선 이상 파 내려가면 목표 배당만큼 받아요. 다른 두 대는
          결과에 영향이 없어요. 승리 확률 = 99 ÷ 목표 배당 (%), 최대 {fmtX(DIG_MAX)}.
        </p>
      }
    />
  );
}
