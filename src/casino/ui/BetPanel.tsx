import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtUsd } from '../../lib/format';
import { useGame, type CasinoGame } from '../../ui';
import { I } from '../../components/Icons';
import { MAX_BET } from '../../engine/config';

export interface BetOutcome {
  amount: number;
  payout: number;
}

const amtKey = (g: string) => 'muffin-trade:bet:' + g;

/** 게임별 베팅 금액 (로컬 저장) */
export function useBetAmount(game: string) {
  const [v, setV] = useState(() => localStorage.getItem(amtKey(game)) ?? '10');
  useEffect(() => localStorage.setItem(amtKey(game), v), [game, v]);
  const n = Number(v);
  return [isFinite(n) && n >= 0 ? n : 0, v, setV] as const;
}

const trim = (n: number) => String(Math.floor(n * 1e8) / 1e8);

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
          <input inputMode="decimal" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} />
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

export function BetPanel({
  game,
  children,
  amount,
  amountText,
  setAmount,
  onBet,
  action,
  busy = false,
  locked = false,
  autoable = true,
  autoGap = 350,
  betLabel = '베팅',
  disabledReason,
  onTabChange,
}: {
  onTabChange?: (t: 'manual' | 'auto') => void;
  game: CasinoGame;
  children?: ReactNode;
  amount: number;
  amountText: string;
  setAmount: (v: string) => void;
  /** 베팅 실행. 애니메이션이 끝난 뒤 결과를 돌려준다 */
  onBet?: (amount: number) => Promise<BetOutcome | undefined>;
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
      const r = await onBet(Math.floor(amt * 1e8) / 1e8);
      if (!r) break;
      profit += r.payout - r.amount;
      setAutoProfit(profit);
      const win = r.payout > r.amount;
      const [mode, pct] = win ? [cfg.onWin, cfg.winPct] : [cfg.onLoss, cfg.lossPct];
      amt = mode === 'reset' ? base : amt * (1 + (Number(pct) || 0) / 100);
      setAmount(trim(amt));
      if (sp > 0 && profit >= sp) break;
      if (sl > 0 && -profit >= sl) break;
      await sleep(autoGap);
    }
    setLeft(null);
    setRunning(false);
  };

  const inputsLocked = locked || running;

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
      <AmountField value={amountText} onChange={setAmount} disabled={inputsLocked} />
      {children}
      {tab === 'manual' || !autoable ? (
        action ?? (
          <button className="btn-bet" disabled={busy || !!disabledReason} onClick={() => onBet?.(amount)}>
            {disabledReason ?? betLabel}
          </button>
        )
      ) : (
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
          {running ? (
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
          )}
        </>
      )}
    </div>
  );
}
