/**
 * DEADLOCK 전용 효과음 — 다른 게임보다 훨씬 거칠고 무겁게.
 * 공용 합성기(tone · noise)만 써서 오디오 파일 없이 만든다.
 */
import { noise, tone } from './sound';

export const dlSfx = {
  /** 심장 박동 (두 번 쿵-쿵). k: 0~1 긴장도 */
  heart(k = 0) {
    const v = 0.35 + k * 0.35;
    tone(58, 0.16, { type: 'sine', vol: v, slide: 38 });
    tone(52, 0.18, { type: 'sine', vol: v * 0.8, slide: 34, delay: 0.17 });
  },
  /** 공이치기 젖히기 · 실린더 회전 */
  cock() {
    noise(0.03, { freq: 4200, q: 6, vol: 0.5 });
    noise(0.05, { freq: 2400, q: 4, vol: 0.45, delay: 0.07 });
    tone(1900, 0.03, { type: 'square', vol: 0.12, delay: 0.07 });
  },
  spin() {
    for (let i = 0; i < 7; i++) noise(0.02, { freq: 3000 + i * 150, q: 8, vol: 0.25, delay: i * 0.045 });
  },
  /** 긴장 상승음 (방아쇠 당기기 직전) */
  riser(dur = 0.9) {
    tone(70, dur, { type: 'sawtooth', vol: 0.12, slide: 220, attack: dur * 0.8 });
    tone(140, dur, { type: 'square', vol: 0.05, slide: 660, attack: dur * 0.9 });
    noise(dur, { type: 'highpass', freq: 3000, vol: 0.08 });
  },
  /** 빈 약실: 찰칵 */
  click() {
    noise(0.025, { freq: 5200, q: 10, vol: 0.7 });
    tone(2600, 0.04, { type: 'square', vol: 0.18 });
    tone(320, 0.08, { type: 'triangle', vol: 0.15, delay: 0.02 });
  },
  /** 실탄: 총성 */
  bang() {
    noise(0.05, { type: 'highpass', freq: 1500, vol: 0.9 });
    noise(0.9, { type: 'lowpass', freq: 900, q: 0.5, vol: 0.95 });
    tone(120, 0.6, { type: 'sawtooth', vol: 0.5, slide: 30 });
    tone(55, 0.9, { type: 'sine', vol: 0.7, slide: 25 });
    noise(1.6, { type: 'bandpass', freq: 300, q: 0.4, vol: 0.25, delay: 0.1 });
  },
  /** 배율이 박힐 때 */
  slam(up = true) {
    tone(up ? 90 : 70, 0.25, { type: 'square', vol: 0.3, slide: up ? 45 : 35 });
    noise(0.12, { type: 'lowpass', freq: 600, vol: 0.5 });
    if (up) {
      tone(660, 0.12, { type: 'sawtooth', vol: 0.09, delay: 0.02 });
      tone(990, 0.18, { type: 'sawtooth', vol: 0.07, delay: 0.06 });
    } else tone(220, 0.35, { type: 'sawtooth', vol: 0.12, slide: 110 });
  },
  /** 딜러 쓰러짐: 묵직한 타격 + 상승 화음 */
  down() {
    tone(45, 1.1, { type: 'sine', vol: 0.8, slide: 28 });
    [0, 4, 7, 12, 16].forEach((n, i) => tone(220 * Math.pow(2, n / 12), 0.6, { type: 'sawtooth', vol: 0.08, delay: 0.25 + i * 0.07 }));
  },
  /** 내가 쓰러짐: 심전도 평탄선 */
  flatline() {
    tone(980, 2.4, { type: 'sine', vol: 0.16, delay: 0.9, attack: 0.02 });
  },
  /** 딜러가 사라짐 */
  vanish() {
    noise(2.2, { type: 'highpass', freq: 2500, vol: 0.25 });
    [0, 7, 12, 19, 24, 28, 31].forEach((n, i) => tone(330 * Math.pow(2, n / 12), 1.4, { type: 'triangle', vol: 0.1, delay: i * 0.12, attack: 0.05 }));
    tone(40, 2.5, { type: 'sine', vol: 0.6, slide: 80, attack: 0.5 });
  },
  /** 입장 */
  enter() {
    tone(40, 1.4, { type: 'sawtooth', vol: 0.3, slide: 32 });
    noise(1.2, { type: 'lowpass', freq: 400, vol: 0.3 });
    tone(880, 0.06, { type: 'square', vol: 0.08, delay: 0.5 });
    tone(880, 0.06, { type: 'square', vol: 0.08, delay: 0.62 });
  },
};
