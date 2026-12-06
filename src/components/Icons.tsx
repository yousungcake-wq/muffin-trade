import type { SVGProps } from 'react';

// 1.5px 선 아이콘 세트 (24 그리드). UI 크롬에는 이모지 대신 이것만 사용.
type P = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 16, ...rest }: P) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...rest,
  };
}

export const I = {
  Chart: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 4v16h16" />
      <path d="M8 14v3M12 9v8M16 11v6M20 6v11" />
    </svg>
  ),
  Candles: (p: P) => (
    <svg {...base(p)}>
      <path d="M7 3v4M7 17v4M17 5v3M17 16v3" />
      <rect x="4.5" y="7" width="5" height="10" rx="1" />
      <rect x="14.5" y="8" width="5" height="8" rx="1" />
    </svg>
  ),
  Book: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 4h14v16H5z" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  ),
  Wallet: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 7a2 2 0 0 1 2-2h11v4" />
      <path d="M4 7v10a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2Z" />
      <circle cx="16" cy="14" r="1" fill="currentColor" />
    </svg>
  ),
  Building: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 20h16M6 20V8l6-4 6 4v12" />
      <path d="M10 20v-4h4v4M9 10h.01M15 10h.01M9 13h.01M15 13h.01" />
    </svg>
  ),
  Gift: (p: P) => (
    <svg {...base(p)}>
      <rect x="4" y="9" width="16" height="11" rx="1.5" />
      <path d="M3 9h18M12 9v11M12 9c-1.5-3-5-3.5-5-1.5S10 9 12 9Zm0 0c1.5-3 5-3.5 5-1.5S14 9 12 9Z" />
    </svg>
  ),
  Calendar: (p: P) => (
    <svg {...base(p)}>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M9 3v4M15 3v4M9.5 14.5l1.8 1.8 3.5-3.5" />
    </svg>
  ),
  Receipt: (p: P) => (
    <svg {...base(p)}>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </svg>
  ),
  Menu: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  ),
  Close: (p: P) => (
    <svg {...base(p)}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  Star: (p: P) => (
    <svg {...base(p)}>
      <path d="m12 4 2.5 5 5.5.8-4 3.9.9 5.5L12 16.6l-4.9 2.6.9-5.5-4-3.9 5.5-.8z" />
    </svg>
  ),
  Settings: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  Signal: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 19v-3M10 19v-6M15 19v-9M20 19V7" />
    </svg>
  ),
  Info: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </svg>
  ),
  Check: (p: P) => (
    <svg {...base(p)}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  ),
  Alert: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5h.01" />
    </svg>
  ),
  Plus: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  ),
  ArrowUp: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  ),
  ArrowDown: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  ),
  ArrowRight: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  ),
  Caret: ({ size = 10, ...p }: P) => (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden {...p}>
      <path d="M1.5 3.5h7L5 7.5z" fill="currentColor" />
    </svg>
  ),
  Chevron: (p: P) => (
    <svg {...base(p)}>
      <path d="m7 10 5 5 5-5" />
    </svg>
  ),
  Search: (p: P) => (
    <svg {...base(p)}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </svg>
  ),
  Github: (p: P) => (
    <svg {...base(p)}>
      <path d="M9 19c-4 1.3-4-2-6-2.5M15 21v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
    </svg>
  ),
  // 주문서 보기 모드
  BookBoth: (p: P) => (
    <svg {...base({ ...p, strokeWidth: 0 })}>
      <rect x="3" y="3" width="7" height="8" rx="1" fill="var(--down)" />
      <rect x="3" y="13" width="7" height="8" rx="1" fill="var(--up)" />
      <path d="M13 4h8M13 8h8M13 16h8M13 20h8" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  BookBids: (p: P) => (
    <svg {...base({ ...p, strokeWidth: 0 })}>
      <rect x="3" y="3" width="7" height="18" rx="1" fill="var(--up)" />
      <path d="M13 4h8M13 9h8M13 15h8M13 20h8" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  BookAsks: (p: P) => (
    <svg {...base({ ...p, strokeWidth: 0 })}>
      <rect x="3" y="3" width="7" height="18" rx="1" fill="var(--down)" />
      <path d="M13 4h8M13 9h8M13 15h8M13 20h8" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  Empty: ({ size = 56, ...p }: P) => (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden {...p}>
      <rect x="10" y="14" width="30" height="38" rx="3" stroke="#3a3a3c" strokeWidth="1.5" />
      <path d="M17 24h16M17 31h16M17 38h9" stroke="#3a3a3c" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="42" cy="38" r="9" stroke="#57534e" strokeWidth="1.5" />
      <path d="m48.5 44.5 6 6" stroke="#57534e" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
};

/** Muffin 로고 마크 — 돔 + 주름진 컵 */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="mf-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7e2c4" />
          <stop offset="1" stopColor="#dca46a" />
        </linearGradient>
      </defs>
      <path d="M5 15.5C5 9.2 9.9 4.5 16 4.5s11 4.7 11 11H5Z" fill="url(#mf-g)" />
      <path d="M7 18h18l-2.4 9.5H9.4z" fill="url(#mf-g)" />
      <path d="M12.6 18.6v8.4M16 18.6v8.4M19.4 18.6v8.4" stroke="#000" strokeWidth="1.6" />
      <circle cx="16" cy="3.6" r="1.6" fill="#f56c6a" />
    </svg>
  );
}

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="logo">
      <LogoMark size={compact ? 28 : 22} />
      {!compact && <span className="wordmark">MUFFIN</span>}
    </span>
  );
}
