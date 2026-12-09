/**
 * 효과음 — 오디오 파일 없이 WebAudio 로 바로 합성한다.
 * 브라우저 정책상 첫 사용자 입력(포인터·키) 이후에만 소리가 난다.
 */
import { fxSettings } from './settings';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

/** 소리 크기 100% 일 때 기본 출력 (처음 0.35 의 네 배 — 예전 설정의 200% 를 새 기본으로) */
const BASE_GAIN = 1.4;
const gainFor = () => BASE_GAIN * Math.max(0, fxSettings.get().vol ?? 100) / 100;

// 지연을 줄이려고: 첫 입력 때 미리 컨텍스트·노이즈 버퍼를 만들고(interactive 지연 모드),
// 미리보기(lookahead)가 있는 컴프레서는 쓰지 않는다.
function ac(): AudioContext | null {
  if (!fxSettings.get().sound) return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = gainFor();
    // 크게 올려도 찢어지지 않게: 지연 없는 부드러운 클리퍼(tanh). 컴프레서는 미리보기 지연이 있어 쓰지 않는다
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 1.2) / Math.tanh(1.2);
    }
    clip.curve = curve;
    master.connect(clip).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 조용한 동안 기기(특히 모바일·블루투스)가 오디오 출력을 재우면 다음 소리가 늦게 깨어난다.
    // 들리지 않는 신호를 계속 흘려 출력 장치를 깨워 둔다.
    const keep = ctx.createOscillator();
    const kg = ctx.createGain();
    keep.frequency.value = 30;
    kg.gain.value = 0.00002;
    keep.connect(kg).connect(ctx.destination);
    keep.start();
  }
  if (ctx.state !== 'running') void ctx.resume();
  return ctx;
}

// 효과음을 끄면 출력 장치도 놓아준다 (깨워 두는 신호까지 멈춤)
fxSettings.subscribe(() => {
  if (!fxSettings.get().sound && ctx && ctx.state === 'running') void ctx.suspend();
  if (master && ctx) master.gain.setTargetAtTime(gainFor(), ctx.currentTime, 0.02);
});

// 첫 입력 때 오디오 잠금 해제
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (fxSettings.get().sound) ac();
  };
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('touchend', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true });
}

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  delay?: number;
  attack?: number;
  slide?: number; // 끝 주파수
}

export function tone(freq: number, dur: number, o: ToneOpts = {}) {
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + (o.delay ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t + dur);
  const v = o.vol ?? 0.3;
  const a = o.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

let noiseBuf: AudioBuffer | null = null;
export function noise(dur: number, o: { vol?: number; delay?: number; freq?: number; q?: number; type?: BiquadFilterType } = {}) {
  const c = ac();
  if (!c || !master || !noiseBuf) return;
  const t = c.currentTime + (o.delay ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.value = o.freq ?? 1800;
  f.Q.value = o.q ?? 0.8;
  const g = c.createGain();
  g.gain.setValueAtTime(o.vol ?? 0.3, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.02);
}

/** 직접 노드를 엮는 효과음용 (DEADLOCK 총성 등) */
export function audio(): { c: AudioContext; out: GainNode; noise: AudioBuffer } | null {
  const c = ac();
  if (!c || !master || !noiseBuf) return null;
  return { c, out: master, noise: noiseBuf };
}

/** 반음 n 개 위 */
const st = (base: number, n: number) => base * Math.pow(2, n / 12);
// 메이저 펜타토닉 (도 레 미 솔 라)
const PENTA = [0, 2, 4, 7, 9];
const penta = (i: number, base = 523.25) => st(base, PENTA[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5));

let lastPing = 0;
const lastAt: Record<string, number> = {};
/** 같은 소리가 250ms 안에 또 오면 건너뜀 */
function dup(k: string) {
  const now = performance.now();
  if (now - (lastAt[k] ?? 0) < 250) return true;
  lastAt[k] = now;
  return false;
}

export const sfx = {
  tap() {
    tone(900, 0.04, { type: 'triangle', vol: 0.12 });
  },
  /** 째깍 (i 가 클수록 높게) */
  tick(i = 0) {
    tone(st(1200, i), 0.03, { type: 'square', vol: 0.06 });
  },
  /** 플링코 핀 · 키노 공개 등 짧은 음 (연속 호출 제한) */
  ping(i: number, vol = 0.12) {
    const now = performance.now();
    if (now - lastPing < 22) return;
    lastPing = now;
    tone(penta(i, 392), 0.18, { type: 'triangle', vol });
  },
  /** 한 칸 전진/정답: 단계가 오를수록 높아진다 */
  step(i: number) {
    // 끝없이 올라가면 귀에 안 들릴 만큼 높아진다 (치킨 끝 무렵). 8단계까지만 오르고,
    // 그 뒤로는 같은 높이에서 화음만 바꿔 가며 '계속 오르는' 느낌을 준다
    const k = Math.max(0, Math.round(i));
    const n = k <= 8 ? k : 6 + (k % 3);
    tone(penta(n + 2, 392), 0.14, { type: 'triangle', vol: 0.22 });
    tone(penta(n + 4, 392), 0.12, { type: 'sine', vol: 0.1, delay: 0.04 });
    if (k > 8) tone(penta(n, 392), 0.16, { type: 'sine', vol: 0.06, delay: 0.08 });
  },
  /** 퉁 — 묵직한 단타 (림보 버튼). 누르는 순간과 베팅 처리에서 두 번 불려도 한 번만 */
  thud() {
    if (dup('thud')) return;
    tone(150, 0.22, { type: 'sine', vol: 0.45, slide: 60 });
    noise(0.06, { vol: 0.12, freq: 400, type: 'lowpass' });
  },
  /** 무거운 공을 놓는 소리 (플링코 출발) */
  drop() {
    if (dup('drop')) return;
    tone(320, 0.09, { type: 'sine', vol: 0.18, slide: 180 });
    noise(0.04, { vol: 0.06, freq: 1200 });
  },
  /** 플링코 공이 핀에 톡 — 가볍게 튀기는 소리 (연속 호출 제한) */
  bounce(hi = 0) {
    const now = performance.now();
    if (now - (lastAt.bounce ?? 0) < 14) return;
    lastAt.bounce = now;
    const f = 2200 + hi * 500 + Math.random() * 400;
    tone(f, 0.035, { type: 'sine', vol: 0.07, attack: 0.001, slide: f * 0.8 });
    noise(0.012, { vol: 0.04, freq: 5000, type: 'highpass' });
  },
  /** 공이 바닥 칸에 떨어지는 소리. hi 가 클수록(높은 배수 칸) 밝게 */
  land(hi = 0) {
    tone(110 + hi * 25, 0.18, { type: 'sine', vol: 0.4, slide: 55 });
    noise(0.08, { vol: 0.14, freq: 500 + hi * 300, type: 'lowpass' });
  },
  /** 승리음. tier 1~4, combo 만큼 음정이 오른다 */
  win(tier: number, combo = 1) {
    const up = Math.min(12, (combo - 1) * 2);
    const base = st(523.25, up);
    const notes = tier <= 1 ? [0, 7] : tier === 2 ? [0, 4, 7, 12] : [0, 4, 7, 12, 16, 19];
    notes.forEach((n, i) => tone(st(base, n), 0.22 + (tier - 1) * 0.06, { type: 'triangle', vol: 0.2, delay: i * 0.055 }));
    if (tier >= 2) noise(0.25, { vol: 0.06, freq: 7000, delay: 0.05, type: 'highpass' });
  },
  chaching() {
    noise(0.08, { vol: 0.2, freq: 3000 });
    tone(2637, 0.25, { type: 'square', vol: 0.07, delay: 0.06 });
    tone(3136, 0.35, { type: 'square', vol: 0.07, delay: 0.12 });
  },
  /** BIG / MEGA 팡파르 */
  fanfare(mega = false) {
    const seq = mega ? [0, 4, 7, 12, 7, 12, 16, 19, 24] : [0, 4, 7, 12, 16];
    seq.forEach((n, i) => {
      tone(st(392, n), 0.3, { type: 'sawtooth', vol: 0.09, delay: i * 0.09 });
      tone(st(392, n - 12), 0.3, { type: 'triangle', vol: 0.12, delay: i * 0.09 });
    });
    const end = seq.length * 0.09;
    [0, 4, 7, 12].forEach((n) => tone(st(392, n + 12), mega ? 1.4 : 0.8, { type: 'triangle', vol: 0.1, delay: end }));
    noise(mega ? 1.6 : 0.9, { vol: 0.07, freq: 8000, delay: end, type: 'highpass' });
  },
  /** 승리 배너가 한 단계 올라설 때: 단계마다 한 음씩 높아지는 상승 아르페지오 + 쓸어 올리는 바람 소리 */
  tierUp(level: number) {
    const root = st(330, level * 2);
    const seq = [0, 4, 7, 12, 16];
    seq.forEach((n, i) => {
      tone(st(root, n), 0.22, { type: 'sawtooth', vol: 0.07, delay: i * 0.055 });
      tone(st(root, n - 12), 0.24, { type: 'triangle', vol: 0.11, delay: i * 0.055 });
    });
    noise(0.45, { vol: 0.08 + level * 0.01, freq: 1500 + level * 700, type: 'highpass', delay: 0.05 });
    const end = seq.length * 0.055;
    // 마지막 화음 (단계가 높을수록 길고 두껍게)
    [0, 4, 7, 12].forEach((n) => tone(st(root, n + 12), 0.5 + level * 0.12, { type: 'triangle', vol: 0.08, delay: end }));
    if (level >= 3) tone(90, 0.6, { type: 'sine', vol: 0.4, slide: 40, delay: end });
    if (level >= 5)
      [0, 7, 12, 19].forEach((n, i) => {
        tone(st(root, n + 12) * 1.004, 1.4, { type: 'sine', vol: 0.05, delay: end + i * 0.03, attack: 0.1 });
        tone(st(root, n + 12) * 0.996, 1.4, { type: 'sine', vol: 0.05, delay: end + i * 0.03, attack: 0.1 });
      });
  },
  /** MAX WIN: 종소리 + 웅장한 마지막 화음 */
  maxWin() {
    [0, 7, 12, 16, 19, 24].forEach((n, i) => tone(st(523.25, n), 1.2, { type: 'sine', vol: 0.12, delay: 0.15 + i * 0.09 }));
    [0, 4, 7, 12].forEach((n) => {
      tone(st(196, n), 2.2, { type: 'sawtooth', vol: 0.05, delay: 0.7, attack: 0.05 });
      tone(st(196, n + 12), 2.2, { type: 'triangle', vol: 0.08, delay: 0.7, attack: 0.05 });
    });
    tone(70, 1.2, { type: 'sine', vol: 0.5, slide: 35, delay: 0.7 });
    noise(2, { vol: 0.06, freq: 9000, type: 'highpass', delay: 0.7 });
  },
  /** 불꽃 터지는 소리 */
  pop() {
    noise(0.25, { vol: 0.16, freq: 2500, q: 0.6 });
    noise(0.5, { vol: 0.05, freq: 7000, type: 'highpass', delay: 0.08 });
  },
  /** 패배 — 짧고 낮게 */
  lose() {
    tone(220, 0.16, { type: 'sine', vol: 0.1, slide: 150 });
  },
  boom() {
    noise(0.7, { vol: 0.5, freq: 260, type: 'lowpass', q: 0.5 });
    tone(110, 0.5, { type: 'sine', vol: 0.4, slide: 40 });
  },
  heart() {
    tone(70, 0.12, { type: 'sine', vol: 0.4 });
    tone(62, 0.14, { type: 'sine', vol: 0.3, delay: 0.16 });
  },
  /** 상자 깨기 (step 0~2) — 낮은 '쿵' 없이 바삭하게 금 가는 소리 */
  crack(step: number) {
    noise(0.07 + step * 0.02, { vol: 0.22 + step * 0.08, freq: 3200 + step * 600, q: 2.5 });
    noise(0.04, { vol: 0.12, freq: 6000, type: 'highpass', delay: 0.03 });
    tone(st(1400, step * 3), 0.05, { type: 'triangle', vol: 0.06 });
  },
  /** 등급 상승 (level 1~4) */
  rise(level: number) {
    tone(st(330, level * 4), 0.35, { type: 'sine', vol: 0.18, slide: st(330, level * 4 + 12) });
    tone(st(660, level * 4), 0.3, { type: 'triangle', vol: 0.06, delay: 0.05 });
  },
  /** 크래시 상승음: 연속 호출로 음정을 따라간다 */
  hum(mult: number) {
    tone(200 + Math.log2(Math.max(1, mult)) * 140, 0.12, { type: 'sine', vol: 0.05 });
  },
};
