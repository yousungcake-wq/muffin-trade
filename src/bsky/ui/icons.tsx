/** 피드 전용 아이콘 (선 굵기 1.8, 24 격자) */
type P = { size?: number; className?: string };
const S = ({ size = 20, className, children, fill }: P & { children: React.ReactNode; fill?: boolean }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={fill ? 'currentColor' : 'none'}
    stroke={fill ? 'none' : 'currentColor'}
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden
  >
    {children}
  </svg>
);

export const BI = {
  Reply: (p: P) => (
    <S {...p}>
      <path d="M20 12.5c0 4.1-3.6 7.5-8 7.5-1.3 0-2.6-.3-3.7-.8L4 20l1-3.6A7.2 7.2 0 0 1 4 12.5C4 8.4 7.6 5 12 5s8 3.4 8 7.5Z" />
    </S>
  ),
  Repost: (p: P) => (
    <S {...p}>
      <path d="M17 2.5 20.5 6 17 9.5" />
      <path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6h13" />
      <path d="M7 21.5 3.5 18 7 14.5" />
      <path d="M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5h-13" />
    </S>
  ),
  Heart: (p: P) => (
    <S {...p}>
      <path d="M12 20.5s-7.5-4.6-9.2-9.3C1.7 8 3.6 4.5 7.2 4.5c2 0 3.5 1.1 4.8 2.9 1.3-1.8 2.8-2.9 4.8-2.9 3.6 0 5.5 3.5 4.4 6.7C19.5 15.9 12 20.5 12 20.5Z" />
    </S>
  ),
  HeartFill: (p: P) => (
    <S {...p} fill>
      <path d="M12 21.2s-8-4.8-9.9-9.8C.9 7.8 3 3.7 7.1 3.7c2.1 0 3.7 1.1 4.9 2.8 1.2-1.7 2.8-2.8 4.9-2.8 4.1 0 6.2 4.1 5 7.7-1.9 5-9.9 9.8-9.9 9.8Z" />
    </S>
  ),
  Share: (p: P) => (
    <S {...p}>
      <path d="M12 3v12" />
      <path d="m7.5 7.5 4.5-4.5 4.5 4.5" />
      <path d="M5 13v5.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V13" />
    </S>
  ),
  More: (p: P) => (
    <S {...p} fill>
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </S>
  ),
  Home: (p: P) => (
    <S {...p}>
      <path d="M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 19Z" />
    </S>
  ),
  HomeFill: (p: P) => (
    <S {...p} fill>
      <path d="M12 2.6 2.7 10.3V19A2.5 2.5 0 0 0 5.2 21.5h4.3v-6.5h5v6.5h4.3a2.5 2.5 0 0 0 2.5-2.5v-8.7Z" />
    </S>
  ),
  Globe: (p: P) => (
    <S {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3Z" />
    </S>
  ),
  Sliders: (p: P) => (
    <S {...p}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </S>
  ),
  User: (p: P) => (
    <S {...p}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20.5c.8-3.8 4-6 8-6s7.2 2.2 8 6" />
    </S>
  ),
  Exit: (p: P) => (
    <S {...p}>
      <path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14" />
      <path d="M10 8 6 12l4 4M6 12h10" />
    </S>
  ),
  Pen: (p: P) => (
    <S {...p}>
      <path d="M4 20h4L19.5 8.5a2.8 2.8 0 0 0-4-4L4 16Z" />
      <path d="m13.5 6.5 4 4" />
    </S>
  ),
  Back: (p: P) => (
    <S {...p}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </S>
  ),
  Close: (p: P) => (
    <S {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </S>
  ),
  Menu: (p: P) => (
    <S {...p}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </S>
  ),
  Play: (p: P) => (
    <S {...p} fill>
      <path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5Z" />
    </S>
  ),
  Mute: (p: P) => (
    <S {...p}>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </S>
  ),
  Sound: (p: P) => (
    <S {...p}>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" />
      <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />
    </S>
  ),
  Download: (p: P) => (
    <S {...p}>
      <path d="M12 3.5v11.5M7 10.5l5 5 5-5M4.5 19.5h15" />
    </S>
  ),
  Search: (p: P) => (
    <S {...p}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </S>
  ),
  Chat: (p: P) => (
    <S {...p}>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5 4Z" />
    </S>
  ),
  ChatFill: (p: P) => (
    <S {...p} fill>
      <path d="M5.5 3h13A2.5 2.5 0 0 1 21 5.5v10a2.5 2.5 0 0 1-2.5 2.5H9.4l-5.8 4.6A.4.4 0 0 1 3 22.3V5.5A2.5 2.5 0 0 1 5.5 3Z" />
    </S>
  ),
  Send: (p: P) => (
    <S {...p}>
      <path d="M4 12 20.5 4 16 20.5l-4-6.5Z" />
      <path d="m12 14 8.5-10" />
    </S>
  ),
  EyeOff: (p: P) => (
    <S {...p}>
      <path d="M3 3l18 18M10.6 5.2A10 10 0 0 1 12 5c5 0 8.5 4.2 9.5 7a12 12 0 0 1-2.8 3.9M6.5 6.6C4.4 8 3 10.2 2.5 12c1 2.8 4.5 7 9.5 7 1.8 0 3.4-.5 4.8-1.3" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </S>
  ),
  UserPlus: (p: P) => (
    <S {...p}>
      <circle cx="10" cy="8" r="4" />
      <path d="M2.5 20.5c.8-3.8 3.8-6 7.5-6 1.5 0 2.9.4 4 1M18.5 13v7M15 16.5h7" />
    </S>
  ),
  UserMinus: (p: P) => (
    <S {...p}>
      <circle cx="10" cy="8" r="4" />
      <path d="M2.5 20.5c.8-3.8 3.8-6 7.5-6 1.5 0 2.9.4 4 1M15 16.5h7" />
    </S>
  ),
  Down: (p: P) => (
    <S {...p}>
      <path d="M12 4v15M6 13l6 6 6-6" />
    </S>
  ),
  Hide: (p: P) => (
    <S {...p}>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M8 12h8" />
    </S>
  ),
  BellOff: (p: P) => (
    <S {...p}>
      <path d="M3 3l18 18M18 14V10a6 6 0 0 0-9.3-5M6 10v4l-2 3h13M10 20a2 2 0 0 0 4 0" />
    </S>
  ),
  Block: (p: P) => (
    <S {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.7 5.7l12.6 12.6" />
    </S>
  ),
  Muffin: (p: P) => (
    <S {...p}>
      <path d="M5 12.5a7 7 0 0 1 14 0c1.3.3 2 1.3 2 2.3 0 1.3-1.1 2.2-2.4 2.2H5.4C4.1 17 3 16.1 3 14.8c0-1 .7-2 2-2.3Z" />
      <path d="M6 17l1.2 4h9.6l1.2-4M12 5.5V3.5M10 9.5h.01M14 10.5h.01" />
    </S>
  ),
  Play2: (p: P) => (
    <S {...p} fill>
      <path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5Z" />
    </S>
  ),
  Pause: (p: P) => (
    <S {...p} fill>
      <rect x="6" y="4.5" width="4" height="15" rx="1.2" />
      <rect x="14" y="4.5" width="4" height="15" rx="1.2" />
    </S>
  ),
  Expand: (p: P) => (
    <S {...p}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </S>
  ),
  Hash: (p: P) => (
    <S {...p}>
      <path d="M9 3.5 7 20.5M17 3.5l-2 17M4 9h16.5M3.5 15H20" />
    </S>
  ),
  Feed: (p: P) => (
    <S {...p}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M8 9h8M8 13h8M8 17h4" />
    </S>
  ),
  Plus: (p: P) => (
    <S {...p}>
      <path d="M12 5v14M5 12h14" />
    </S>
  ),
  Check: (p: P) => (
    <S {...p}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </S>
  ),
  Link: (p: P) => (
    <S {...p}>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
    </S>
  ),
  Refresh: (p: P) => (
    <S {...p}>
      <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4" />
    </S>
  ),
  Logout: (p: P) => (
    <S {...p}>
      <path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10" />
      <path d="m15 8 4 4-4 4M19 12H9" />
    </S>
  ),
  /** 피드 표식 (구름 + 반짝임, MuffinX 자체 그림) */
  Sky: (p: P) => (
    <svg width={p.size ?? 24} height={p.size ?? 24} viewBox="0 0 32 32" className={p.className} aria-hidden>
      <defs>
        <linearGradient id="bsky-sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5ab4ff" />
          <stop offset="1" stopColor="#1365e6" />
        </linearGradient>
      </defs>
      <path d="M9 24.5h14.5a5.5 5.5 0 0 0 .6-11A7.5 7.5 0 0 0 9.8 11 6.8 6.8 0 0 0 9 24.5Z" fill="url(#bsky-sky)" />
      <path d="M24.5 3.5l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9Z" fill="#c6f432" />
    </svg>
  ),
};
