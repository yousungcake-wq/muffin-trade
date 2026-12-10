import { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { closeBanner, finaleFx, fxState, stopStorm, tierFx, WIN_TIERS, winLevel } from './fx';
import { fxSettings, LIFT_MAX, setFx, VOL_MAX } from './settings';
import { sfx } from './sound';
import { I } from '../components/Icons';

const fmt = (v: number) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * 지금 값 → to 까지 ms 동안 올라가는 숫자 (끝에서 느려짐).
 * key 가 바뀌면 0부터, to 만 바뀌면 지금 보이는 값에서 이어서 오른다.
 */
export function useCountUp(to: number, ms: number, key: unknown, onTick?: (i: number) => void) {
  const [v, setV] = useState(0);
  const cur = useRef(0);
  const lastKey = useRef(key);
  const tickRef = useRef(onTick);
  tickRef.current = onTick;
  useEffect(() => {
    if (lastKey.current !== key) {
      lastKey.current = key;
      cur.current = 0;
    }
    const from = cur.current;
    // 바뀐 게 없으면(배너가 없을 때 등) 애니메이션도 소리도 없음. 줄어들 때는 바로 반영
    if (to === from || to < from) {
      cur.current = to;
      setV(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    let n = 0;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      cur.current = from + (to - from) * e;
      setV(cur.current);
      const i = Math.floor(k * 18);
      if (i > n) {
        n = i;
        tickRef.current?.(i);
      }
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, key]);
  // 새 key 의 첫 화면에서 이전 값(직전 배너 금액 등)이 한 프레임 비치지 않게
  return lastKey.current !== key ? 0 : v;
}

function WinBanner() {
  const b = useStore(fxState, (s) => s.banner);
  const lite = useStore(fxSettings, (s) => s.lite);
  const level = b?.level ?? 0;
  // 단계가 높을수록 금액이 오래 올라간다 (BIG 1.3초 … UNBELIEVABLE 약 6초). 눌러서 건너뛸 수 있다
  const full = 1300 + level * 780;
  const [skip, setSkip] = useState(false);
  const ms = skip ? 250 : b?.stack ? 900 : full;
  const v = useCountUp(b?.amount ?? 0, ms, b?.id, (i) => sfx.tick(Math.floor(i / 3)));
  const amount = b?.amount ?? 0;
  const k = amount > 0 ? Math.min(1, v / amount) : 1;
  // 올라가는 금액에 맞춰 배수도 함께 올라가고, 지나는 단계마다 제목이 바뀐다
  const curMult = (b?.mult ?? 0) * k;
  const lvl = b ? Math.min(level, Math.max(0, winLevel(curMult))) : 0;
  const shown = useRef(-1);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    shown.current = -1;
    setSkip(false);
    setFinished(false);
  }, [b?.id]);
  useEffect(() => {
    if (!b || lvl <= shown.current) return;
    shown.current = lvl;
    tierFx(lvl);
  }, [b, lvl]);
  const done = !!b && k >= 1;
  useEffect(() => {
    if (!done || finished || !b) return;
    setFinished(true);
    finaleFx(b.level, !!b.max);
  }, [done, finished, b]);
  // 다 올라간 뒤 잠시 보여 주고 닫는다. 클릭은 막지 않는다(뒤의 베팅 버튼으로 그대로 전달)
  useEffect(() => {
    if (!finished || !b) return;
    const t = setTimeout(
      () => {
        stopStorm();
        closeBanner();
      },
      1500 + b.level * 260 + (b.max ? 1800 : 0),
    );
    return () => clearTimeout(t);
  }, [finished, b]);
  if (!b) return null;
  const t = WIN_TIERS[lvl];
  const style = { ['--c1' as string]: t.colors[0], ['--c2' as string]: t.colors[1], ['--c3' as string]: t.colors[2] };
  return (
    <div className={`fx-banner lv-${t.key}${lvl >= 1 ? ' hype' : ''}${lvl >= 3 ? ' mega' : ''}${finished && b.max ? ' max' : ''}${done ? '' : ' live'}`} key={b.id} style={style}>
      <div className="fxb-rays" />
      {lvl >= 1 && !lite && <div className="fxb-rays2" />}
      <div className="fxb-glow" key={'g' + lvl} />
      {lvl >= 1 && !lite && (
        <div className="fxb-orbit" key={'o' + lvl}>
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ ['--a' as string]: `${i * 30}deg`, ['--d' as string]: `${(i % 4) * 0.15}s` }} />
          ))}
        </div>
      )}
      <div className="fxb-body" onPointerDown={() => !done && setSkip(true)}>
        {b.label && <div className="fxb-label">{b.label}</div>}
        <div className="fxb-title" key={lvl}>
          {t.name}
        </div>
        <div className="fxb-pips">
          {WIN_TIERS.slice(0, Math.max(level, 2) + 1).map((x, i) => (
            <i key={x.key} className={i <= lvl ? 'on' : ''} />
          ))}
        </div>
        {b.stack && b.stack > 1 && (
          <div className="fxb-stack" key={b.stack}>
            ×{b.stack}
          </div>
        )}
        <div className="fxb-amt">
          <span className="fxb-ghost">+{fmt(b.amount)}</span>
          <span>+{fmt(v)}</span>
        </div>
        <div className="fxb-sub">USDT{b.mult && b.mult > 1 ? ` · ×${curMult >= 100 ? Math.round(curMult).toLocaleString() : curMult.toFixed(2)}` : ''}</div>
        {finished && b.max && <div className="fxb-max">MAX WIN</div>}
      </div>
    </div>
  );
}

function Combo() {
  const { combo, comboAt } = useStore(fxState, (s) => s);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (combo < 2) return setShow(false);
    setShow(true);
    const t = setTimeout(() => setShow(false), 2200);
    return () => clearTimeout(t);
  }, [combo, comboAt]);
  if (!show) return null;
  const heat = combo >= 10 ? 'h3' : combo >= 5 ? 'h2' : 'h1';
  return (
    <div className={'fx-combo ' + heat} key={combo}>
      <b>{combo}</b>
      <span>연승</span>
    </div>
  );
}

export function FxLayer() {
  return (
    <>
      <WinBanner />
      <Combo />
    </>
  );
}

/** 상단 잔고 숫자: 오를 때 촤라락 올라가며 빛난다 */
export function useRollingNumber(target: number) {
  const [v, setV] = useState(target);
  const [up, setUp] = useState(false);
  const cur = useRef(target);
  useEffect(() => {
    const from = cur.current;
    if (target <= from || fxSettings.get().lite) {
      cur.current = target;
      setV(target);
      return;
    }
    setUp(true);
    let raf = 0;
    const t0 = performance.now();
    const ms = Math.min(1400, 450 + Math.log10(1 + target - from) * 220);
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      const x = from + (target - from) * (1 - Math.pow(1 - k, 3));
      cur.current = x;
      setV(x);
      if (k < 1) raf = requestAnimationFrame(step);
      else setTimeout(() => setUp(false), 350);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return [v, up] as const;
}

/** 헤더의 연출 설정 (게임 소리 · 진동 · 간소) */
export function FxSettingsMenu({ onClose }: { onClose: () => void }) {
  const s = useStore(fxSettings, (x) => x);
  return (
    <div className="fx-menu" onPointerDown={(e) => e.stopPropagation()}>
      <GameSoundRow />
      <label>
        <input type="checkbox" checked={s.vibe} onChange={(e) => setFx({ vibe: e.target.checked })} /> 진동 (모바일)
      </label>
      <label>
        <input type="checkbox" checked={!s.lite} onChange={(e) => setFx({ lite: !e.target.checked })} /> 화려한 연출
      </label>
      <button className="link-btn" onClick={onClose}>
        닫기
      </button>
    </div>
  );
}

/** 모바일 메뉴(드로어) 맨 아래의 사운드 · 연출 설정 + 베팅 바 높이 */
export function DrawerSettings() {
  const s = useStore(fxSettings, (x) => x);
  return (
    <div className="drawer-settings">
      <div className="sb-title">사운드</div>
      <GameSoundRow />
      <label>
        <input type="checkbox" checked={s.vibe} onChange={(e) => setFx({ vibe: e.target.checked })} /> 진동
      </label>
      <label>
        <input type="checkbox" checked={!s.lite} onChange={(e) => setFx({ lite: !e.target.checked })} /> 화려한 연출
      </label>
      <div className="sb-title">베팅 바 높이</div>
      <div className="fxm-row">
        <span className="fxm-sub">하단 메뉴를 잘못 누르지 않게 베팅 버튼을 위로 띄워요</span>
        <div className="fxm-vol">
          <input type="range" min={0} max={LIFT_MAX} step={10} value={Math.min(s.lift, LIFT_MAX)} onChange={(e) => setFx({ lift: Number(e.target.value) })} aria-label="베팅 바 높이" />
          <b>{s.lift ? `+${s.lift}` : '기본'}</b>
        </div>
      </div>
    </div>
  );
}

/** 게임 효과음: 음소거 버튼 + 크기 (0–200%) */
function GameSoundRow() {
  const on = useStore(fxSettings, (s) => s.sound);
  const vol = useStore(fxSettings, (s) => s.vol);
  const off = !on || vol === 0;
  return (
    <div className="fxm-row">
      <span className="fxm-sub">게임 소리</span>
      <div className="fxm-vol">
        <button className={'icon-btn sm' + (off ? ' off' : '')} onClick={() => setFx(off ? { sound: true, vol: vol || 100 } : { sound: false })} aria-label={off ? '게임 소리 켜기' : '게임 소리 끄기'}>
          {off ? <I.Mute size={16} /> : <I.Volume size={16} />}
        </button>
        <input
          type="range"
          min={0}
          max={VOL_MAX}
          step={5}
          value={on ? vol : 0}
          onChange={(e) => setFx({ vol: Number(e.target.value), sound: Number(e.target.value) > 0 })}
          onPointerUp={() => sfx.tick(3)}
          aria-label="게임 소리 크기"
        />
        <b>{on ? vol : 0}%</b>
      </div>
    </div>
  );
}

