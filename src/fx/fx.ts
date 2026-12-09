/**
 * 공통 연출 엔진: 승리 등급(배수 기준) → 효과음 · 진동 · 파티클 · 코인 비행 · 흔들림 · BIG/MEGA 배너 · 연승 콤보.
 * 원칙: 실제로 이긴 경우(지급액 > 베팅액)에만 축하한다.
 */
import { createStore } from '../lib/store';
import { fxSettings } from './settings';
import { sfx } from './sound';

export type Tier = 1 | 2 | 3 | 4;
export type Point = { x: number; y: number };
export type Origin = Point | Element | null | undefined;

/** 배수 → 작은 연출 등급: ×2 미만 1, ×5 미만 2, ×10 미만 3, 이상(배너급) 4 */
export function tierOf(mult: number): Tier {
  return mult >= 10 ? 4 : mult >= 5 ? 3 : mult >= 2 ? 2 : 1;
}

/**
 * 승리 배너 단계 (배수 기준). 금액이 올라가는 동안 지나는 단계마다 제목이 바뀌며 연출이 한 단계씩 커진다.
 * 마지막에 그 게임(설정)의 최대 당첨이면 MAX WIN 이 찍힌다.
 */
export const WIN_TIERS = [
  { min: 10, key: 'big', name: 'BIG WIN', colors: ['#d8ff8a', '#a6e43c', '#5fae12'] },
  { min: 20, key: 'epic', name: 'EPIC WIN', colors: ['#c9f3ff', '#39c6ff', '#2a6cff'] },
  { min: 50, key: 'super', name: 'SUPER WIN', colors: ['#f3d9ff', '#b56cff', '#ff5ce1'] },
  { min: 100, key: 'mega', name: 'MEGA WIN', colors: ['#fff6c4', '#ffd84a', '#e9900c'] },
  { min: 250, key: 'legend', name: 'LEGENDARY WIN', colors: ['#fff1c2', '#ff7a1a', '#ff2e2e'] },
  { min: 500, key: 'mythic', name: 'MYTHIC WIN', colors: ['#ffd6f6', '#ff4dd2', '#7a5cff'] },
  { min: 1000, key: 'unreal', name: 'UNBELIEVABLE WIN', colors: ['#ffffff', '#7fffd4', '#ff4dd2', '#ffd84a', '#39c6ff'] },
] as const;
export const winLevel = (mult: number) => {
  let l = -1;
  for (let i = 0; i < WIN_TIERS.length; i++) if (mult >= WIN_TIERS[i].min - 1e-9) l = i;
  return l;
};

export interface Banner {
  id: number;
  /** 최종 단계 (WIN_TIERS 번호) */
  level: number;
  amount: number;
  mult?: number;
  label?: string;
  /** 그 게임의 최대 당첨 */
  max?: boolean;
  /** 쌓인 횟수 */
  stack?: number;
}

export const fxState = createStore<{ banner: Banner | null; combo: number; comboAt: number }>({ banner: null, combo: 0, comboAt: 0 });

// ── 유틸 ──────────────────────────────────────────────────────────

const lite = () => fxSettings.get().lite;

export function vibrate(pattern: number | number[]) {
  if (!fxSettings.get().vibe) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* 지원 안 함 */
  }
}

function pointOf(o: Origin): Point {
  if (o && 'getBoundingClientRect' in o) {
    const r = o.getBoundingClientRect();
    if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  } else if (o && 'x' in o) return o;
  const stage = document.querySelector('.game-stage, .bin-stage, .chart-wrap, main');
  if (stage) {
    const r = stage.getBoundingClientRect();
    if (r.width) return { x: r.left + r.width / 2, y: r.top + Math.min(r.height, window.innerHeight) / 2 };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

function balanceTarget(): { el: Element | null; p: Point } {
  const el = [...document.querySelectorAll('.hd-bal')].find((e) => e.getBoundingClientRect().width > 0) ?? null;
  if (el) {
    const r = el.getBoundingClientRect();
    return { el, p: { x: r.left + Math.min(r.width, 60) / 2 + 8, y: r.top + r.height / 2 } };
  }
  return { el: null, p: { x: window.innerWidth / 2, y: 16 } };
}

let layer: HTMLDivElement | null = null;
let live = 0;
const MAX_NODES = 140;

function getLayer() {
  if (!layer || !layer.isConnected) {
    layer = document.createElement('div');
    layer.className = 'fx-layer';
    document.body.appendChild(layer);
  }
  return layer;
}

function spawn(cls: string, x: number, y: number, html = ''): HTMLElement | null {
  if (live >= MAX_NODES) return null;
  const el = document.createElement('i');
  el.className = cls;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  if (html) el.innerHTML = html;
  getLayer().appendChild(el);
  live++;
  return el;
}

function done(el: HTMLElement, a: Animation) {
  const rm = () => {
    if (el.isConnected) {
      el.remove();
      live--;
    }
  };
  a.onfinish = rm;
  a.oncancel = rm;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const COLORS = ['#ffd84a', '#a6e43c', '#7fd3ff', '#ff7ad9', '#ffffff'];

// ── 효과 ──────────────────────────────────────────────────────────

/** 반짝이 파편 */
export function sparks(origin: Origin, n = 12, colors = COLORS, spread = 90) {
  const p = pointOf(origin);
  const count = lite() ? Math.ceil(n / 3) : n;
  for (let i = 0; i < count; i++) {
    const el = spawn('fx-spark', p.x, p.y);
    if (!el) return;
    el.style.background = colors[i % colors.length];
    const ang = rand(0, Math.PI * 2);
    const d = rand(spread * 0.4, spread);
    const s = rand(0.6, 1.4);
    const a = el.animate(
      [
        { transform: `translate(-50%,-50%) scale(${s})`, opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px), calc(-50% + ${Math.sin(ang) * d + 20}px)) scale(0)`, opacity: 0.2 },
      ],
      { duration: rand(450, 800), easing: 'cubic-bezier(.15,.7,.3,1)' },
    );
    done(el, a);
  }
}

let pulseTimer: ReturnType<typeof setTimeout> | undefined;
/** 코인이 터져 나왔다가 상단 잔고로 빨려 들어간다 */
export function coinsToBalance(origin: Origin, n = 10) {
  const p = pointOf(origin);
  const { el: target, p: t } = balanceTarget();
  const count = lite() ? Math.min(4, n) : n;
  for (let i = 0; i < count; i++) {
    const c = spawn('fx-coin', p.x, p.y);
    if (!c) break;
    const ang = rand(0, Math.PI * 2);
    const r = rand(30, 90);
    const mx = Math.cos(ang) * r;
    const my = Math.sin(ang) * r - 30;
    const dx = t.x - p.x;
    const dy = t.y - p.y;
    const delay = i * 35;
    const a = c.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0, offset: 0 },
        { transform: `translate(calc(-50% + ${mx}px), calc(-50% + ${my}px)) scale(1.15)`, opacity: 1, offset: 0.3 },
        { transform: `translate(calc(-50% + ${mx * 0.8}px), calc(-50% + ${my * 0.8}px)) scale(1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.5)`, opacity: 0.9, offset: 1 },
      ],
      { duration: 900 + rand(0, 200), delay, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'backwards' },
    );
    done(c, a);
    a.addEventListener('finish', () => {
      if (target) {
        target.classList.remove('fx-pulse');
        void (target as HTMLElement).offsetWidth;
        target.classList.add('fx-pulse');
        clearTimeout(pulseTimer);
        pulseTimer = setTimeout(() => target.classList.remove('fx-pulse'), 600);
      }
    });
  }
}

/** 금화 비 (MEGA) */
export function goldRain(ms = 2200) {
  if (lite()) return;
  const end = performance.now() + ms;
  const drop = () => {
    if (performance.now() > end) return;
    for (let k = 0; k < 3; k++) {
      const x = rand(0, window.innerWidth);
      const el = spawn('fx-coin rain', x, -30);
      if (!el) break;
      const a = el.animate(
        [
          { transform: `translate(-50%,0) rotate(0deg)`, opacity: 1 },
          { transform: `translate(calc(-50% + ${rand(-60, 60)}px), ${window.innerHeight + 60}px) rotate(${rand(-540, 540)}deg)`, opacity: 1 },
        ],
        { duration: rand(1100, 1800), easing: 'cubic-bezier(.4,0,.9,.6)' },
      );
      done(el, a);
    }
    setTimeout(drop, 60);
  };
  drop();
}

/** 화면 흔들림 (1 약 ~ 3 강) */
export function shake(level = 1) {
  if (lite()) return;
  // 페이지 전체(#root)를 흔들면 그 안의 position:fixed 요소(모바일 하단 베팅 바 등)가
  // 흔들리는 동안 제자리를 잃고, 연타하던 손가락 아래에 다른 것(내 베팅 목록)이 와서 눌린다.
  // → 게임 화면(스테이지)만 흔든다.
  const root = document.querySelector('.game-stage, .bin-stage, .chart-wrap');
  if (!root) return;
  const m = level * 3;
  root.animate(
    [
      { transform: 'translate(0,0)' },
      { transform: `translate(${-m}px, ${m * 0.5}px)` },
      { transform: `translate(${m}px, ${-m * 0.4}px)` },
      { transform: `translate(${-m * 0.6}px, ${-m * 0.3}px)` },
      { transform: `translate(${m * 0.4}px, ${m * 0.3}px)` },
      { transform: 'translate(0,0)' },
    ],
    { duration: 280 + level * 90, easing: 'ease-out' },
  );
}

/** 화면 가장자리 번쩍 */
export function flash(color = 'rgba(166,228,60,.35)') {
  if (lite()) return;
  const el = spawn('fx-flash', 0, 0);
  if (!el) return;
  el.style.boxShadow = `inset 0 0 120px 30px ${color}`;
  done(el, el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 650 }));
}

/** 숫자 팝업 (+12.3) */
export function popText(origin: Origin, text: string, cls = '') {
  const p = pointOf(origin);
  const el = spawn('fx-pop ' + cls, p.x, p.y, text);
  if (!el) return;
  done(
    el,
    el.animate(
      [
        { transform: 'translate(-50%,-30%) scale(.6)', opacity: 0 },
        { transform: 'translate(-50%,-80%) scale(1.15)', opacity: 1, offset: 0.2 },
        { transform: 'translate(-50%,-110%) scale(1)', opacity: 1, offset: 0.7 },
        { transform: 'translate(-50%,-150%) scale(.95)', opacity: 0 },
      ],
      { duration: 1100, easing: 'ease-out' },
    ),
  );
}

// ── 승패 진입점 ───────────────────────────────────────────────────

let bannerSeq = 0;
let lastWinFx = 0;

export interface WinOpts {
  /** 순이익 (지급 - 베팅) 또는 받은 금액 */
  amount: number;
  mult: number;
  from?: Origin;
  /** 등급 강제 (상자 등) */
  tier?: Tier;
  label?: string;
  /** 연승 카운트에 넣지 않음 (상자·수확 등) */
  noCombo?: boolean;
  /** 승리 배너 생략 (자체 결과 화면이 있을 때) */
  noBanner?: boolean;
  /** 그 게임의 최대 당첨 */
  max?: boolean;
}

export function celebrate(o: WinOpts) {
  const tier = o.tier ?? tierOf(o.mult);
  let combo = fxState.get().combo;
  if (!o.noCombo) {
    combo += 1;
    fxState.set((s) => ({ ...s, combo, comboAt: Date.now() }));
  }
  // 플링코 연타처럼 몰려올 때는 작은 승리 연출을 묶는다
  const now = performance.now();
  const crowded = now - lastWinFx < 120 && tier <= 2 && !o.max;
  lastWinFx = now;
  if (crowded) return; // 소리·연출이 겹쳐 뭉개지지 않게 묶음
  const level = winLevel(o.mult);
  const banner = !o.noBanner && (level >= 0 || o.max);
  const from = o.from;
  sparks(from, tier * 8, COLORS, 50 + tier * 30);
  coinsToBalance(from, [0, 5, 9, 16, 24][tier]);
  if (banner) {
    // 배너가 단계마다 소리·흔들림·폭죽을 낸다 (WinBanner → tierFx)
    fxState.set((s) => {
      // 배너가 떠 있는 동안 또 크게 이기면 새로 띄우지 않고 금액을 쌓는다 (연타해도 배너가 다시 튀어오르지 않게)
      if (s.banner)
        return {
          ...s,
          banner: {
            ...s.banner,
            level: Math.max(s.banner.level, level),
            amount: s.banner.amount + o.amount,
            mult: Math.max(s.banner.mult ?? 0, o.mult),
            max: s.banner.max || o.max,
            stack: (s.banner.stack ?? 1) + 1,
          },
        };
      return { ...s, banner: { id: ++bannerSeq, level: Math.max(0, level), amount: o.amount, mult: o.mult, label: o.label, max: o.max } };
    });
    return;
  }
  if (tier >= 3) sfx.fanfare(tier === 4);
  else sfx.win(tier, o.noCombo ? 1 : combo);
  if (tier === 1) vibrate(15);
  if (tier === 2) {
    vibrate([20, 40, 30]);
    shake(1);
  }
  if (tier >= 3) {
    vibrate(tier === 4 ? [60, 50, 60, 50, 200] : [40, 40, 80]);
    shake(tier === 4 ? 3 : 2);
    flash(tier === 4 ? 'rgba(255,200,40,.45)' : 'rgba(166,228,60,.4)');
    if (tier === 4) goldRain();
  }
}

// ── 승리 배너 단계 연출 ───────────────────────────────────────────

const hexA = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** 색종이 (위에서 흩날리며 떨어진다) */
export function confetti(n = 40, colors: readonly string[] = COLORS, from: 'top' | 'center' = 'top') {
  const count = lite() ? Math.ceil(n / 4) : n;
  const W = window.innerWidth;
  const H = window.innerHeight;
  for (let i = 0; i < count; i++) {
    const x0 = from === 'top' ? rand(0, W) : W / 2 + rand(-40, 40);
    const y0 = from === 'top' ? -20 : H / 2;
    const el = spawn('fx-conf', x0, y0);
    if (!el) return;
    el.style.background = colors[i % colors.length];
    el.style.width = rand(6, 11) + 'px';
    el.style.height = rand(10, 18) + 'px';
    const dx = from === 'top' ? rand(-120, 120) : rand(-W * 0.45, W * 0.45);
    const up = from === 'center' ? rand(-H * 0.45, -H * 0.15) : 0;
    const a = el.animate(
      [
        { transform: `translate(-50%,-50%) rotate(0deg) rotateY(0deg)`, opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.6}px), ${up}px) rotate(${rand(-360, 360)}deg) rotateY(540deg)`, opacity: 1, offset: from === 'center' ? 0.3 : 0.5 },
        { transform: `translate(calc(-50% + ${dx}px), ${H + 40 - y0}px) rotate(${rand(-900, 900)}deg) rotateY(1440deg)`, opacity: 0.9 },
      ],
      { duration: rand(1800, 3200), delay: rand(0, 300), easing: 'cubic-bezier(.25,.6,.5,1)', fill: 'backwards' },
    );
    done(el, a);
  }
}

/** 불꽃놀이: 화면 여기저기서 터지는 파편 */
export function fireworks(bursts = 3, colors: readonly string[] = COLORS) {
  if (lite()) return;
  for (let b = 0; b < bursts; b++)
    setTimeout(() => {
      const p = { x: rand(window.innerWidth * 0.15, window.innerWidth * 0.85), y: rand(window.innerHeight * 0.12, window.innerHeight * 0.5) };
      sparks(p, 22, colors as string[], rand(90, 170));
      sfx.pop();
    }, b * 260 + rand(0, 120));
}

/** 가운데서 퍼지는 충격파 고리 */
export function shockwave(color: string, size = 1) {
  if (lite()) return;
  const el = spawn('fx-ring', window.innerWidth / 2, window.innerHeight / 2);
  if (!el) return;
  el.style.borderColor = color;
  el.style.boxShadow = `0 0 40px ${color}, inset 0 0 30px ${color}`;
  done(
    el,
    el.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.1)', opacity: 1 },
        { transform: `translate(-50%,-50%) scale(${3 + size * 2})`, opacity: 0 },
      ],
      { duration: 700 + size * 200, easing: 'cubic-bezier(.1,.7,.3,1)' },
    ),
  );
}

let rainStop: (() => void) | null = null;
/** 금화·보석 비: rate = 한 번에 떨어지는 개수. 다음 단계에서 더 굵어진다 */
export function coinStorm(ms: number, rate: number, gems = false) {
  if (lite()) return;
  rainStop?.();
  let stopped = false;
  rainStop = () => void (stopped = true);
  const end = performance.now() + ms;
  const drop = () => {
    if (stopped || performance.now() > end) return;
    for (let k = 0; k < rate; k++) {
      const x = rand(0, window.innerWidth);
      const gem = gems && Math.random() < 0.35;
      const el = spawn(gem ? 'fx-gem rain' : 'fx-coin rain', x, -30);
      if (!el) break;
      if (gem) el.style.background = `linear-gradient(135deg, #fff, ${COLORS[k % COLORS.length]})`;
      const a = el.animate(
        [
          { transform: `translate(-50%,0) rotate(0deg) scale(${rand(0.7, 1.3)})`, opacity: 1 },
          { transform: `translate(calc(-50% + ${rand(-80, 80)}px), ${window.innerHeight + 60}px) rotate(${rand(-720, 720)}deg) scale(1)`, opacity: 1 },
        ],
        { duration: rand(900, 1600), easing: 'cubic-bezier(.4,0,.9,.6)' },
      );
      done(el, a);
    }
    setTimeout(drop, 70);
  };
  drop();
}
export const stopStorm = () => {
  rainStop?.();
  rainStop = null;
};

/** 양쪽 아래 모서리에서 색종이·불꽃이 솟구친다 (EPIC 이상) */
export function fountain(n = 30, colors: readonly string[] = COLORS) {
  if (lite()) return;
  const W = window.innerWidth;
  const H = window.innerHeight;
  for (let side = 0; side < 2; side++)
    for (let i = 0; i < n; i++) {
      const x0 = side ? W + 10 : -10;
      const el = spawn(i % 3 ? 'fx-conf' : 'fx-spark-big', x0, H + 10);
      if (!el) return;
      el.style.background = colors[i % colors.length];
      if (i % 3) {
        el.style.width = rand(6, 10) + 'px';
        el.style.height = rand(10, 16) + 'px';
      }
      const dir = side ? -1 : 1;
      const dx = dir * rand(W * 0.15, W * 0.6);
      const peak = -rand(H * 0.55, H * 0.95);
      const a = el.animate(
        [
          { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
          { transform: `translate(calc(-50% + ${dx * 0.7}px), ${peak}px) rotate(${rand(-540, 540)}deg)`, opacity: 1, offset: 0.45 },
          { transform: `translate(calc(-50% + ${dx}px), ${peak * 0.2}px) rotate(${rand(-900, 900)}deg)`, opacity: 0 },
        ],
        { duration: rand(1600, 2600), delay: rand(0, 500), easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'backwards' },
      );
      done(el, a);
    }
}

/** 배너가 한 단계 올라설 때 (0 = BIG … 6 = UNBELIEVABLE) */
export function tierFx(level: number) {
  const t = WIN_TIERS[Math.max(0, Math.min(WIN_TIERS.length - 1, level))];
  sfx.tierUp(level);
  vibrate(level >= 4 ? [50, 30, 50, 30, 120 + level * 20] : [30 + level * 10, 30, 60 + level * 15]);
  shake(Math.min(3, 1 + Math.floor(level / 2)));
  flash(hexA(t.colors[1], 0.35 + level * 0.04));
  shockwave(t.colors[1], level / 2);
  confetti(18 + level * 10, t.colors, 'center');
  // EPIC 부터는 훨씬 화려하게: 이중 충격파 · 양옆 분수 · 금화(보석) 비 · 폭죽
  if (level >= 1) {
    setTimeout(() => shockwave(t.colors[0], level / 2 + 0.6), 160);
    fountain(14 + level * 6, t.colors);
    coinStorm(2400 + level * 500, Math.min(8, 2 + level), level >= 2);
    fireworks(1 + level, t.colors);
  }
}

/** 금액이 다 올라간 순간: 마지막 한 방 */
export function finaleFx(level: number, max: boolean) {
  const t = WIN_TIERS[Math.max(0, level)];
  sfx.fanfare(level >= 3 || max);
  confetti(30 + level * 15, t.colors, 'top');
  if (level >= 1) {
    fireworks(3 + level * 2, t.colors);
    fountain(18 + level * 8, t.colors);
    flash(hexA(t.colors[0], 0.5));
    shockwave('#ffffff', 2 + level / 2);
  }
  if (max) {
    sfx.maxWin();
    vibrate([100, 50, 100, 50, 300]);
    shake(3);
    flash('rgba(255,255,255,.6)');
    shockwave('#ffffff', 3);
    setTimeout(() => shockwave('#ffd84a', 3), 180);
    fireworks(8, ['#ffffff', '#ffd84a', '#fff6c4', '#7fd3ff']);
    coinStorm(4500, 8, true);
  }
}

/** 패배: 연승만 끊고 조용히 */
let lastLose = 0;
export function lost(o: { heavy?: boolean; silent?: boolean } = {}) {
  if (fxState.get().combo) fxState.set((s) => ({ ...s, combo: 0 }));
  const now = performance.now();
  if (o.silent || (!o.heavy && now - lastLose < 150)) return;
  lastLose = now;
  if (o.heavy) {
    sfx.boom();
    shake(3);
    vibrate([80, 40, 160]);
    flash('rgba(255,70,90,.4)');
  } else sfx.lose();
}

export function closeBanner() {
  fxState.set((s) => ({ ...s, banner: null }));
}
