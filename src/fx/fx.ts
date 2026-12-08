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

/** 배수 → 등급: ×2 미만 1, ×10 미만 2, ×100 미만 3, 이상 4 */
export function tierOf(mult: number): Tier {
  return mult >= 100 ? 4 : mult >= 10 ? 3 : mult >= 2 ? 2 : 1;
}

export interface Banner {
  id: number;
  tier: 3 | 4;
  amount: number;
  mult?: number;
  label?: string;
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
  /** BIG/MEGA 배너 생략 (자체 결과 화면이 있을 때) */
  noBanner?: boolean;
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
  const crowded = now - lastWinFx < 120 && tier <= 2;
  lastWinFx = now;
  if (crowded) return; // 소리·연출이 겹쳐 뭉개지지 않게 묶음
  // 큰 승리는 팡파르 하나로 바로 (승리음 + 늦은 팡파르가 겹쳐 굼뜨게 들리지 않게)
  if (tier >= 3) sfx.fanfare(tier === 4);
  else sfx.win(tier, o.noCombo ? 1 : combo);
  const from = o.from;
  sparks(from, tier * 8, COLORS, 50 + tier * 30);
  coinsToBalance(from, [0, 5, 9, 16, 24][tier]);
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
    if (!o.noBanner)
      fxState.set((s) => {
        // 배너가 떠 있는 동안 또 크게 이기면 새로 띄우지 않고 금액을 쌓는다 (연타해도 배너가 다시 튀어오르지 않게)
        if (s.banner)
          return {
            ...s,
            banner: {
              ...s.banner,
              tier: Math.max(s.banner.tier, tier) as 3 | 4,
              amount: s.banner.amount + o.amount,
              mult: Math.max(s.banner.mult ?? 0, o.mult),
              stack: (s.banner.stack ?? 1) + 1,
            },
          };
        return { ...s, banner: { id: ++bannerSeq, tier: tier as 3 | 4, amount: o.amount, mult: o.mult, label: o.label } };
      });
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
