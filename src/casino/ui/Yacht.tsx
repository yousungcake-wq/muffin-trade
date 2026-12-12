import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BetPanel, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { rollYacht, scoreYacht, startYacht } from '../play';
import { hold as holdPayout } from '../reveal';
import {
  YACHT_BONUS,
  YACHT_BONUS_AT,
  YACHT_CATS,
  YACHT_HINT,
  YACHT_LABEL,
  YACHT_PAY,
  YACHT_ROLLS,
  yachtCounts,
  yachtMultiplier,
  yachtNextTier,
  yachtScore,
  yachtTotals,
  type YachtCard,
  type YachtCat,
} from '../yacht';
import { adviseYacht, loadYachtHints } from '../yachtHint';
import { useGame } from '../../ui';
import type { BetRecord } from '../../engine/types';
import { fmtUsd } from '../../lib/format';
import { noise, sfx, tone } from '../../fx/sound';
import { confetti, popText, shockwave, sparks, vibrate } from '../../fx/fx';
import { fxSettings } from '../../fx/settings';

const F5 = [false, false, false, false, false];
const EMPTY: YachtCard = YACHT_CATS.map(() => null);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const fmtX = (m: number) => (m >= 10 ? m.toFixed(0) : m < 1 && m > 0 ? m.toFixed(2).replace(/0$/, '') : String(m)) + '×';

// ── 주사위 (3D 정육면체) ─────────────────────────────────────
// 면 배치: 앞 1 · 뒤 6 · 오른쪽 2 · 왼쪽 5 · 위 3 · 아래 4 (마주 보는 면의 합 7)
const FACE: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] };
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[27, 27], [73, 73]],
  3: [[25, 25], [50, 50], [75, 75]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};
const SIDES: [number, string][] = [
  [1, 'translateZ(var(--h))'],
  [6, 'rotateY(180deg) translateZ(var(--h))'],
  [2, 'rotateY(90deg) translateZ(var(--h))'],
  [5, 'rotateY(-90deg) translateZ(var(--h))'],
  [3, 'rotateX(90deg) translateZ(var(--h))'],
  [4, 'rotateX(-90deg) translateZ(var(--h))'],
];

interface Rot {
  x: number;
  y: number;
  z: number;
}
const restOf = (f: number, z = 0): Rot => ({ x: FACE[f][0], y: FACE[f][1], z });

/** base 와 같은 방향이면서 from 에서 turns 바퀴 이상 떨어진 각도 (방향은 dir) */
function spinTo(from: number, base: number, turns: number, dir: 1 | -1) {
  if (dir > 0) return base + 360 * Math.ceil((from + 360 * turns - base) / 360);
  return base + 360 * Math.floor((from - 360 * turns - base) / 360);
}

/** 굴림 시간 (빠른 굴림이면 절반) */
const timing = (fast: boolean) => (fast ? { dur: 480, gap: 35 } : { dur: 900, gap: 70 });

// ── 소리 ─────────────────────────────────────────────────────
const yfx = {
  /** 컵 안에서 달그락 */
  rattle() {
    for (let i = 0; i < 5; i++) noise(0.03, { vol: 0.1, freq: rnd(2500, 4200), q: 3, delay: i * 0.045 + rnd(0, 0.02) });
  },
  /** 주사위가 판에 떨어지는 소리 */
  clack(i: number) {
    noise(0.035, { vol: 0.18, freq: 1800 + i * 160, q: 2.5 });
    tone(rnd(180, 230), 0.07, { type: 'sine', vol: 0.18, slide: 120 });
  },
  hold(on: boolean) {
    tone(on ? 880 : 620, 0.05, { type: 'triangle', vol: 0.12, slide: on ? 1100 : 500 });
  },
  write(points: number) {
    if (points > 0) sfx.step(Math.min(8, Math.round(points / 6)));
    else tone(240, 0.12, { type: 'sine', vol: 0.12, slide: 170 });
  },
};

function Die({ face, rot, held, lift, hint, rolling, idx, onClick, disabled, hopRef, jx }: {
  face: number;
  rot: Rot;
  held: boolean;
  lift: boolean;
  hint: boolean;
  rolling: boolean;
  idx: number;
  onClick: () => void;
  disabled: boolean;
  hopRef: (el: HTMLDivElement | null) => void;
  jx: number;
}) {
  return (
    <button
      type="button"
      className={'yd-slot' + (held ? ' held' : '') + (lift && !held ? ' lift' : '') + (hint ? ' hint' : '') + (rolling ? ' rolling' : '')}
      style={{ '--jx': jx + 'px' } as CSSProperties}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={held}
      aria-label={`주사위 ${idx + 1}: ${face}${held ? ' (잡음)' : ''}`}
    >
      <span className="yd-shadow" />
      <div className="yd-hop" ref={hopRef}>
        <div className="yd-cube" style={{ transform: `rotateZ(${rot.z}deg) rotateX(${rot.x}deg) rotateY(${rot.y}deg)` }}>
          <div className="yd-core" />
          <div className="yd-core cx" />
          <div className="yd-core cy" />
          {SIDES.map(([n, t]) => (
            <div key={'in' + n} className="yd-in" style={{ transform: t.replace('var(--h)', 'var(--hi)') }} />
          ))}
          {SIDES.map(([n, t]) => (
            <div key={n} className={'yd-face f' + n} style={{ transform: t }}>
              {PIPS[n].map(([x, y], i) => (
                <i key={i} style={{ left: x + '%', top: y + '%' }} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <span className="yd-key">{idx + 1}</span>
      <span className="yd-lock">
        <svg viewBox="0 0 16 16" width="10" height="10">
          <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
          <path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.8" fill="none" />
        </svg>
        KEEP
      </span>
    </button>
  );
}

/** 점수판의 작은 주사위 아이콘 */
function MiniDie({ n }: { n: number }) {
  return (
    <svg viewBox="0 0 20 20" className="yt-mini" aria-hidden>
      <rect x="1.5" y="1.5" width="17" height="17" rx="4.5" />
      {PIPS[n].map(([x, y], i) => (
        <circle key={i} cx={2 + (x / 100) * 16} cy={2 + (y / 100) * 16} r={n === 1 ? 2.4 : 1.7} />
      ))}
    </svg>
  );
}

const LOWER_ICON: Partial<Record<YachtCat, string>> = { choice: 'Σ', four: '4×', full: '3+2', small: '▸4', large: '▸5', yacht: '★' };

type Ended = { card: YachtCard; rec: BetRecord };

function useLocalFlag(key: string, init = false) {
  const [v, setV] = useState(() => {
    const s = localStorage.getItem(key);
    return s === null ? init : s === '1';
  });
  useEffect(() => localStorage.setItem(key, v ? '1' : '0'), [key, v]);
  return [v, setV] as const;
}

export function YachtGame() {
  const [amount, amountText, setAmount] = useBetAmount('yacht');
  const active = useGame((g) => g.active.yacht);
  const balance = useGame((g) => g.balance);

  const [shown, setShown] = useState<number[]>(() => active?.faces ?? [6, 3, 5, 1, 4]);
  const [rots, setRots] = useState<Rot[]>(() => shown.map((f) => restOf(f, rnd(-10, 10))));
  const [jit, setJit] = useState<number[]>([0, 0, 0, 0, 0]);
  const [held, setHeld] = useState<boolean[]>(() => active?.held ?? F5);
  const [flying, setFlying] = useState<boolean[]>(F5);
  const [lift, setLift] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [sel, setSel] = useState<YachtCat | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [showEnd, setShowEnd] = useState(false);
  const [filled, setFilled] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ text: string; cls: string; key: number } | null>(null);
  const [hintOn, setHintOn] = useLocalFlag('muffin-trade:yacht:hint');
  const [fast, setFast] = useLocalFlag('muffin-trade:yacht:fast');
  const [V, setV] = useState<Float32Array | null>(null);
  const hops = useRef<(HTMLDivElement | null)[]>([]);
  const cells = useRef<(HTMLButtonElement | null)[]>([]);
  const trayRef = useRef<HTMLDivElement | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const anim = flying.some(Boolean);
  const card = active?.card ?? ended?.card ?? EMPTY;
  const t = yachtTotals(card);
  const mult = yachtMultiplier(t.total);
  const next = yachtNextTier(t.total);
  const rollsLeft = active ? YACHT_ROLLS - active.roll : 0;
  const canAct = !!active && !busy && !anim;

  // 새로고침 · 다른 기기에서 이어 할 때: 서버 상태에 맞춘다 (애니메이션 중이 아닐 때만)
  const facesKey = active ? active.faces.join('') + ':' + active.turn + ':' + active.roll : '';
  useEffect(() => {
    if (!active || busyRef.current) return;
    if (active.faces.join('') !== shown.join('')) {
      setShown(active.faces);
      setRots(active.faces.map((f) => restOf(f, rnd(-10, 10))));
    }
    setHeld(active.held.map(Boolean));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facesKey]);

  // 추천 표 (켰을 때만 불러온다)
  useEffect(() => {
    if (hintOn && !V) void loadYachtHints().then((v) => alive.current && setV(v));
  }, [hintOn, V]);
  const advice = useMemo(() => {
    if (!hintOn || !V || !active || busy || anim) return null;
    return adviseYacht(V, active.card, shown, active.roll);
  }, [hintOn, V, active, busy, anim, shown]);

  const lock = (on: boolean) => {
    busyRef.current = on;
    setBusy(on);
  };

  /** 굴린 주사위가 판에 떨어질 때까지 (which: 굴리는 주사위) */
  const land = async (faces: number[], which: boolean[]) => {
    const { dur, gap } = timing(fast || fxSettings.get().lite);
    const order = which.map((w, i) => (w ? i : -1)).filter((i) => i >= 0);
    setJit((j) => j.map((x, i) => (which[i] ? Math.round(rnd(-7, 7)) : x)));
    setRots((rs) =>
      rs.map((r, i) => {
        if (!which[i]) return r;
        const [bx, by] = FACE[faces[i]];
        const dx = Math.random() < 0.5 ? 1 : -1;
        const dy = Math.random() < 0.5 ? 1 : -1;
        return { x: spinTo(r.x, bx, fast ? 1 : 2, dx), y: spinTo(r.y, by, fast ? 1 : 1 + Math.round(Math.random()), dy), z: rnd(-12, 12) };
      }),
    );
    setFlying(which);
    order.forEach((i, k) => {
      const el = hops.current[i];
      const delay = k * gap;
      el?.animate(
        [
          { transform: 'translateY(0) scale(1)', easing: 'cubic-bezier(.2,.8,.4,1)' },
          { transform: 'translateY(-46%) scale(1.08)', offset: 0.32, easing: 'cubic-bezier(.6,0,.9,.5)' },
          { transform: 'translateY(0) scale(1)', offset: 0.62, easing: 'cubic-bezier(.2,.8,.4,1)' },
          { transform: 'translateY(-9%) scale(1.02)', offset: 0.78, easing: 'cubic-bezier(.6,0,.9,.5)' },
          { transform: 'translateY(0) scale(1)' },
        ],
        { duration: dur, delay, fill: 'none' },
      );
      setTimeout(() => alive.current && yfx.clack(k), delay + dur * 0.62);
    });
    await sleep(dur + Math.max(0, order.length - 1) * gap + 40);
    if (!alive.current) return;
    setShown(faces);
    setFlying(F5);
    vibrate(12);
    callout(faces);
  };

  /** 떨어진 주사위가 아직 안 적은 좋은 족보면 크게 알려 준다 */
  const callout = (faces: number[]) => {
    const g = activeRef.current;
    if (!g) return;
    const open = (c: YachtCat) => g.card[YACHT_CATS.indexOf(c)] === null;
    const c = yachtCounts(faces);
    const max = Math.max(...c);
    const show = (text: string, cls: string) => setBanner({ text, cls, key: Date.now() });
    if (max === 5) {
      show('YACHT!', 'mega');
      sfx.fanfare(true);
      confetti(70, ['#ffd84a', '#a6e43c', '#ffffff', '#7fd3ff']);
      shockwave('#ffd84a', 1.4);
      vibrate([30, 40, 80]);
      return;
    }
    if (yachtScore('large', faces) && open('large')) return show('라지 스트레이트', 'big'), sfx.win(3), sparks(trayRef.current, 26);
    if (yachtScore('small', faces) && open('small')) return show('스몰 스트레이트', ''), sfx.win(1);
    if (yachtScore('full', faces) && open('full')) return show('풀 하우스', ''), sfx.win(2), sparks(trayRef.current, 16);
    if (max === 4 && open('four')) return show('포 카인드', ''), sfx.win(2), sparks(trayRef.current, 16);
  };
  const activeRef = useRef(active);
  activeRef.current = active;

  const start = async () => {
    if (busyRef.current || active) return;
    setEnded(null);
    setShowEnd(false);
    setSel(null);
    setBanner(null);
    lock(true);
    setHeld(F5);
    setLift(true);
    yfx.rattle();
    const r = await startYacht(amount);
    setLift(false);
    if (!r || !alive.current) return lock(false);
    await land(r.round.faces, [true, true, true, true, true]);
    lock(false);
  };

  const roll = async () => {
    const g = activeRef.current;
    if (!g || busyRef.current || g.roll >= YACHT_ROLLS || held.every(Boolean)) return;
    lock(true);
    setSel(null);
    setBanner(null);
    setLift(true);
    yfx.rattle();
    const which = held.map((h) => !h);
    const r = await rollYacht(held);
    setLift(false);
    if (!r || !alive.current) return lock(false);
    await land(r.round.faces, which);
    lock(false);
  };

  const write = async (cat: YachtCat) => {
    const g = activeRef.current;
    const i = YACHT_CATS.indexOf(cat);
    if (!g || busyRef.current || g.card[i] !== null) return;
    lock(true);
    setSel(null);
    setBanner(null);
    const upBefore = yachtTotals(g.card).upper;
    const r = await scoreYacht(cat);
    if (!r || !alive.current) return lock(false);
    setFilled(i);
    setTimeout(() => alive.current && setFilled(null), 900);
    yfx.write(r.points);
    popText(cells.current[i], r.points ? `+${r.points}` : '0', r.points >= 25 ? 'gold' : '');
    if (r.points >= 25) sparks(cells.current[i], 14);
    const c2 = r.card ?? r.round?.card ?? g.card;
    if (upBefore < YACHT_BONUS_AT && yachtTotals(c2).upper >= YACHT_BONUS_AT) {
      setTimeout(() => {
        if (!alive.current) return;
        setBanner({ text: `보너스 +${YACHT_BONUS}`, cls: 'bonus', key: Date.now() });
        sfx.tierUp(2);
        sparks(cells.current[5], 24);
      }, 250);
    }
    if (r.rec) {
      // 마지막 칸: 결과 화면이 뜰 때까지 잔고 · 승리 연출을 미룬다
      const release = holdPayout(r.rec.payout, 9000, r.rec);
      setEnded({ card: c2, rec: r.rec });
      setHeld(F5);
      await sleep(650);
      if (!alive.current) return release();
      setShowEnd(true);
      await sleep(1500);
      release();
      lock(false);
      return;
    }
    await sleep(fast ? 220 : 420);
    if (!alive.current) return;
    setHeld(F5);
    await land(r.round!.faces, [true, true, true, true, true]);
    lock(false);
  };

  const toggle = (i: number) => {
    const g = activeRef.current;
    if (!g || busyRef.current || anim || g.roll >= YACHT_ROLLS) return;
    setHeld((h) => {
      const n = [...h];
      n[i] = !n[i];
      yfx.hold(n[i]);
      vibrate(8);
      return n;
    });
  };

  const pick = (cat: YachtCat) => {
    const g = activeRef.current;
    if (!g || busyRef.current || anim || g.card[YACHT_CATS.indexOf(cat)] !== null) return;
    if (sel === cat) return void write(cat);
    setSel(cat);
    sfx.tick(2);
  };

  // 키보드: 스페이스 굴리기/시작 · 1–5 잡기 · 엔터 적기
  const keys = useRef<(e: KeyboardEvent) => void>();
  keys.current = (e) => {
    const tg = e.target as HTMLElement;
    if (tg.closest('input, select, textarea')) return;
    if (e.code === 'Space') {
      if (tg.closest('button, a')) return;
      e.preventDefault();
      if (active) void roll();
      else void start();
    } else if (/^Digit[1-5]$/.test(e.code) || /^Numpad[1-5]$/.test(e.code)) {
      toggle(Number(e.code.slice(-1)) - 1);
    } else if (e.code === 'Enter' && sel) {
      e.preventDefault();
      void write(sel);
    } else if (e.code === 'Escape') setSel(null);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => !e.repeat && keys.current?.(e);
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  const preview = (cat: YachtCat) => (active && !anim && !busy ? yachtScore(cat, shown) : null);
  const selPts = sel ? yachtScore(sel, shown) : 0;

  const rollBtn = (
    <button className={'yt-roll ' + (sel || rollsLeft === 0 ? 'btn-ghost' : 'btn-bet')} disabled={!canAct || rollsLeft === 0 || held.every(Boolean)} onClick={roll}>
      <span>{rollsLeft === 0 ? '굴림 끝' : held.some(Boolean) ? '나머지 굴리기' : '굴리기'}</span>
      <span className="yt-pips" aria-label={`남은 굴림 ${rollsLeft}`}>
        {[0, 1].map((k) => (
          <i key={k} className={k < rollsLeft ? 'on' : ''} />
        ))}
      </span>
    </button>
  );
  const writeBtn = (
    <button className={'yt-write ' + (sel || rollsLeft === 0 ? 'btn-bet' : 'btn-ghost')} disabled={!canAct || !sel} onClick={() => sel && write(sel)}>
      {sel ? (
        <>
          <span>{YACHT_LABEL[sel]}</span>
          <b>+{selPts}</b>
        </>
      ) : (
        <span>족보를 골라 주세요</span>
      )}
    </button>
  );
  const acts = (
    <div className="yt-acts">
      {rollBtn}
      {writeBtn}
    </div>
  );
  const startBtn = (
    <button className="btn-bet" disabled={busy || !!active} onClick={start}>
      {busy ? '…' : '게임 시작'}
    </button>
  );

  const hintText = (() => {
    if (!active) return ended ? null : '베팅하면 첫 주사위를 바로 굴려요. 12턴 동안 족보 12칸을 채워 점수를 모아요.';
    if (anim || busy) return null;
    if (hintOn && advice) {
      if (advice.hold) {
        const n = advice.hold.filter(Boolean).length;
        return n ? `추천 · ${n}개 잡고 다시 굴리기` : '추천 · 전부 다시 굴리기';
      }
      return `추천 · ${YACHT_LABEL[advice.cat]}에 적기 (+${yachtScore(advice.cat, shown)})`;
    }
    if (hintOn && !V) return '추천 불러오는 중…';
    if (sel) return `${YACHT_LABEL[sel]}: ${YACHT_HINT[sel]} · 한 번 더 누르면 적어요`;
    if (rollsLeft === 0) return '굴림을 다 썼어요. 점수를 적을 족보를 골라 주세요.';
    if (active.roll === 1 && active.turn === 0) return '주사위를 눌러 잡아 두고, 나머지를 다시 굴려요. 마음에 들면 바로 족보를 골라 적어도 돼요.';
    return null;
  })();

  const upperLeft = useMemo(() => {
    // 남은 위쪽 칸을 전부 5개로 채워도 63 에 못 닿으면 보너스는 불가
    let best = t.upper;
    card.slice(0, 6).forEach((v, i) => {
      if (v === null) best += 5 * (i + 1);
    });
    return best;
  }, [card, t.upper]);
  const bonusState = t.bonus ? 'done' : upperLeft < YACHT_BONUS_AT ? 'gone' : '';

  const row = (cat: YachtCat, i: number) => {
    const v = card[i];
    const pv = v === null ? preview(cat) : null;
    const isSel = sel === cat;
    const rec = !!advice && !advice.hold && advice.cat === cat && v === null;
    return (
      <button
        key={cat}
        ref={(el) => (cells.current[i] = el)}
        type="button"
        className={'yt-row' + (v !== null ? ' done' : '') + (isSel ? ' sel' : '') + (rec ? ' rec' : '') + (filled === i ? ' flash' : '') + (pv === 0 ? ' zero' : '') + (pv ? ' can' : '')}
        disabled={!active || v !== null || busy || anim}
        onClick={() => pick(cat)}
        title={YACHT_HINT[cat]}
      >
        <span className="yt-ic">{i < 6 ? <MiniDie n={i + 1} /> : <em>{LOWER_ICON[cat]}</em>}</span>
        <span className="yt-name">{YACHT_LABEL[cat]}</span>
        <span className="yt-val">{v !== null ? v : pv !== null ? pv : ''}</span>
      </button>
    );
  };

  const endMult = ended ? ended.rec.multiplier : 0;
  const endTotal = ended ? yachtTotals(ended.card).total : 0;

  return (
    <GameLayout
      game="yacht"
      rtp={98.9}
      panel={
        <BetPanel game="yacht" amount={amount} amountText={amountText} setAmount={setAmount} locked={!!active || busy} action={active ? acts : startBtn} bar={active ? acts : undefined} autoable={false}>
          <div className="yt-paytable">
            <div className="field-label">
              배당표 <span className="muted">최종 점수</span>
            </div>
            <div className="yt-pt-grid">
              {YACHT_PAY.map(([at, x]) => (
                <div key={at} className={'yt-pt' + (t.total >= at ? ' got' : '') + (next?.at === at ? ' next' : '')}>
                  <span>{at}+</span>
                  <b>{fmtX(x)}</b>
                  <small>{fmtUsd(amount * x)}</small>
                </div>
              ))}
            </div>
          </div>
        </BetPanel>
      }
      stage={
        <div className={'stage yt-stage' + (active ? ' playing' : '') + (fast || fxSettings.get().lite ? ' fast' : '')}>
          {!active && <RecentStrip game="yacht" />}
          <div className="yt-main">
            <div className="yt-top">
              <div className="yt-stat">
                <small>턴</small>
                <b>
                  {active ? active.turn + 1 : ended ? 12 : 0}
                  <i>/12</i>
                </b>
              </div>
              <div className="yt-stat score">
                <small>점수</small>
                <b key={t.total} className="bump">
                  {t.total}
                </b>
              </div>
              <div className={'yt-stat mult' + (mult >= 3 ? ' hot' : mult >= 1 ? ' up' : mult > 0 ? ' some' : '')}>
                <small>확정 배당</small>
                <b key={mult} className="bump">
                  {fmtX(mult)}
                </b>
              </div>
            </div>
            <Ladder total={t.total} />
            <div className={'yt-tray' + (lift ? ' lifting' : '')} ref={trayRef}>
              <div className="yt-shelf">
                <span>KEEP</span>
              </div>
              <div className="yt-dice">
                {shown.map((f, i) => (
                  <Die
                    key={i}
                    idx={i}
                    face={f}
                    rot={rots[i]}
                    held={!!active && held[i]}
                    lift={lift}
                    rolling={flying[i]}
                    hint={!!advice?.hold && advice.hold[i] !== held[i]}
                    jx={jit[i]}
                    hopRef={(el) => (hops.current[i] = el)}
                    disabled={!canAct || rollsLeft === 0}
                    onClick={() => toggle(i)}
                  />
                ))}
              </div>
              <div className="yt-rolls">
                {active ? (
                  <>
                    {Array.from({ length: YACHT_ROLLS }, (_, k) => (
                      <i key={k} className={k < active.roll ? 'used' : ''} />
                    ))}
                    <span>{rollsLeft ? `${rollsLeft}번 더 굴릴 수 있어요` : '족보를 골라 적어요'}</span>
                  </>
                ) : (
                  <span>{ended ? '게임 끝' : '대기 중'}</span>
                )}
              </div>
              {banner && (
                <div key={banner.key} className={'yt-banner ' + banner.cls} onAnimationEnd={() => setBanner(null)}>
                  {banner.text}
                </div>
              )}
            </div>
            <div className="yt-tip">
              <span className="yt-tip-text">{hintText}</span>
            </div>
          </div>
          <div className="yt-card">
            <div className="yt-sec">
              <div className="yt-sec-h">
                <span>위쪽</span>
                <span className={'yt-bonus ' + bonusState}>
                  {bonusState === 'done' ? `보너스 +${YACHT_BONUS}` : bonusState === 'gone' ? '보너스 불가' : `보너스 ${t.upper}/${YACHT_BONUS_AT}`}
                </span>
              </div>
              <div className="yt-bonus-bar">
                <i style={{ width: Math.min(100, (t.upper / YACHT_BONUS_AT) * 100) + '%' }} className={bonusState} />
              </div>
              {YACHT_CATS.slice(0, 6).map((c, i) => row(c, i))}
            </div>
            <div className="yt-sec">
              <div className="yt-sec-h">
                <span>아래쪽</span>
                <span className="muted">{t.lower}점</span>
              </div>
              <div className="yt-bonus-bar ghost" />
              {YACHT_CATS.slice(6).map((c, i) => row(c, i + 6))}
            </div>
            <div className="yt-total">
              <span>합계</span>
              <span className="muted">
                위 {t.upper}
                {t.bonus ? ` + ${t.bonus}` : ''} · 아래 {t.lower}
              </span>
              <b>{t.total}</b>
            </div>
            <div className="yt-toggles">
              <label className={'yt-tg' + (hintOn ? ' on' : '')}>
                <input type="checkbox" checked={hintOn} onChange={(e) => setHintOn(e.target.checked)} />
                추천
              </label>
              <label className={'yt-tg' + (fast ? ' on' : '')}>
                <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />
                빠르게
              </label>
            </div>
          </div>
          {ended && showEnd && (
            <div className={'yt-end' + (endMult > 1 ? ' win' : endMult > 0 ? ' part' : ' lose')}>
              <div className="yt-end-card">
                <small>최종 점수</small>
                <CountTo n={endTotal} />
                <div className="yt-end-mult">{endMult > 0 ? fmtX(endMult) : '배당 없음'}</div>
                <div className="yt-end-pay">{endMult > 0 ? `${fmtUsd(ended.rec.payout)} USDT` : `${YACHT_PAY[0][0]}점부터 배당이 있어요`}</div>
                <div className="yt-end-tags">
                  {yachtTotals(ended.card).bonus > 0 && <span>보너스 +{YACHT_BONUS}</span>}
                  {(ended.card[11] ?? 0) > 0 && <span>요트</span>}
                  {(ended.card[10] ?? 0) > 0 && <span>L. 스트레이트</span>}
                </div>
                <div className="yt-end-btns">
                  <button className="btn-ghost" onClick={() => setShowEnd(false)}>
                    점수판 보기
                  </button>
                  <button className="btn-bet" disabled={busy || balance < amount} onClick={start}>
                    다시 하기 · {fmtUsd(amount)}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      }
      info={
        <div className="muted yt-info">
          <p>
            한 판은 12턴이에요. 턴마다 주사위 5개를 최대 3번 굴리고(누른 주사위는 잡아 둬요), 빈 족보 하나를 골라 점수를 적어요. 12칸을 다 채운 최종 점수 구간에 따라 배당을 받고, 점수는 내려가지 않으니 지금 점수의
            배당은 이미 확정이에요.
          </p>
          <p>
            위쪽(에이스–식스)은 그 눈의 합, 위쪽 합 {YACHT_BONUS_AT} 이상이면 보너스 +{YACHT_BONUS}. 초이스는 5개 합, 포 카인드(같은 눈 4개)와 풀 하우스(3개 + 2개, 요트도 인정)는 5개 합, 스몰 스트레이트(연속 4개) 15, 라지 스트레이트(연속
            5개) 30, 요트(5개 모두 같음) 50.
          </p>
          <p>
            RTP 98.9%는 배당을 최대로 하는 완전 최적 전략일 때의 값이에요 (점수만 최대로 하면 95.9%). &lsquo;추천&rsquo;은 기대 점수를 최대로 하는 수를 보여 줘요. 키보드: 스페이스 굴리기 · 1–5 잡기 · 엔터 적기.
          </p>
        </div>
      }
    />
  );
}

/** 배당 구간 사다리 (지금 점수 위치) */
function Ladder({ total }: { total: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const next = yachtNextTier(total);
  const curIdx = YACHT_PAY.reduce((k, [at], i) => (total >= at ? i : k), -1);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const el = box.children[Math.max(0, curIdx)] as HTMLElement | undefined;
    if (!el) return;
    box.scrollTo({ left: Math.max(0, el.offsetLeft - box.clientWidth / 2 + el.offsetWidth), behavior: 'smooth' });
  }, [curIdx]);
  return (
    <div className="yt-ladder" ref={ref}>
      {YACHT_PAY.map(([at, x], i) => {
        const got = total >= at;
        const isNext = next?.at === at;
        return (
          <div key={at} className={'yt-rung' + (got ? ' got' : '') + (i === curIdx ? ' cur' : '') + (isNext ? ' next' : '') + (x >= 10 ? ' jackpot' : '')}>
            <b>{fmtX(x)}</b>
            <span>{isNext ? `+${at - total}점` : `${at}점`}</span>
          </div>
        );
      })}
    </div>
  );
}

function CountTo({ n }: { n: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const ms = 1100;
    let lastTick = -1;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      const x = Math.round(n * (1 - Math.pow(1 - k, 3)));
      setV(x);
      const tk = Math.floor(k * 14);
      if (tk !== lastTick) {
        lastTick = tk;
        sfx.tick(tk);
      }
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return <b className="yt-end-score">{v}</b>;
}
