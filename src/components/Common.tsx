import { useEffect, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { dismissToast, toasts } from '../engine/store';
import { I } from './Icons';

export function Modal({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            <I.Close size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

const TOAST_ICON = { success: I.Check, info: I.Info, warn: I.Alert, danger: I.Alert };

export function Toasts() {
  const list = useStore(toasts, (t) => t);
  return (
    <div className="toasts" aria-live="polite">
      {list.map((t) => {
        const Icon = TOAST_ICON[t.kind];
        return (
          <div key={t.id} className={'toast ' + t.kind} role="button" title="눌러서 닫기" onClick={() => dismissToast(t.id)}>
            <Icon size={16} />
            <span>{t.text}</span>
          </div>
        );
      })}
    </div>
  );
}

/** 점선 밑줄 용어 라벨 (툴팁) */
export function Term({ children, tip }: { children: ReactNode; tip: string }) {
  return (
    <span className="term" title={tip} tabIndex={0}>
      {children}
    </span>
  );
}

export function Row({ label, value, cls }: { label: ReactNode; value: ReactNode; cls?: string }) {
  return (
    <div className="kv">
      <span className="muted">{label}</span>
      <span className={cls}>{value}</span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <I.Empty />
      <span>{children}</span>
    </div>
  );
}

export function Seg<T extends string>({
  items,
  value,
  onChange,
  className = '',
}: {
  items: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={'seg ' + className} role="tablist">
      {items.map((it) => (
        <button key={it.value} role="tab" aria-selected={it.value === value} className={it.value === value ? 'on' : ''} onClick={() => onChange(it.value)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  right,
}: {
  items: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  right?: ReactNode;
}) {
  return (
    <div className="tabs" role="tablist">
      {items.map((it) => (
        <button key={it.value} role="tab" aria-selected={it.value === value} className={it.value === value ? 'on' : ''} onClick={() => onChange(it.value)}>
          {it.label}
        </button>
      ))}
      {right && <div className="tabs-right">{right}</div>}
    </div>
  );
}
