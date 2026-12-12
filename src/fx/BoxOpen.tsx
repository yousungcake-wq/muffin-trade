/**
 * 랜덤박스 개봉: 3번 두드려 깨기 → 틈새 빛이 실제 등급까지 한 칸씩 오름 → 터지며 금액 카운트업.
 * 결과는 이미 정해져 있고, 빛은 실제 등급을 넘지 않는다.
 */
import { useEffect, useRef, useState } from 'react';
import { celebrate, flash, sparks, vibrate, type Tier } from './fx';
import { useCountUp } from './FxLayer';
import { sfx } from './sound';

export const BOX_COLORS = ['#e6edf3', '#4da3ff', '#b06cff', '#ffc23a', '#ff5fd2'];
const FX_TIER: Tier[] = [1, 2, 3, 4, 4];
const TAPS = 3;

interface Props {
  prize: number;
  /** BOX_TABLE 안에서의 등급 0~4 */
  tier: number;
  release: () => void;
  onClose: () => void;
  /** 다음 상자 열기 (가능할 때만) */
  onNext?: () => void;
}

export function BoxOpen({ prize, tier, release, onClose, onNext }: Props) {
  const [phase, setPhase] = useState<'drop' | 'tap' | 'burst' | 'done'>('drop');
  const [taps, setTaps] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const press = useRef<ReturnType<typeof setTimeout>>();
  const level = phase === 'burst' || phase === 'done' ? tier : Math.min(tier, taps);
  const color = BOX_COLORS[level];
  const v = useCountUp(phase === 'burst' || phase === 'done' ? prize : 0, 900 + tier * 350, prize, (i) => sfx.tick(Math.floor(i / 4)));

  useEffect(() => {
    sfx.rise(0);
    const t = setTimeout(() => setPhase('tap'), 650);
    return () => clearTimeout(t);
  }, []);

  const burst = () => {
    setPhase('burst');
    setTimeout(() => {
      release();
      sfx.chaching();
      celebrate({ amount: prize, mult: 1, tier: FX_TIER[tier], from: boxRef.current, noCombo: true, noBanner: true });
      sparks(boxRef.current, 30 + tier * 12, [BOX_COLORS[tier], '#fff', '#ffd84a'], 140 + tier * 30);
    }, 80);
    setTimeout(() => setPhase('done'), 900 + tier * 350);
  };

  const tap = () => {
    if (phase !== 'tap') return;
    const n = taps + 1;
    setTaps(n);
    sfx.crack(Math.min(2, taps));
    vibrate(20 + taps * 15);
    const lv = Math.min(tier, n);
    sparks(boxRef.current, 6 + n * 4, [BOX_COLORS[lv], '#fff'], 50 + n * 20);
    if (lv > Math.min(tier, taps)) {
      setTimeout(() => sfx.rise(lv), 60);
      flash(BOX_COLORS[lv] + '66');
    }
    if (n >= TAPS) setTimeout(burst, 380);
  };

  // 길게 누르면 바로 결과
  const down = () => {
    if (phase !== 'tap') return;
    press.current = setTimeout(() => {
      press.current = undefined;
      if (taps < TAPS) {
        setTaps(TAPS);
        burst();
      }
    }, 480);
  };
  const up = () => {
    if (press.current) {
      clearTimeout(press.current);
      press.current = undefined;
      tap();
    }
  };

  const opened = phase === 'burst' || phase === 'done';
  return (
    <div className={`box-open lv${level}` + (opened ? ' opened' : '')} style={{ ['--c' as string]: color }}>
      <div className="bo-rays" />
      <div className="bo-stage" onContextMenu={(e) => e.preventDefault()} onPointerDown={down} onPointerUp={up} onPointerLeave={() => press.current && clearTimeout(press.current)}>
        <div ref={boxRef} className={`bo-box ${phase} t${taps}`} key={opened ? 'o' : taps}>
          <div className="bo-glow" />
          <div className="bo-lid" />
          <div className="bo-body">
            <svg className="bo-cracks" viewBox="0 0 100 70" preserveAspectRatio="none">
              {taps >= 1 && <path d="M48 0 L44 18 L52 30 L46 46" />}
              {taps >= 2 && <path d="M52 30 L68 38 L74 56 M44 18 L26 26 L20 44" />}
              {taps >= 3 && <path d="M46 46 L50 70 M68 38 L92 34 M26 26 L6 22" />}
            </svg>
          </div>
        </div>
        {opened && (
          <div className="bo-result">
            <div className="bo-amt">+{v.toLocaleString(undefined, { maximumFractionDigits: prize < 100 ? 2 : 0 })}</div>
            <div className="bo-unit">USDT</div>
          </div>
        )}
      </div>
      <div className="bo-foot">
        {phase === 'tap' && <p className="bo-hint">상자를 두드려 깨세요 {taps}/{TAPS} · 길게 누르면 바로 열기</p>}
        {phase === 'done' && (
          <div className="bo-actions">
            {onNext && (
              <button className="btn-accent" onClick={onNext}>
                하나 더 열기
              </button>
            )}
            <button className={onNext ? 'btn-ghost' : 'btn-accent'} onClick={onClose}>
              확인
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
