import { whenRevealed } from '../../fx/watch';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { fmtUsd } from '../../lib/format';
import { useGame, useIsMobile, type CasinoGame } from '../../ui';
import { I } from '../../components/Icons';
import { MAX_BET, MIN_BET } from '../../engine/config';

export interface BetOutcome {
  id?: string;
  amount: number;
  payout: number;
}

/** 자동 베팅 금액: 0.01 USDT 단위로 올림 (증가·감소 % 로 생긴 끝자리 때문에 멈추지 않게) */
export const autoAmount = (x: number) => Math.min(MAX_BET, Math.max(MIN_BET, Math.ceil(x * 100 - 1e-6) / 100));

const amtKey = (g: string) => 'muffin-trade:bet:' + g;

/** 게임별 베팅 금액 (로컬 저장) */
export function useBetAmount(game: string) {
  const [v, setV] = useState(() => localStorage.getItem(amtKey(game)) ?? '10');
  useEffect(() => localStorage.setItem(amtKey(game), v), [game, v]);
  // 베팅은 0.01 USDT 단위까지
  const n = Math.floor(Number(v) * 100 + 1e-6) / 100;
  return [isFinite(n) && n >= 0 ? n : 0, v, setV] as const;
}

/** 마지막으로 베팅 버튼을 누른 시각 — 연타 중 손가락이 다른 곳(내 베팅 목록 등)을 잘못 누르는 것을 걸러내는 데 씀 */
export const betPress = { at: 0 };
export const recentlyPressedBet = (ms = 900) => performance.now() - betPress.at < ms;

const trim = (n: number) => String(Math.floor(n * 100 + 1e-6) / 100);
/** 입력: 숫자와 점 하나, 소수점 둘째 자리까지 */
export const centsInput = (raw: string) => {
  const s = raw.replace(/[^\d.]/g, '');
  const i = s.indexOf('.');
  return i < 0 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '').slice(0, 2);
};

export function AmountField({ value, onChange, disabled, label = '베팅 금액' }: { value: string; onChange: (v: string) => void; disabled?: boolean; label?: string }) {
  const bal = useGame((g) => g.balance);
  const n = Number(value) || 0;
  return (
    <label className="field">
      <span className="field-label">
        {label}
        <span className="muted">{fmtUsd(n)} USDT</span>
      </span>
      <div className="field-row">
        <div className="input-wrap">
          <input inputMode="decimal" value={value} disabled={disabled} onChange={(e) => onChange(centsInput(e.target.value))} />
          <span className="unit">USDT</span>
        </div>
        <button type="button" className="field-btn" disabled={disabled} onClick={() => onChange(trim(n / 2))}>
          ½
        </button>
        <button type="button" className="field-btn" disabled={disabled} onClick={() => onChange(trim(Math.min(bal, MAX_BET, Math.max(n * 2, 0.01))))}>
          2×
        </button>
        <button type="button" className="field-btn" disabled={disabled} onClick={() => onChange(trim(Math.min(bal, MAX_BET)))}>
          최대
        </button>
      </div>
    </label>
  );
}

export function NumField({
  label,
  value,
  onChange,
  disabled,
  suffix,
  right,
  hint,
  onBlur,
}: {
  label: ReactNode;
  value: string;
  onBlur?: () => void;
  onChange?: (v: string) => void;
  disabled?: boolean;
  suffix?: ReactNode;
  right?: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {hint && <span className="muted">{hint}</span>}
      </span>
      <div className="field-row">
        <div className="input-wrap">
          <input inputMode="decimal" value={value} readOnly={!onChange} disabled={disabled} onBlur={onBlur} onChange={(e) => onChange?.(e.target.value.replace(/[^\d.]/g, ''))} />
          {suffix && <span className="unit">{suffix}</span>}
        </div>
        {right}
      </div>
    </label>
  );
}

export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: ReactNode;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <div className="select-wrap">
        <select
          value={String(value)}
          disabled={disabled}
          onChange={(e) => {
            const o = options.find((x) => String(x.value) === e.target.value);
            if (o) onChange(o.value);
          }}
        >
          {options.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
        <I.Chevron size={14} />
      </div>
    </label>
  );
}

export function ProfitField({ amount, multiplier }: { amount: number; multiplier: number }) {
  const profit = amount * multiplier - amount;
  return (
    <label className="field">
      <span className="field-label">
        승리 시 수익
        <span className="muted">{multiplier > 0 ? multiplier.toFixed(2) + '×' : '--'}</span>
      </span>
      <div className="input-wrap ro">
        <input readOnly value={multiplier > 0 ? fmtUsd(Math.max(0, profit)) : '0.00'} />
        <span className="unit">USDT</span>
      </div>
    </label>
  );
}

// ── 자동 베팅 ────────────────────────────────────────────────

interface AutoCfg {
  count: string;
  onWin: 'reset' | 'increase';
  winPct: string;
  onLoss: 'reset' | 'increase';
  lossPct: string;
  stopProfit: string;
  stopLoss: string;
}

const AUTO_DEFAULT: AutoCfg = { count: '10', onWin: 'reset', winPct: '0', onLoss: 'reset', lossPct: '0', stopProfit: '', stopLoss: '' };

function RuleField({
  label,
  mode,
  pct,
  onMode,
  onPct,
  disabled,
}: {
  label: string;
  mode: 'reset' | 'increase';
  pct: string;
  onMode: (m: 'reset' | 'increase') => void;
  onPct: (v: string) => void;
  disabled: boolean;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <div className="field-row">
        <div className="mini-seg">
          <button type="button" className={mode === 'reset' ? 'on' : ''} disabled={disabled} onClick={() => onMode('reset')}>
            초기화
          </button>
          <button type="button" className={mode === 'increase' ? 'on' : ''} disabled={disabled} onClick={() => onMode('increase')}>
            증가
          </button>
        </div>
        <div className="input-wrap">
          <input inputMode="decimal" value={pct} disabled={disabled || mode === 'reset'} onChange={(e) => onPct(e.target.value.replace(/[^\d.]/g, ''))} />
          <span className="unit">%</span>
        </div>
      </div>
    </label>
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 수동 베팅 후 최소 잠금 시간 */
const MIN_LOCK = 400;

export function BetPanel({
  game,
  children,
  amount,
  amountText,
  setAmount,
  onBet,
  onPress,
  action,
  busy = false,
  locked = false,
  autoable = true,
  autoGap = 350,
  betLabel = '베팅',
  disabledReason,
  onTabChange,
  bar,
  concurrent = false,
}: {
  /** 결과를 기다리지 않고 짧은 간격만 두는 게임 (Plinko: 공 여러 개) */
  concurrent?: boolean;
  onTabChange?: (t: 'manual' | 'auto') => void;
  /** 모바일 하단 고정 바에 넣을 상황별 버튼 (진행형 게임 진행 중) */
  bar?: ReactNode;
  game: CasinoGame;
  children?: ReactNode;
  amount: number;
  amountText: string;
  setAmount: (v: string) => void;
  /** 베팅 실행. 애니메이션이 끝난 뒤 결과를 돌려준다 */
  onBet?: (amount: number) => Promise<BetOutcome | undefined>;
  /** 베팅 버튼을 누르는 순간(손가락이 닿을 때) — 클릭(손을 뗄 때)보다 빨리 소리를 내기 위해 */
  onPress?: () => void;
  /** 수동 탭의 버튼 영역을 대체 (진행형 게임) */
  action?: ReactNode;
  busy?: boolean;
  /** 게임 진행 중: 입력 잠금 */
  locked?: boolean;
  autoable?: boolean;
  autoGap?: number;
  betLabel?: string;
  disabledReason?: string;
}) {
  const [tab, setTabRaw] = useState<'manual' | 'auto'>('manual');
  const setTab = (t: 'manual' | 'auto') => {
    setTabRaw(t);
    onTabChange?.(t);
  };
  const [cfg, setCfg] = useState<AutoCfg>(() => {
    try {
      return { ...AUTO_DEFAULT, ...JSON.parse(localStorage.getItem('muffin-trade:auto:' + game) || '{}') };
    } catch {
      return AUTO_DEFAULT;
    }
  });
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [autoProfit, setAutoProfit] = useState(0);
  const stop = useRef(false);
  useEffect(() => localStorage.setItem('muffin-trade:auto:' + game, JSON.stringify(cfg)), [cfg, game]);
  useEffect(() => () => void (stop.current = true), []);
  const up = (p: Partial<AutoCfg>) => setCfg((c) => ({ ...c, ...p }));

  const runAuto = async () => {
    if (!onBet) return;
    stop.current = false;
    setRunning(true);
    setAutoProfit(0);
    const base = amount;
    let amt = base;
    let profit = 0;
    const total = Math.floor(Number(cfg.count) || 0);
    const sp = Number(cfg.stopProfit) || 0;
    const sl = Number(cfg.stopLoss) || 0;
    for (let i = 0; total === 0 || i < total; i++) {
      if (stop.current) break;
      setLeft(total ? total - i : null);
      const r = await onBet(autoAmount(amt));
      if (!r) break;
      profit += r.payout - r.amount;
      // 정지 버튼의 손익은 애니메이션이 끝나 결과가 공개될 때 반영
      const delta = r.payout - r.amount;
      whenRevealed(r.id, () => setAutoProfit((p) => p + delta));
      const win = r.payout > r.amount;
      const [mode, pct] = win ? [cfg.onWin, cfg.winPct] : [cfg.onLoss, cfg.lossPct];
      amt = mode === 'reset' ? base : amt * (1 + (Number(pct) || 0) / 100);
      setAmount(trim(autoAmount(amt)));
      if (sp > 0 && profit >= sp) break;
      if (sl > 0 && -profit >= sl) break;
      await sleep(autoGap);
    }
    setLeft(null);
    setRunning(false);
  };

  const inputsLocked = locked || running;
  const mobile = useIsMobile();
  const manual = tab === 'manual' || !autoable;

  // 수동 베팅 연타 방지: 결과 애니메이션이 끝날 때까지(최소 MIN_LOCK) 버튼을 잠근다
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const manualBet = async () => {
    betPress.at = performance.now();
    if (!onBet) return;
    // 플링코처럼 공이 동시에 여러 개 떨어지는 게임은 잠그지 않는다 (베팅은 play.ts 큐에서 순서대로 처리)
    if (concurrent) {
      void onBet(amount);
      return;
    }
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    const t0 = Date.now();
    try {
      await onBet(amount);
    } finally {
      await sleep(Math.max(0, MIN_LOCK - (Date.now() - t0)));
      pendingRef.current = false;
      setPending(false);
    }
  };

  const betBtn = (
    <button className="btn-bet" disabled={busy || pending || !!disabledReason} onClick={manualBet} onPointerDown={() => ((betPress.at = performance.now()), onPress?.())}>
      {disabledReason ?? betLabel}
    </button>
  );
  const autoBtn = running ? (
    <button className="btn-bet stop" onClick={() => (stop.current = true)}>
      자동 베팅 정지
      <small className={autoProfit >= 0 ? 'up' : 'down'}>
        {autoProfit >= 0 ? '+' : ''}
        {fmtUsd(autoProfit)}
      </small>
    </button>
  ) : (
    <button className="btn-bet" disabled={!!disabledReason || locked} onClick={runAuto}>
      {disabledReason ?? '자동 베팅 시작'}
    </button>
  );
  const primary = manual ? (action ?? betBtn) : autoBtn;

  // 데스크톱: 스페이스바로 베팅 (입력칸·버튼에 포커스가 없을 때)
  const spaceRef = useRef<() => void>();
  spaceRef.current = manual && !action && onBet && !busy && !disabledReason ? manualBet : undefined;
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, select, textarea, button, a')) return;
      if (!spaceRef.current) return;
      e.preventDefault();
      spaceRef.current();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  const showBarAmount = !bar && !inputsLocked;
  // 진행형 게임이 끝난 직전에 '계속' 누르던 손가락이 금액 입력을 눌러 키보드가 뜨지 않게 잠깐 막는다
  const hasBar = !!bar;
  const [cool, setCool] = useState(false);
  const prevBar = useRef(hasBar);
  useEffect(() => {
    if (prevBar.current && !hasBar) {
      setCool(true);
      const t = setTimeout(() => setCool(false), 900);
      prevBar.current = hasBar;
      return () => clearTimeout(t);
    }
    prevBar.current = hasBar;
  }, [hasBar]);
  const mobileBar = mobile
    ? createPortal(
        <div className="m-betbar">
          {bar ?? (
            <div className="mb-row">
              {showBarAmount && (
                <div className={'mb-amt-wrap' + (cool ? ' mb-cool' : '')}>
                  <MiniAmount value={amountText} onChange={setAmount} />
                </div>
              )}
              <div className="mb-main">{primary}</div>
            </div>
          )}
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="bet-panel">
      {autoable && (
        <div className="pill-tabs" role="tablist">
          <button className={tab === 'manual' ? 'on' : ''} onClick={() => !running && setTab('manual')} disabled={running}>
            수동
          </button>
          <button className={tab === 'auto' ? 'on' : ''} onClick={() => !locked && setTab('auto')} disabled={locked}>
            자동
          </button>
        </div>
      )}
      <div className="bp-amount">
        <AmountField value={amountText} onChange={setAmount} disabled={inputsLocked} />
      </div>
      {children}
      {!manual && (
        <>
          <NumField
            label="베팅 횟수"
            hint="0 = 무제한"
            value={running && left !== null ? String(left) : cfg.count}
            onChange={(v) => up({ count: v })}
            disabled={running}
            suffix={cfg.count === '0' ? '∞' : '회'}
          />
          <RuleField label="승리 시" mode={cfg.onWin} pct={cfg.winPct} onMode={(m) => up({ onWin: m })} onPct={(v) => up({ winPct: v })} disabled={running} />
          <RuleField label="패배 시" mode={cfg.onLoss} pct={cfg.lossPct} onMode={(m) => up({ onLoss: m })} onPct={(v) => up({ lossPct: v })} disabled={running} />
          <div className="field-pair">
            <NumField label="목표 수익 정지" value={cfg.stopProfit} onChange={(v) => up({ stopProfit: v })} disabled={running} suffix="USDT" />
            <NumField label="손실 한도 정지" value={cfg.stopLoss} onChange={(v) => up({ stopLoss: v })} disabled={running} suffix="USDT" />
          </div>
        </>
      )}
      {mobile ? (manual && action && bar ? <div className="bp-extra">{action}</div> : null) : primary}
      {!mobile && manual && !action && onBet && <span className="bp-hint">스페이스바로도 베팅할 수 있어요</span>}
      {mobileBar}
    </div>
  );
}

/** 모바일 베팅 바용 금액 입력 (½ · 2×) */
export function MiniAmount({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const bal = useGame((g) => g.balance);
  const n = Number(value) || 0;
  return (
    <div className="mb-amount">
      <button type="button" onClick={() => onChange(trim(n / 2))} aria-label="절반">
        ½
      </button>
      <input inputMode="decimal" value={value} onChange={(e) => onChange(centsInput(e.target.value))} aria-label="베팅 금액" />
      <button type="button" onClick={() => onChange(trim(Math.min(bal, MAX_BET, Math.max(n * 2, 0.01))))} aria-label="두 배">
        2×
      </button>
    </div>
  );
}
