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
  Home: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 11 12 4l8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5z" />
    </svg>
  ),
  Dice: (p: P) => (
    <svg {...base(p)}>
      <rect x="4" y="4" width="16" height="16" rx="3.5" />
      <circle cx="9" cy="9" r="1.1" fill="currentColor" />
      <circle cx="15" cy="15" r="1.1" fill="currentColor" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" />
    </svg>
  ),
  Yacht: (p: P) => (
    <svg {...base(p)}>
      <rect x="2.5" y="8.5" width="11" height="11" rx="2.6" />
      <path d="M10.5 8.5V6.6a2.6 2.6 0 0 1 2.6-2.6h5.8a2.6 2.6 0 0 1 2.6 2.6v5.8a2.6 2.6 0 0 1-2.6 2.6h-5.4" />
      <circle cx="6" cy="12" r="0.9" fill="currentColor" />
      <circle cx="10" cy="16" r="0.9" fill="currentColor" />
      <circle cx="8" cy="14" r="0.9" fill="currentColor" />
      <circle cx="16" cy="7.4" r="0.9" fill="currentColor" />
      <circle cx="18.4" cy="11.4" r="0.9" fill="currentColor" />
    </svg>
  ),
  Pack: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 4.5h14l-1 3H6z" />
      <rect x="5" y="7.5" width="14" height="13" rx="2" />
      <path d="M9 12.5h6M9 16h4" />
    </svg>
  ),
  Gems: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 9.5 6 6h5l3 3.5-5.5 6z" />
      <path d="M12.5 15 16 11h3.5l2 2.6-5 6.4-3.5-4.5" />
    </svg>
  ),
  Drill: (p: P) => (
    <svg {...base(p)}>
      <rect x="8" y="2.5" width="8" height="6" rx="1.5" />
      <path d="M9 8.5h6l-1 4H10zM10 12.5h4L12 21.5z" />
      <path d="M10.5 15l3-1M11 17.6l2-0.7" />
    </svg>
  ),
  Gem: (p: P) => (
    <svg {...base(p)}>
      <path d="M7 4h10l4 5-9 11L3 9z" />
      <path d="M3 9h18M9 4l3 16M15 4l-3 16" />
    </svg>
  ),
  Bomb: (p: P) => (
    <svg {...base(p)}>
      <circle cx="11" cy="14" r="6.5" />
      <path d="m15.5 9.5 2-2M17 5l1-1M19.5 7.5l1-.5M17.5 3.5V2" />
    </svg>
  ),
  Target: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r=".8" fill="currentColor" />
    </svg>
  ),
  Cards: (p: P) => (
    <svg {...base(p)}>
      <rect x="8" y="5" width="11" height="15" rx="2" />
      <path d="M8 7.5 5.6 8.2a1.5 1.5 0 0 0-1 1.8l2.7 9.6" />
      <path d="m13.5 10.5 1.5 2-1.5 2-1.5-2z" />
    </svg>
  ),
  Chip: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M6 18l2.1-2.1M15.9 8.1 18 6" />
    </svg>
  ),
  Spade: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3.5c-3 3.6-7 6.4-7 10a3.6 3.6 0 0 0 6.2 2.5L10 20.5h4l-1.2-4.5a3.6 3.6 0 0 0 6.2-2.5c0-3.6-4-6.4-7-10z" />
    </svg>
  ),
  Plinko: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="5" r="1" fill="currentColor" />
      <circle cx="9" cy="10" r="1" fill="currentColor" />
      <circle cx="15" cy="10" r="1" fill="currentColor" />
      <circle cx="6" cy="15" r="1" fill="currentColor" />
      <circle cx="12" cy="15" r="1" fill="currentColor" />
      <circle cx="18" cy="15" r="1" fill="currentColor" />
      <path d="M4 20h16" />
    </svg>
  ),
  Keno: (p: P) => (
    <svg {...base(p)}>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16" />
    </svg>
  ),
  Rocket: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 20 9.5 14.5" />
      <path d="M5 19c2-6 5-11 15-15-4 10-9 13-15 15Z" />
      <path d="M14 10h.01" />
    </svg>
  ),
  Chicken: (p: P) => (
    <svg {...base(p)}>
      <path d="M8 20h8M10 17v3M14 17v3" />
      <path d="M6 11a6 6 0 0 1 12 0c0 3.5-2.7 6-6 6s-6-2.5-6-6Z" />
      <path d="M10 5.5c0-1.4 1-2.5 2-2.5s2 1.1 2 2.5M18 10l2.5 1-2.5 1" />
      <path d="M14.5 9h.01" />
    </svg>
  ),
  Mole: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 20h18" />
      <path d="M6 20v-6a6 6 0 0 1 12 0v6" />
      <path d="M10 12h.01M14 12h.01M11 15.5h2" />
    </svg>
  ),
  Coin: (p: P) => (
    <svg {...base(p)}>
      <ellipse cx="12" cy="12" rx="8.5" ry="8.5" />
      <ellipse cx="12" cy="12" rx="5" ry="5" />
      <path d="M12 9.5v5" />
    </svg>
  ),
  Snake: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 19c0-3 3-4 7-4s7-1 7-4-3-4-7-4-6-1-6-3" />
      <path d="M6 4h3.5" />
      <path d="M17.5 19H5" />
    </svg>
  ),
  User: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  ),
  Cylinder: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="12" cy="6.6" r="1.9" />
      <circle cx="16.7" cy="9.3" r="1.9" />
      <circle cx="16.7" cy="14.7" r="1.9" />
      <circle cx="12" cy="17.4" r="1.9" />
      <circle cx="7.3" cy="14.7" r="1.9" />
      <circle cx="7.3" cy="9.3" r="1.9" />
    </svg>
  ),
  Balloon: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 16c-3.6 0-6-3.2-6-6.5a6 6 0 0 1 12 0c0 3.3-2.4 6.5-6 6.5Z" />
      <path d="m11 16 1 1.5 1-1.5M12 17.5c0 2-1.5 2-1.5 4" />
      <path d="M9.2 8.5a3 3 0 0 1 2-2" />
    </svg>
  ),
  Slot: (p: P) => (
    <svg {...base(p)}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M9 5v14M15 5v14" />
      <path d="M5.2 12h1.6M11.2 12h1.6M17.2 12h1.6" />
    </svg>
  ),
  Binary: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 17 9 11l4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  ),
  Shield: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  ),
  Clock: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l2.5 2" />
    </svg>
  ),
  Refresh: (p: P) => (
    <svg {...base(p)}>
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20 4v4h-4" />
    </svg>
  ),
  Sidebar: (p: P) => (
    <svg {...base(p)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9 4.5v15" />
    </svg>
  ),
  Shuffle: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 7h3c4 0 6 10 10 10h3M4 17h3c1.5 0 2.6-1.3 3.6-3M14 9.5c.9-1.4 1.8-2.5 3-2.5h3" />
      <path d="m18 4 2.5 3-2.5 3M18 14l2.5 3-2.5 3" />
    </svg>
  ),
  Trash: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />
    </svg>
  ),
  Skip: (p: P) => (
    <svg {...base(p)}>
      <path d="m6 6 7 6-7 6zM17 6v12" />
    </svg>
  ),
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
  Sprout: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 20v-8" />
      <path d="M12 12c0-3.5-2.6-6-6.5-6 0 3.6 2.6 6 6.5 6z" />
      <path d="M12 14c0-3.2 2.4-5.5 6.5-5.5 0 3.3-2.4 5.5-6.5 5.5z" />
      <path d="M7 20h10" />
    </svg>
  ),
  /** 피드 (구름) */
  Feed: (p: P) => (
    <svg {...base(p)}>
      <path d="M7.5 18.5h10a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.4-1.6A4.8 4.8 0 0 0 7.5 18.5z" />
    </svg>
  ),
  Droplet: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z" />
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
  Eye: (p: P) => (
    <svg {...base(p)}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  EyeOff: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  ),
  Lock: (p: P) => (
    <svg {...base(p)}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2" />
    </svg>
  ),
  Share: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 15V4M8 8l4-4 4 4" />
      <path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6" />
    </svg>
  ),
  Download: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 4v11M8 11l4 4 4-4" />
      <path d="M5 19h14" />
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
  Volume: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  ),
  Mute: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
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
  Flame: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3c.5 3.5 4.5 5.5 4.5 10a4.5 4.5 0 0 1-9 0c0-2 1-3.5 2-4.5.3 1.5 1 2.5 2 3 0-3-1-5.5.5-8.5z" />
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
  ChevronRight: (p: P) => (
    <svg {...base(p)}>
      <path d="m10 7 5 5-5 5" />
    </svg>
  ),
  ChevronLeft: (p: P) => (
    <svg {...base(p)}>
      <path d="m14 7-5 5 5 5" />
    </svg>
  ),
  More: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="5.5" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="18.5" r="1" fill="currentColor" />
    </svg>
  ),
  External: (p: P) => (
    <svg {...base(p)}>
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  ),
  Globe: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5s-1.1 5.9-3.6 8.5c-2.5-2.6-3.6-5.4-3.6-8.5s1.1-5.9 3.6-8.5z" />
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

/** MuffinX 로고 마크 — 연두 타일 위 머핀 실루엣, 컵 주름 자리에 X */
/** 머핀 실루엣: 구름처럼 둥근 윗부분 셋 + 컵 (32×32 기준) */
export function MuffinShape({ fill }: { fill: string }) {
  return (
    <g fill={fill}>
      <circle cx="10" cy="14" r="4.4" />
      <circle cx="16" cy="11" r="5.4" />
      <circle cx="22" cy="14" r="4.4" />
      <rect x="5.6" y="13.4" width="20.8" height="4.8" rx="2.4" />
      <path d="M8.4 19.6h15.2l-1.8 6.8a2 2 0 0 1-1.9 1.5h-7.8a2 2 0 0 1-1.9-1.5z" />
    </g>
  );
}

export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#a6e43c" />
      <MuffinShape fill="#13200a" />
      <path d="m13.2 21.6 5.6 4.2M18.8 21.6l-5.6 4.2" stroke="#a6e43c" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="logo">
      <LogoMark size={compact ? 30 : 26} />
      {!compact && (
        <span className="wordmark">
          Muffin<b>X</b>
        </span>
      )}
    </span>
  );
}
