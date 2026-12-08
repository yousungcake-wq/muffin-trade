import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BetPanel, useBetAmount } from './BetPanel';
import { GameLayout } from './Layout';
import { cashoutDeadlock, nextDeadlock, shootDeadlock, startDeadlock } from '../play';
import { DL_CAP, DL_FROM, DL_MISS, DL_TO, dlKill, dlPay, dlSelf } from '../games';
import { hold } from '../reveal';
import { game } from '../../engine/store';
import { kstHour } from '../../engine/game';
import { dayKey } from '../../lib/time';
import { useGame, useNow } from '../../ui';
import { fmtUsd } from '../../lib/format';
import { dlSfx } from '../../fx/deadlock';
import { goldRain, vibrate } from '../../fx/fx';
import type { DlShot } from '../../engine/types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtX = (m: number) => (m >= 1000 ? Math.floor(m).toLocaleString('en-US') : m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + '×';
const H = 3600_000;

/** 화면 강타: 게임 화면을 크게 흔들고 순간 확대·번짐 (fx.shake 보다 훨씬 세게) */
function kick(power = 1) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.querySelector('.game-stage');
  if (!el) return;
  const m = 6 * power;
  el.animate(
    [
      { transform: 'none', filter: 'none' },
      { transform: `translate(${-m}px, ${m * 0.6}px) scale(${1 + 0.03 * power}) rotate(${-0.6 * power}deg)`, filter: `blur(${power}px) brightness(${1 + 0.5 * power})`, offset: 0.06 },
      { transform: `translate(${m}px, ${-m * 0.5}px) rotate(${0.5 * power}deg)`, offset: 0.16 },
      { transform: `translate(${-m * 0.7}px, ${-m * 0.3}px)`, filter: 'none', offset: 0.28 },
      { transform: `translate(${m * 0.5}px, ${m * 0.4}px)`, offset: 0.42 },
      { transform: `translate(${-m * 0.25}px, 0)`, offset: 0.6 },
      { transform: 'none', filter: 'none' },
    ],
    { duration: 380 + power * 180, easing: 'cubic-bezier(.2,.8,.3,1)' },
  );
}
const KST = 9 * H;

/** 다음 새벽 1시(KST)까지 남은 시간 */
function untilOpen(now: number, skipToday: boolean) {
  const t = now + KST;
  const day = Math.floor(t / (24 * H)) * 24 * H;
  let open = day + DL_FROM * H;
  if (t >= open && (skipToday || t >= day + DL_TO * H)) open += 24 * H;
  return Math.max(0, open - t);
}
const hms = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((x) => String(x).padStart(2, '0')).join(':');
};

type Aim = null | 'self' | 'dealer' | 'enemy';
type Fx = null | 'click' | 'bang';
interface Shown {
  mult: number;
  left: number;
  blanks: number;
  fired: number;
  round: number;
  kills: number;
}
interface Ended {
  kind: 'dead' | 'cash' | 'vanish';
  payout: number;
  mult: number;
  kills: number;
  shots: number;
}

export function DeadlockGame() {
  const [amount, amountText, setAmount] = useBetAmount('deadlock');
  const active = useGame((g) => g.active.deadlock);
  const playedDay = useGame((g) => g.deadlockDay);
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [aim, setAim] = useState<Aim>(null);
  const [tension, setTension] = useState(false);
  const [fx, setFx] = useState<{ k: Fx; n: number }>({ k: null, n: 0 });
  const [dealer, setDealer] = useState<'alive' | 'down' | 'gone'>('alive');
  const [dead, setDead] = useState(false);
  const [banner, setBanner] = useState<{ text: string; sub?: string; cls: string; n: number } | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [bump, setBump] = useState<{ n: number; up: boolean }>({ n: 0, up: true });
  const [ended, setEnded] = useState<Ended | null>(null);
  const [spin, setSpin] = useState(0);
  // 화면 전체 가장자리 붉은 빛 (페이지 위에 덮음)
  const [edge, setEdge] = useState<{ k: 'hit' | 'blank' | 'dead' | 'win'; n: number } | null>(null);
  const alive = useRef(true);
  const frozen = useRef(active);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const h = kstHour(now);
  const inWindow = h >= DL_FROM && h < DL_TO;
  const played = playedDay === dayKey(now);
  const open = inWindow && !played;

  // 진행 중 게임과 화면 값 맞추기 (애니메이션 중에는 손대지 않음)
  useEffect(() => {
    if (busy || !active) return;
    setShown({ mult: active.mult, left: active.left, blanks: active.blanks, fired: active.fired, round: active.round, kills: active.kills });
    setDealer(active.phase === 'won' ? 'down' : 'alive');
  }, [active, busy]);

  // 심장 박동: 실탄 확률이 높을수록 빠르고 세게
  const danger = shown && active ? 1 / (shown.left + 1) : 0;
  useEffect(() => {
    if (!active || dead) return;
    const k = tension ? 1 : danger;
    const ms = tension ? 380 : 1100 - k * 650;
    const t = setInterval(() => dlSfx.heart(k), ms);
    return () => clearInterval(t);
  }, [active, dead, danger, tension]);

  const say = (text: string, cls: string, sub?: string) => setBanner({ text, cls, sub, n: Date.now() + Math.random() });
  const boom = (k: Fx) => setFx({ k, n: Date.now() + Math.random() });
  const glow = (k: 'hit' | 'blank' | 'dead' | 'win') => setEdge({ k, n: Date.now() + Math.random() });
  const setMult = (m: number, up: boolean) => {
    setShown((s) => (s ? { ...s, mult: m } : s));
    setBump({ n: Date.now(), up });
    dlSfx.slam(up);
  };

  /** 한 발: 겨누고 → 숨 멈춤 → 찰칵/탕 */
  const fire = async (sh: DlShot) => {
    const who: Aim = sh.by === 'd' ? 'enemy' : sh.at === 'p' ? 'self' : 'dealer';
    setAim(who);
    setSpin((x) => x + 1);
    dlSfx.cock();
    await sleep(420);
    setTension(true);
    const slow = sh.at === 'p' ? 1250 : 900;
    dlSfx.riser(slow / 1000);
    vibrate(20);
    await sleep(slow);
    setTension(false);
    setShown((s) => (s ? { ...s, fired: s.fired + 1 } : s));
    if (sh.live) {
      boom('bang');
      dlSfx.bang();
      kick(sh.at === 'p' ? 3 : 2.4);
      glow(sh.at === 'p' ? 'dead' : 'hit');
      vibrate(sh.at === 'p' ? [300, 60, 500] : [160, 40, 260]);
    } else {
      boom('click');
      dlSfx.click();
      // 나를 겨눈 공포탄은 '살았다'는 충격까지
      kick(sh.at === 'p' ? 1.6 : 1);
      glow('blank');
      vibrate(sh.at === 'p' ? [70, 40, 120] : [50, 30, 60]);
    }
    await sleep(sh.live ? 800 : 520);
  };

  /** 다음 한 발이 선을 넘길 수 있으면, 쏘기 전에 딜러가 사라진다 */
  const vanish = async (mult: number) => {
    await sleep(400);
    setDealer('gone');
    dlSfx.vanish();
    say('THE DEALER IS GONE', 'vanish', `${fmtX(mult)} — 더 이상 쏠 상대가 없다`);
    goldRain(3500);
    kick(2.4);
    glow('win');
    vibrate([200, 80, 200, 80, 400]);
    await sleep(1600);
  };

  const begin = async () => {
    if (busy || !open) return;
    setBusy(true);
    setEnded(null);
    setDead(false);
    setDealer('alive');
    const g = await startDeadlock({ amount });
    if (g) {
      setShown({ mult: 1, left: g.blanks, blanks: g.blanks, fired: 0, round: 0, kills: 0 });
      dlSfx.enter();
      dlSfx.spin();
      setSpin((x) => x + 1);
      kick(1.2);
      say(`공포탄 ${g.blanks} · 실탄 1`, 'intro', 'ROUND 1');
      await sleep(900);
    }
    setBusy(false);
  };

  const shoot = async (target: 'self' | 'dealer') => {
    const g = game.get().active.deadlock;
    if (!g || busy || g.phase !== 'turn') return;
    if (target === 'self' && g.left === 0) return;
    setBusy(true);
    setBanner(null);
    const b = g.left;
    const kills = g.kills;
    const shots0 = g.shots;
    let release = () => {};
    const res = shootDeadlock(target).then((r) => {
      if (r?.rec) release = hold(r.rec.payout, 9000, r.rec);
      return r;
    });
    // 응답을 기다리는 동안 이미 겨누기 시작
    const r = await res;
    if (!r || !alive.current) {
      setBusy(false);
      setAim(null);
      return;
    }
    let m = g.mult;
    for (const sh of r.shots) {
      await fire(sh);
      if (!alive.current) return;
      if (sh.live && sh.at === 'p') {
        setDead(true);
        dlSfx.flatline();
        say('FLATLINE', 'dead', sh.by === 'd' ? '딜러의 총알' : '스스로 당긴 방아쇠');
        break;
      }
      if (sh.live && sh.at === 'd') {
        m = m * dlKill(b);
        setDealer('down');
        dlSfx.down();
        setMult(m, true);
        setShown((s) => (s ? { ...s, kills: s.kills + 1 } : s));
        say('DEALER DOWN', 'kill', `×${dlKill(b).toFixed(2)} 획득`);
        await sleep(500);
        break;
      }
      if (sh.by === 'p' && sh.at === 'p') {
        m = m * dlSelf(b);
        setShown((s) => (s ? { ...s, left: s.left - 1 } : s));
        setMult(m, true);
        say('SURVIVED', 'live', `×${dlSelf(b).toFixed(2)}`);
      } else if (sh.by === 'p') {
        m = m * DL_MISS;
        setShown((s) => (s ? { ...s, left: s.left - 1 } : s));
        setMult(m, false);
        say('MISS', 'miss', '×0.80 · 딜러의 차례');
        await sleep(650);
      } else {
        setShown((s) => (s ? { ...s, left: s.left - 1 } : s));
        say('STILL BREATHING', 'live', '딜러가 빗나갔다');
      }
    }
    setAim(null);
    if (r.vanished && r.rec) {
      await vanish(r.rec.multiplier);
      release();
      setEnded({ kind: 'vanish', payout: r.rec.payout, mult: r.rec.multiplier, kills, shots: shots0 + r.shots.length });
    } else if (r.dead && r.rec) {
      await sleep(900);
      release();
      setBanner(null);
      setEnded({ kind: 'dead', payout: 0, mult: 0, kills, shots: shots0 + r.shots.length });
    }
    setBusy(false);
  };

  const next = async () => {
    const g = game.get().active.deadlock;
    if (!g || busy || g.phase !== 'won') return;
    setBusy(true);
    let release = () => {};
    const r = await nextDeadlock().then((x) => {
      if (x?.rec) release = hold(x.rec.payout, 9000, x.rec);
      return x;
    });
    if (r?.vanished && r.rec) {
      await vanish(r.rec.multiplier);
      release();
      setEnded({ kind: 'vanish', payout: r.rec.payout, mult: r.rec.multiplier, kills: g.kills, shots: g.shots });
    } else if (r && !r.rec) {
      setDealer('alive');
      setShown((s) => (s ? { ...s, left: r.blanks, blanks: r.blanks, fired: 0, round: s.round + 1 } : s));
      dlSfx.spin();
      dlSfx.enter();
      setSpin((x) => x + 1);
      kick(1.2);
      say(`공포탄 ${r.blanks} · 실탄 1`, 'intro', `ROUND ${g.round + 2} · 새 딜러`);
      await sleep(800);
    }
    setBusy(false);
  };

  const cashout = async () => {
    const g = game.get().active.deadlock;
    if (!g || busy || !g.shots) return;
    setBusy(true);
    let release = () => {};
    const r = await cashoutDeadlock().then((x) => {
      if (x) release = hold(x.rec.payout, 3000, x.rec);
      return x;
    });
    if (r) {
      say('WALK AWAY', 'cash', `${fmtX(r.rec.multiplier)} · +${fmtUsd(r.rec.payout)} USDT`);
      dlSfx.down();
      kick(1.4);
      glow('win');
      await sleep(500);
      release();
      setEnded({ kind: 'cash', payout: r.rec.payout, mult: r.rec.multiplier, kills: g.kills, shots: g.shots });
    }
    setBusy(false);
  };

  // ── 화면 ──
  // 연출이 끝날 때까지 패널은 쏘기 전 상태로 (결과가 버튼으로 먼저 드러나지 않게)
  if (!busy) frozen.current = active;
  const view = busy ? frozen.current : active;
  const s = shown;
  const phase = view?.phase;
  const left = s?.left ?? 0;
  const pay = view ? dlPay(s?.mult ?? view.mult) : 0;
  const canSelf = !!view && phase === 'turn' && left > 0 && !busy;
  const canDealer = !!view && phase === 'turn' && !busy;
  const canCash = !!view && view.shots > 0 && !busy;
  const capPct = Math.min(100, (Math.log10(Math.max(1, (s?.mult ?? 1) * 0.99)) / Math.log10(DL_CAP)) * 100);
  const showMult = view || busy ? (s?.mult ?? 1) * 0.99 : ended ? ended.mult : 0.99;

  const selfBtn = (
    <button className="dl-btn self" disabled={!canSelf} onClick={() => shoot('self')}>
      <b>나를 쏜다</b>
      <small>{left > 0 ? `생존 ×${dlSelf(left).toFixed(2)} · 실탄 ${Math.round(100 / (left + 1))}%` : '남은 건 실탄뿐'}</small>
    </button>
  );
  const dealerBtn = (
    <button className="dl-btn dealer" disabled={!canDealer} onClick={() => shoot('dealer')}>
      <b>딜러를 쏜다</b>
      <small>{left > 0 ? `명중 ×${dlKill(left).toFixed(2)} · 빗나감 ×0.8` : `확정 명중 ×${dlKill(0).toFixed(2)}`}</small>
    </button>
  );
  const nextBtn = (
    <button className="dl-btn next" disabled={busy} onClick={next}>
      <b>다음 판</b>
      <small>새 탄창 · 배수 {fmtX((s?.mult ?? 1) * 0.99)} 유지</small>
    </button>
  );
  const cashBtn = (
    <button className="dl-btn cash" disabled={!canCash} onClick={cashout}>
      <b>캐시아웃</b>
      <small>{canCash ? `${fmtUsd(view!.amount * pay)} USDT` : '한 발 이상 쏴야 해요'}</small>
    </button>
  );
  const startBtn = (
    <button className="dl-btn enter" disabled={busy || !open} onClick={begin}>
      <b>{open ? '테이블에 앉는다' : played && inWindow ? '오늘은 끝났다' : '잠겨 있음'}</b>
      <small>{open ? '오늘 단 한 번 · 기회는 이번 뿐' : `열리기까지 ${hms(untilOpen(now, played))}`}</small>
    </button>
  );

  const action = view ? (
    <div className="dl-actions">
      {phase === 'won' ? nextBtn : (
        <>
          {selfBtn}
          {dealerBtn}
        </>
      )}
      {cashBtn}
    </div>
  ) : (
    startBtn
  );
  const bar = view ? <div className="dl-actions row">{phase === 'won' ? (
        <>
          {nextBtn}
          {cashBtn}
        </>
      ) : (
        <>
          {selfBtn}
          {dealerBtn}
          {cashBtn}
        </>
      )}</div> : undefined;

  const total = (s?.blanks ?? 5) + 1;
  const locked = !view && !ended && !busy && !open;

  return (
    <GameLayout
      game="deadlock"
      panel={
        <BetPanel game="deadlock" amount={amount} amountText={amountText} setAmount={setAmount} locked={!!view || !open} autoable={false} action={action} bar={bar}>
          <div className="dl-rules">
            <div><b>나를 쏜다</b> 공포탄이면 배수 상승, 차례 유지</div>
            <div><b>딜러를 쏜다</b> 실탄이면 딜러 사망 → 다음 판 또는 캐시아웃. 공포탄이면 ×0.8, 딜러가 무조건 나를 쏜다</div>
            <div><b>10,000×</b> 다음 한 발이 이 선을 넘길 수 있으면 딜러가 먼저 사라지고 그대로 정산</div>
          </div>
        </BetPanel>
      }
      stage={
        <div className={'stage dl-stage' + (tension ? ' tense' : '') + (dead ? ' dead' : '') + (dealer === 'gone' ? ' gone' : '') + (locked ? ' locked' : '')} style={{ ['--danger' as string]: danger }}>
          <div className="dl-rays" />
          <div className="dl-grid" />
          <div className="dl-vig" />
          <div className="dl-scan" />
          {locked ? (
            <div className="dl-lock">
              <div className="dl-title">DEADLOCK</div>
              <div className="dl-lock-sub">{played && inWindow ? '오늘 밤의 테이블은 끝났다' : `매일 새벽 ${DL_FROM}:00 – ${DL_TO}:00 (KST) · 하루 한 번`}</div>
              <div className="dl-count">{hms(untilOpen(now, played))}</div>
              <div className="dl-lock-foot">리볼버 한 자루 · 실탄 한 발 · {DL_CAP.toLocaleString('en-US')}× 의 선</div>
            </div>
          ) : (
            <>
              <div className="dl-hud">
                <span className="dl-tag">ROUND {(s?.round ?? 0) + 1}</span>
                <span className="dl-tag kill">KILL {s?.kills ?? 0}</span>
                <span className="dl-tag">{s ? `공포탄 ${left} · 실탄 1` : '공포탄 4–6 · 실탄 1'}</span>
              </div>
              <Dealer state={dealer} aimed={aim === 'dealer'} firing={aim === 'enemy'} />
              <div className={'dl-mult' + (bump.up ? ' up' : ' down')} key={bump.n}>
                {fmtX(showMult)}
              </div>
              <div className="dl-cap">
                <div className="dl-cap-bar" style={{ width: capPct + '%' }} />
                <span>{dealer === 'gone' ? 'DEALER VANISHED' : `${DL_CAP.toLocaleString('en-US')}× 앞에서 딜러가 사라진다`}</span>
              </div>
              <Cylinder total={total} fired={s?.fired ?? 0} spin={spin} />
              <div className="dl-shells">
                {Array.from({ length: total }, (_, i) => (
                  <i key={i} className={i < (s?.fired ?? 0) ? 'spent' : ''} />
                ))}
              </div>
              <Barrel aim={aim} tense={tension} />
            </>
          )}
          {fx.k && <div key={fx.n} className={'dl-flash ' + fx.k} />}
          {fx.k === 'bang' && <div key={'r' + fx.n} className="dl-ring" />}
          {dead && <Cracks />}
          {edge && createPortal(<div key={edge.n} className={'dl-edge ' + edge.k} />, document.body)}
          {tension && createPortal(<div className={'dl-edge tense' + (aim === 'dealer' ? ' soft' : '')} />, document.body)}
          {banner && (
            <div key={banner.n} className={'dl-banner ' + banner.cls}>
              <b>{banner.text}</b>
              {banner.sub && <span>{banner.sub}</span>}
            </div>
          )}
          {ended && !busy && (
            <div className={'dl-end ' + ended.kind}>
              <b>{ended.kind === 'dead' ? 'GAME OVER' : fmtX(ended.mult)}</b>
              <span>
                {ended.kind === 'dead' ? `${ended.kills}킬 · ${ended.shots}발 · 내일 새벽에 다시` : `+${fmtUsd(ended.payout)} USDT · ${ended.kills}킬 · ${ended.shots}발`}
              </span>
              <small>오늘의 DEADLOCK 은 끝났다 · 다음 테이블 {hms(untilOpen(now, true))}</small>
            </div>
          )}
        </div>
      }
      info={
        <p className="muted">
          판마다 공포탄 4·5·6발 중 하나와 실탄 1발이 들어가요. 나를 쏴서 살아남으면 배수가 (공포탄+1)/공포탄 배, 딜러를 쏴서 맞히면 남은 공포탄 수에 따른 큰 배수, 빗나가면
          ×0.8 이 되고 딜러가 곧바로 나를 쏴요. 모든 선택이 공정한 내기라 어디서 멈춰도 RTP 는 99% (캐시아웃 때 한 번 적용). 화면 배수는 99% 를 반영한 값이에요. 다음
          한 발로 지급 배수가 10,000× 를 넘을 수 있게 되면, 쏘기 전에 딜러가 사라지고 그때 배수로 정산돼요 (그래서 어떤 전략이든 99%).
        </p>
      }
    />
  );
}

/** 가면 쓴 딜러 실루엣 */
function Dealer({ state, aimed, firing }: { state: 'alive' | 'down' | 'gone'; aimed: boolean; firing: boolean }) {
  return (
    <div className={'dl-dealer ' + state + (aimed ? ' aimed' : '') + (firing ? ' firing' : '')}>
      <svg viewBox="-60 -50 120 110">
        <defs>
          <radialGradient id="dl-eye" r="0.5">
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.35" stopColor="#ff2a45" />
            <stop offset="1" stopColor="#ff2a45" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="dl-mask" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e8ebf0" />
            <stop offset="1" stopColor="#7b808a" />
          </linearGradient>
        </defs>
        <path d="M-58 60c4-30 22-44 58-44s54 14 58 44z" fill="#0a0a0d" stroke="#ff1f3d" strokeOpacity=".5" />
        <path d="M-34 6c-6-30 8-52 34-52s40 22 34 52c-4 18-18 26-34 26s-30-8-34-26z" fill="#0a0a0d" stroke="#ff1f3d" strokeOpacity=".6" />
        <path d="M-22 -14c0-14 10-22 22-22s22 8 22 22c0 18-8 30-22 30s-22-12-22-30z" fill="url(#dl-mask)" />
        <path d="M-16 -10l10 4-10 4zM16 -10l-10 4 10 4z" fill="#111" />
        <circle cx="-10" cy="-6" r="9" fill="url(#dl-eye)" className="dl-eye" />
        <circle cx="10" cy="-6" r="9" fill="url(#dl-eye)" className="dl-eye" />
        <path d="M-8 8h16M-6 12h12" stroke="#222" strokeWidth="2" />
        <path d="M-5 5v10M0 5v10M5 5v10" stroke="#222" strokeWidth="1.2" />
      </svg>
      {aimed && <div className="dl-reticle" />}
      {state === 'down' && <div className="dl-stamp">ELIMINATED</div>}
    </div>
  );
}

/** 실린더: 약실 수만큼 구멍, 쏜 칸은 비어 보인다 */
function Cylinder({ total, fired, spin }: { total: number; fired: number; spin: number }) {
  const rot = -(360 / total) * fired + spin * 720;
  return (
    <div className="dl-cyl">
      <svg viewBox="-50 -50 100 100" style={{ transform: `rotate(${rot}deg)` }}>
        <circle r="46" fill="#15161b" stroke="#c9ced8" strokeWidth="3" />
        <circle r="46" fill="none" stroke="#ff1f3d" strokeWidth="1" opacity=".6" transform="scale(.9)" />
        {Array.from({ length: total }, (_, i) => {
          const a = (i * 2 * Math.PI) / total - Math.PI / 2;
          const spent = i < fired;
          return (
            <g key={i} transform={`translate(${Math.cos(a) * 28} ${Math.sin(a) * 28})`}>
              <circle r="11" fill={spent ? '#050507' : '#2a2c33'} stroke={spent ? '#3a3d45' : '#8d929c'} strokeWidth="2" />
              {!spent && <circle r="6" fill="#b88a2a" stroke="#ffd257" strokeWidth="1" />}
            </g>
          );
        })}
        <circle r="7" fill="#c9ced8" />
      </svg>
    </div>
  );
}

/** 총구: 나를 겨눌 때는 화면을 덮는 총구, 딜러를 겨눌 때는 위로 */
function Barrel({ aim, tense }: { aim: Aim; tense: boolean }) {
  if (!aim) return null;
  const atMe = aim === 'self' || aim === 'enemy';
  return (
    <div className={'dl-barrel ' + (atMe ? 'me' : 'up') + (tense ? ' tense' : '')}>
      {atMe ? (
        <svg viewBox="-100 -100 200 200">
          <defs>
            <radialGradient id="dl-bore" r="0.5">
              <stop offset="0" stopColor="#000" />
              <stop offset="0.7" stopColor="#050506" />
              <stop offset="1" stopColor="#2a2c33" />
            </radialGradient>
            <radialGradient id="dl-steel" r="0.5">
              <stop offset="0.4" stopColor="#1a1b21" />
              <stop offset="0.9" stopColor="#3b3e47" />
              <stop offset="1" stopColor="#0d0e12" />
            </radialGradient>
          </defs>
          <circle r="96" fill="url(#dl-steel)" stroke="#d6dae2" strokeWidth="6" />
          <circle r="80" fill="none" stroke="#5c616c" strokeWidth="2" />
          <circle r="46" fill="none" stroke="#e9ecf2" strokeWidth="3" opacity=".6" />
          <circle r="40" fill="url(#dl-bore)" stroke="#9aa0ab" strokeWidth="5" />
          {Array.from({ length: 6 }, (_, i) => (
            <path key={i} d="M0-38Q9-20 0 0" stroke="#3a3d45" strokeWidth="2" fill="none" transform={`rotate(${i * 60})`} />
          ))}
          <circle r="40" fill="none" stroke="#ff1f3d" strokeWidth="2" opacity=".7" className="dl-muzzle-glow" />
        </svg>
      ) : (
        <svg viewBox="-30 -100 60 160">
          <defs>
            <linearGradient id="dl-chrome" x1="0" x2="1">
              <stop offset="0" stopColor="#7d838f" />
              <stop offset="0.45" stopColor="#f4f6fa" />
              <stop offset="1" stopColor="#5d626d" />
            </linearGradient>
          </defs>
          <rect x="-7" y="-96" width="14" height="80" rx="3" fill="url(#dl-chrome)" stroke="#3a3d45" />
          <rect x="-3" y="-100" width="6" height="6" fill="#000" />
          <rect x="-16" y="-24" width="32" height="34" rx="8" fill="url(#dl-chrome)" stroke="#3a3d45" />
          <path d="M-10-18v22M0-18v22M10-18v22" stroke="#3a3d45" strokeWidth="2" />
          <path d="M-12 10l-6 46h20l4-46z" fill="#2a1a12" stroke="#000" />
          <path d="M-8 18l-3 30" stroke="#5a3a22" strokeWidth="2" />
        </svg>
      )}
    </div>
  );
}

function Cracks() {
  return (
    <svg className="dl-cracks" viewBox="0 0 400 300" preserveAspectRatio="none">
      <g stroke="#fff" strokeWidth="1.4" fill="none" opacity=".85">
        <path d="M200 140l-40-60-30-80M200 140l70-40 90-30M200 140l-90 30-110 10M200 140l30 80 10 80M200 140l-30 70-60 90M200 140l90 60 110 30" />
        <path d="M160 80l-50 10M270 100l20 50M110 170l-20 60M230 220l50 10M170 210l-60-20" strokeWidth=".8" />
        <circle cx="200" cy="140" r="14" />
        <circle cx="200" cy="140" r="34" strokeWidth=".6" />
      </g>
    </svg>
  );
}
