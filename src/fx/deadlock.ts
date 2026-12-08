/**
 * DEADLOCK 전용 효과음 — 다른 게임보다 훨씬 거칠고 무겁게.
 * 총성은 노이즈를 찌그러뜨려(웨이브셰이퍼) 귀가 먹먹할 만큼 세게, 뒤에 이명까지.
 */
import { audio, noise, tone } from './sound';

/** 소프트 클리핑 곡선 (k 가 클수록 거칠게) */
function curve(k: number) {
  const n = 1024;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    a[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return a;
}
const curves: Record<number, Float32Array> = {};
const shaper = (c: AudioContext, k: number) => {
  const w = c.createWaveShaper();
  w.curve = (curves[k] ??= curve(k)) as Float32Array<ArrayBuffer>;
  w.oversample = '2x';
  return w;
};

// 총성 계열은 한 버스로 모아 부드럽게 눌러(소프트 클립) 출력이 깨지지 않게, 대신 꽉 차게
let bus: { c: AudioContext; node: AudioNode } | null = null;
function busOf(c: AudioContext, out: AudioNode) {
  if (bus?.c !== c) {
    const g = c.createGain();
    g.gain.value = 0.9;
    const w = shaper(c, 2);
    g.connect(w).connect(out);
    bus = { c, node: g };
  }
  return bus.node;
}

/** 찌그러진 노이즈 폭발: 필터가 위에서 아래로 쓸려 내려가며 사라짐 */
function blast(dur: number, o: { vol: number; from: number; to: number; drive: number; delay?: number }) {
  const a = audio();
  if (!a) return;
  const { c, out } = a;
  const t = c.currentTime + (o.delay ?? 0);
  const src = c.createBufferSource();
  src.buffer = a.noise;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(o.from, t);
  f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(o.vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(shaper(c, o.drive)).connect(f).connect(g).connect(busOf(c, out));
  src.start(t);
  src.stop(t + dur + 0.05);
}

/** 찌그러진 저음 (가슴을 치는 쿵) */
function thump(dur: number, o: { vol: number; from: number; to: number; drive?: number; delay?: number }) {
  const a = audio();
  if (!a) return;
  const { c, out } = a;
  const t = c.currentTime + (o.delay ?? 0);
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(o.from, t);
  osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(shaper(c, o.drive ?? 8)).connect(g).connect(busOf(c, out));
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export const dlSfx = {
  /** 심장 박동 (두 번 쿵-쿵). k: 0~1 긴장도 */
  heart(k = 0) {
    const v = 0.5 + k * 0.5;
    thump(0.18, { vol: v, from: 70, to: 38, drive: 3 });
    thump(0.2, { vol: v * 0.8, from: 62, to: 34, drive: 3, delay: 0.17 });
  },
  /** 공이치기 젖히기 */
  cock() {
    noise(0.03, { freq: 4200, q: 6, vol: 0.7 });
    noise(0.05, { freq: 2400, q: 4, vol: 0.6, delay: 0.07 });
    tone(1900, 0.03, { type: 'square', vol: 0.16, delay: 0.07 });
    thump(0.08, { vol: 0.4, from: 160, to: 90, delay: 0.07 });
  },
  /** 실린더 회전 */
  spin() {
    for (let i = 0; i < 9; i++) noise(0.02, { freq: 3000 + i * 150, q: 8, vol: 0.32, delay: i * 0.04 });
  },
  /** 긴장 상승음 (방아쇠 당기기 직전) */
  riser(dur = 0.9) {
    tone(60, dur, { type: 'sawtooth', vol: 0.16, slide: 240, attack: dur * 0.85 });
    tone(120, dur, { type: 'square', vol: 0.07, slide: 720, attack: dur * 0.9 });
    noise(dur, { type: 'highpass', freq: 3000, vol: 0.12 });
  },
  /** 빈 약실: 날카로운 찰칵 + 몸이 움찔하는 쿵 */
  click() {
    noise(0.02, { freq: 6000, q: 12, vol: 1 });
    noise(0.04, { freq: 3200, q: 6, vol: 0.7, delay: 0.012 });
    tone(2800, 0.05, { type: 'square', vol: 0.25 });
    thump(0.35, { vol: 0.9, from: 120, to: 40, drive: 6, delay: 0.03 });
    blast(0.25, { vol: 0.35, from: 2000, to: 200, drive: 4, delay: 0.03 });
    // 살았다는 숨 (낮은 스윕)
    tone(180, 0.6, { type: 'sawtooth', vol: 0.08, slide: 60, delay: 0.1 });
  },
  /** 실탄: 찢어지는 총성 + 가슴 치는 저음 + 메아리 + 이명 */
  bang() {
    blast(0.09, { vol: 1.6, from: 12000, to: 3000, drive: 40 });
    blast(1.4, { vol: 1.3, from: 5000, to: 80, drive: 25 });
    thump(1.1, { vol: 1.4, from: 160, to: 28, drive: 20 });
    thump(0.6, { vol: 0.8, from: 90, to: 30, drive: 10, delay: 0.02 });
    blast(1.6, { vol: 0.35, from: 1200, to: 60, drive: 6, delay: 0.18 });
    blast(1.2, { vol: 0.18, from: 900, to: 60, drive: 4, delay: 0.42 });
    // 이명
    tone(4100, 2.6, { type: 'sine', vol: 0.05, delay: 0.25, attack: 0.3 });
  },
  /** 배율이 박힐 때 */
  slam(up = true) {
    thump(0.3, { vol: 0.6, from: up ? 110 : 80, to: 40, drive: 8 });
    noise(0.12, { type: 'lowpass', freq: 600, vol: 0.5 });
    if (up) {
      tone(660, 0.12, { type: 'sawtooth', vol: 0.1, delay: 0.02 });
      tone(990, 0.18, { type: 'sawtooth', vol: 0.08, delay: 0.06 });
    } else tone(220, 0.35, { type: 'sawtooth', vol: 0.14, slide: 110 });
  },
  /** 딜러 쓰러짐: 묵직한 타격 + 상승 화음 */
  down() {
    thump(1.1, { vol: 1, from: 70, to: 28, drive: 10 });
    [0, 4, 7, 12, 16].forEach((n, i) => tone(220 * Math.pow(2, n / 12), 0.6, { type: 'sawtooth', vol: 0.09, delay: 0.25 + i * 0.07 }));
  },
  /** 내가 쓰러짐: 심전도 평탄선 */
  flatline() {
    tone(980, 2.4, { type: 'sine', vol: 0.18, delay: 1.0, attack: 0.02 });
  },
  /** 딜러가 사라짐 */
  vanish() {
    noise(2.2, { type: 'highpass', freq: 2500, vol: 0.25 });
    [0, 7, 12, 19, 24, 28, 31].forEach((n, i) => tone(330 * Math.pow(2, n / 12), 1.4, { type: 'triangle', vol: 0.1, delay: i * 0.12, attack: 0.05 }));
    tone(40, 2.5, { type: 'sine', vol: 0.6, slide: 80, attack: 0.5 });
  },
  /** 입장 */
  enter() {
    thump(1.4, { vol: 0.7, from: 55, to: 30, drive: 6 });
    blast(1.2, { vol: 0.3, from: 600, to: 60, drive: 4 });
    tone(880, 0.06, { type: 'square', vol: 0.08, delay: 0.5 });
    tone(880, 0.06, { type: 'square', vol: 0.08, delay: 0.62 });
  },
};
