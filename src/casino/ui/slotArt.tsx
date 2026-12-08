/**
 * 슬롯 그림 라이브러리 (64×64, 평면 + 하이라이트). 그라디언트 id 를 쓰지 않아 한 화면에 몇 개를 그려도 충돌하지 않는다.
 * 색은 테마가 넘긴다: c = 주색, d = 어두운 색, l = 밝은 색.
 */
import type { ReactElement } from 'react';

type El = ReactElement;
const HL = 'rgba(255,255,255,.5)';
const HL2 = 'rgba(255,255,255,.28)';

// ── 보석 · 귀금속 ────────────────────────────────────────────
export const gem = (c: string, d: string): El => (
  <g>
    <path d="M12 24 21 11h22l9 13-20 31z" fill={c} />
    <path d="M12 24h40L32 55z" fill={d} opacity=".45" />
    <path d="M21 11h11l-5 13H12z" fill={HL} />
    <path d="M21 11l6 13 5-13 5 13 6-13M12 24h40M27 24l5 31 5-31" fill="none" stroke={HL2} strokeWidth="1.4" />
  </g>
);

export const emerald = (c: string, d: string): El => (
  <g>
    <path d="M20 9h24l9 9v28l-9 9H20l-9-9V18z" fill={d} />
    <path d="M23 15h18l6 6v22l-6 6H23l-6-6V21z" fill={c} />
    <path d="M27 21h10l4 4v14l-4 4H27l-4-4V25z" fill={c} stroke={HL2} strokeWidth="1.2" />
    <path d="M20 9h24l-3 6H23zM11 18l6 3v22l-6 3z" fill={HL} opacity=".7" />
  </g>
);

export const heartGem = (c: string, d: string): El => (
  <g>
    <path d="M32 55C10 40 7 23 17 16c7-5 13-2 15 4 2-6 8-9 15-4 10 7 7 24-15 39z" fill={c} />
    <path d="M32 55C44 46 52 36 52 26c0 0-6 6-20 6v23z" fill={d} opacity=".45" />
    <path d="M17 16c7-5 13-2 15 4l-6 8-12-4c0-3 1-6 3-8z" fill={HL} />
    <path d="M26 28h12M32 20v35" stroke={HL2} strokeWidth="1.2" />
  </g>
);

export const teardrop = (c: string, d: string): El => (
  <g>
    <path d="M32 7C22 22 15 31 15 40a17 17 0 0 0 34 0c0-9-7-18-17-33z" fill={c} />
    <path d="M32 57a17 17 0 0 0 17-17c0-4-1-7-3-10-3 10-9 19-14 27z" fill={d} opacity=".45" />
    <path d="M28 18c-5 8-8 14-8 20" fill="none" stroke={HL} strokeWidth="4" strokeLinecap="round" />
    <path d="M32 7v50M16 40h32" stroke={HL2} strokeWidth="1.2" />
  </g>
);

export const crown = (c: string, d: string, j1 = '#ff3b6b', j2 = '#3bb3ff'): El => (
  <g>
    <path d="M10 44 8 18l13 12 11-18 11 18 13-12-2 26z" fill={c} />
    <path d="M32 12 43 30l13-12-2 26H32z" fill={d} opacity=".3" />
    <rect x="10" y="42" width="44" height="10" rx="3" fill={d} />
    <circle cx="8" cy="17" r="3.5" fill={c} />
    <circle cx="32" cy="11" r="3.5" fill={c} />
    <circle cx="56" cy="17" r="3.5" fill={c} />
    <circle cx="21" cy="47" r="3" fill={j1} />
    <circle cx="32" cy="47" r="3.5" fill={j2} />
    <circle cx="43" cy="47" r="3" fill={j1} />
    <path d="M12 40 10 22l9 9" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const goldBar = (c: string, d: string, l: string): El => (
  <g>
    <path d="M10 54h40l8-10H18z" fill="#000" opacity=".2" />
    <path d="M6 30l8-10h42l-8 10z" fill={l} />
    <path d="M6 30h42v16H6z" fill={c} />
    <path d="M48 30l8-10v16l-8 10z" fill={d} />
    <text x="27" y="42" textAnchor="middle" fontSize="8" fontWeight="900" fill={d}>
      999.9
    </text>
    <path d="M10 33h22" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </g>
);

export const coin = (c: string, d: string, label = '$'): El => (
  <g>
    <circle cx="32" cy="34" r="23" fill={d} />
    <circle cx="32" cy="31" r="23" fill={c} />
    <circle cx="32" cy="31" r="17" fill="none" stroke={d} strokeWidth="2.5" />
    <text x="32" y="40" textAnchor="middle" fontSize="24" fontWeight="900" fill={d}>
      {label}
    </text>
    <path d="M17 22a17 17 0 0 1 12-8" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const coinHole = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="34" r="23" fill={d} />
    <circle cx="32" cy="31" r="23" fill={c} />
    <rect x="25" y="24" width="14" height="14" fill={d} />
    <circle cx="32" cy="31" r="17" fill="none" stroke={d} strokeWidth="1.5" />
    <path d="M32 11v5M32 46v5M12 31h5M47 31h5" stroke={d} strokeWidth="2.5" />
    <path d="M17 22a17 17 0 0 1 12-8" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const moneyBag = (c: string, d: string, mark = '$'): El => (
  <g>
    <path d="M23 22C10 33 11 56 32 56s22-23 9-34z" fill={c} />
    <path d="M41 22c9 8 11 22 3 30-3 3-7 4-12 4 14-6 14-22 9-34z" fill={d} opacity=".4" />
    <path d="M22 10c4 3 16 3 20 0l-4 12H26z" fill={c} />
    <rect x="24" y="20" width="16" height="5" rx="2.5" fill={d} />
    <text x="32" y="47" textAnchor="middle" fontSize="20" fontWeight="900" fill={d}>
      {mark}
    </text>
    <path d="M19 34c1-4 3-7 5-9" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const bills = (c: string, d: string): El => (
  <g>
    <rect x="9" y="22" width="46" height="26" rx="3" fill={d} transform="rotate(-10 32 35)" />
    <rect x="9" y="18" width="46" height="26" rx="3" fill={c} transform="rotate(6 32 31)" />
    <g transform="rotate(6 32 31)">
      <rect x="13" y="22" width="38" height="18" rx="2" fill="none" stroke={d} strokeWidth="1.5" />
      <circle cx="32" cy="31" r="7" fill={d} opacity=".25" />
      <text x="32" y="36" textAnchor="middle" fontSize="13" fontWeight="900" fill={d}>
        $
      </text>
    </g>
  </g>
);

export const ring = (c: string, d: string, g: string): El => (
  <g>
    <circle cx="32" cy="40" r="15" fill="none" stroke={d} strokeWidth="7" />
    <circle cx="32" cy="39" r="15" fill="none" stroke={c} strokeWidth="5" />
    <path d="M20 31a15 15 0 0 1 8-6" fill="none" stroke={HL} strokeWidth="2" strokeLinecap="round" />
    <path d="M22 18 27 9h10l5 9-10 10z" fill={g} />
    <path d="M22 18h20L32 28z" fill="#000" opacity=".15" />
    <path d="M27 9h5l-3 9h-7z" fill={HL} />
  </g>
);

export const watch = (c: string, d: string): El => (
  <g>
    <rect x="24" y="4" width="16" height="16" rx="3" fill={d} />
    <rect x="24" y="44" width="16" height="16" rx="3" fill={d} />
    <circle cx="32" cy="32" r="18" fill={c} />
    <circle cx="32" cy="32" r="13.5" fill="#fff" />
    <path d="M32 32V22M32 32l7 4" stroke="#222" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="32" cy="32" r="2" fill={d} />
    <rect x="49" y="29" width="4" height="6" rx="1" fill={c} />
    <path d="M18 26a14 14 0 0 1 6-7" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const trophy = (c: string, d: string): El => (
  <g>
    <path d="M18 14h-7c0 10 4 15 10 16M46 14h7c0 10-4 15-10 16" fill="none" stroke={d} strokeWidth="4" />
    <path d="M18 10h28v12c0 10-6 16-14 16s-14-6-14-16z" fill={c} />
    <path d="M38 10h8v12c0 10-6 16-14 16 6-3 6-12 6-28z" fill={d} opacity=".35" />
    <rect x="28" y="37" width="8" height="8" fill={d} />
    <rect x="19" y="45" width="26" height="9" rx="2" fill={c} />
    <path d="M22 14v8c0 4 1 7 3 9" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const vault = (c: string, d: string): El => (
  <g>
    <rect x="6" y="6" width="52" height="52" rx="8" fill={d} />
    <circle cx="32" cy="32" r="20" fill={c} />
    <circle cx="32" cy="32" r="14" fill="none" stroke={d} strokeWidth="2" />
    {[0, 60, 120, 180, 240, 300].map((a) => (
      <rect key={a} x="30.5" y="13" width="3" height="10" rx="1.5" fill={d} transform={`rotate(${a} 32 32)`} />
    ))}
    <circle cx="32" cy="32" r="5" fill={d} />
    <path d="M17 24a17 17 0 0 1 9-9" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const vipCard = (c: string, d: string): El => (
  <g>
    <rect x="6" y="15" width="52" height="34" rx="5" fill={d} />
    <rect x="9" y="18" width="46" height="28" rx="3.5" fill="none" stroke={c} strokeWidth="1.2" opacity=".7" />
    <rect x="13" y="24" width="10" height="8" rx="1.5" fill={c} />
    <text x="42" y="40" textAnchor="middle" fontSize="14" fontWeight="900" fill={c} letterSpacing="1">
      VIP
    </text>
    <path d="M8 26 20 15h10L8 36z" fill={HL2} opacity=".5" />
  </g>
);

// ── 술 · 사치품 ──────────────────────────────────────────────
export const champagne = (c: string, d: string): El => (
  <g>
    <path d="M24 6h16l-2 26c0 5-3 8-6 8s-6-3-6-8z" fill="rgba(255,255,255,.25)" stroke="#fff" strokeWidth="1.5" />
    <path d="M25 16h14l-1 16c0 4-3 6-6 6s-6-2-6-6z" fill={c} />
    <circle cx="30" cy="24" r="1.4" fill="#fff" />
    <circle cx="34" cy="29" r="1.1" fill="#fff" />
    <circle cx="32" cy="20" r="1" fill="#fff" />
    <rect x="31" y="40" width="2.5" height="12" fill="#fff" />
    <ellipse cx="32" cy="54" rx="10" ry="3" fill="#fff" />
    <path d="M26 9l-1 18" stroke={HL} strokeWidth="2" strokeLinecap="round" />
    <ellipse cx="32" cy="16" rx="7" ry="1.5" fill={d} opacity=".5" />
  </g>
);

export const bottle = (c: string, d: string, foil: string): El => (
  <g>
    <path d="M27 4h10v12c6 4 9 9 9 16v24a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4V32c0-7 3-12 9-16z" fill={d} />
    <path d="M27 4h10v12H27z" fill={foil} />
    <rect x="20" y="34" width="24" height="14" rx="2" fill={c} />
    <text x="32" y="44" textAnchor="middle" fontSize="7" fontWeight="900" fill={d}>
      BRUT
    </text>
    <path d="M23 26c1-3 3-6 6-8" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const cocktail = (c: string, d: string): El => (
  <g>
    <path d="M10 12h44L32 36z" fill="rgba(255,255,255,.25)" stroke="#fff" strokeWidth="1.5" />
    <path d="M15 16h34L32 32z" fill={c} />
    <rect x="31" y="35" width="2.5" height="15" fill="#fff" />
    <ellipse cx="32" cy="52" rx="11" ry="3" fill="#fff" />
    <path d="M38 6 30 24" stroke={d} strokeWidth="1.5" />
    <circle cx="36" cy="12" r="4" fill="#7ec850" />
    <circle cx="35" cy="11" r="1.2" fill="#d33" />
    <path d="M17 16h8" stroke={HL} strokeWidth="2" strokeLinecap="round" />
  </g>
);

export const sunglasses = (c: string, d: string): El => (
  <g>
    <path d="M8 26h20v6c0 7-4 11-10 11S8 39 8 32zM36 26h20v6c0 7-4 11-10 11s-10-4-10-11z" fill={d} />
    <path d="M28 28c2-2 6-2 8 0" fill="none" stroke={c} strokeWidth="3" />
    <path d="M6 24h52" stroke={c} strokeWidth="3" strokeLinecap="round" />
    <path d="M11 30l6-3M39 30l6-3" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const lipstick = (c: string, d: string, g: string): El => (
  <g>
    <path d="M24 26V14c0-5 4-9 10-10v22z" fill={c} />
    <rect x="22" y="26" width="16" height="8" rx="1" fill={g} />
    <rect x="20" y="34" width="20" height="24" rx="2" fill={d} />
    <path d="M26 24V15c0-3 2-6 5-7" fill="none" stroke={HL} strokeWidth="2" strokeLinecap="round" />
    <path d="M23 37v18" stroke={HL2} strokeWidth="2" />
  </g>
);

export const perfume = (c: string, d: string, g: string): El => (
  <g>
    <rect x="27" y="6" width="10" height="9" rx="2" fill={g} />
    <rect x="29" y="14" width="6" height="5" fill={g} />
    <rect x="12" y="19" width="40" height="38" rx="9" fill={c} />
    <rect x="16" y="23" width="32" height="30" rx="6" fill={d} opacity=".35" />
    <path d="M18 30c0-3 2-5 5-6" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
    <path d="M32 46c-6-4-8-7-6-10 1-2 4-2 6 1 2-3 5-3 6-1 2 3 0 6-6 10z" fill="#fff" opacity=".85" />
  </g>
);

export const potion = (c: string, d: string): El => (
  <g>
    <rect x="26" y="5" width="12" height="7" rx="2" fill="#c9965a" />
    <path d="M27 12h10v10a18 18 0 1 1-10 0z" fill="rgba(255,255,255,.25)" stroke="#fff" strokeWidth="1.5" />
    <path d="M15 38a17 17 0 0 0 34 0z" fill={c} />
    <path d="M15 38h34a17 17 0 0 1-1 6H16a17 17 0 0 1-1-6z" fill={d} opacity=".4" />
    <circle cx="27" cy="44" r="2" fill="#fff" opacity=".8" />
    <circle cx="37" cy="48" r="1.4" fill="#fff" opacity=".8" />
    <path d="M18 34c1-5 4-8 8-10" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const rose = (c: string, d: string): El => (
  <g>
    <path d="M32 36c-2 8-2 14 0 22" stroke="#3f8a2a" strokeWidth="3" fill="none" />
    <path d="M32 48c-6-6-13-5-15 0 6 2 11 2 15 0z" fill="#5fb03a" />
    <circle cx="32" cy="24" r="16" fill={d} />
    <path d="M18 22c0-9 6-14 14-14s14 5 14 14c-3-5-8-7-14-7s-11 2-14 7z" fill={c} />
    <path d="M24 26c0-6 4-9 8-9s8 3 8 9c-2-2-5-3-8-3s-6 1-8 3z" fill={c} />
    <path d="M28 28c0-3 2-5 4-5s4 2 4 5" fill="none" stroke={d} strokeWidth="2" />
    <path d="M20 18c2-4 5-6 9-7" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

// ── 클래식 슬롯 ─────────────────────────────────────────────
export const seven = (c: string, d: string): El => (
  <g>
    <text x="32" y="53" textAnchor="middle" fontSize="54" fontWeight="900" fontStyle="italic" fill={c} stroke={d} strokeWidth="4" paintOrder="stroke">
      7
    </text>
    <path d="M18 14h22" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const bar = (c: string, d: string): El => (
  <g>
    <rect x="6" y="18" width="52" height="28" rx="6" fill={d} />
    <rect x="9" y="21" width="46" height="22" rx="4" fill={c} />
    <text x="32" y="38" textAnchor="middle" fontSize="16" fontWeight="900" fill={d} letterSpacing="1">
      BAR
    </text>
    <path d="M12 25h18" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const bell = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="9" r="4" fill={d} />
    <path d="M32 11c-12 0-15 11-15 22l-6 11h42l-6-11c0-11-3-22-15-22z" fill={c} />
    <path d="M32 11c12 0 15 11 15 22l6 11H40c4-12 2-30-8-33z" fill={d} opacity=".35" />
    <circle cx="32" cy="49" r="6" fill={d} />
    <path d="M22 30c0-7 2-12 6-14" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const cherry = (c: string, d: string): El => (
  <g>
    <path d="M22 40c2-14 8-24 18-30M42 42c-2-12-2-22-2-32" stroke="#3f8a2a" strokeWidth="3" fill="none" strokeLinecap="round" />
    <path d="M40 10c6-4 13-3 16 1-6 4-12 4-16-1z" fill="#5fb03a" />
    <circle cx="21" cy="44" r="11" fill={c} />
    <circle cx="43" cy="46" r="10" fill={c} />
    <path d="M21 55a11 11 0 0 0 11-11c-4 6-8 9-11 11zM43 56a10 10 0 0 0 10-10c-4 5-7 8-10 10z" fill={d} opacity=".5" />
    <circle cx="17" cy="40" r="3" fill={HL} />
    <circle cx="39" cy="42" r="2.6" fill={HL} />
  </g>
);

export const lemon = (c: string, d: string): El => (
  <g>
    <ellipse cx="32" cy="34" rx="22" ry="17" fill={c} transform="rotate(-20 32 34)" />
    <path d="M10 42l-4 3 5 1zM54 26l4-3-5-1z" fill={c} />
    <path d="M48 24c4 6 4 14-2 20-6 6-16 8-24 5 10 0 22-7 26-25z" fill={d} opacity=".35" />
    <path d="M18 28c3-6 9-9 15-9" fill="none" stroke={HL} strokeWidth="3.5" strokeLinecap="round" />
  </g>
);

export const orange = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="36" r="20" fill={c} />
    <path d="M52 36a20 20 0 0 1-30 17c14 0 26-10 26-28 3 3 4 7 4 11z" fill={d} opacity=".35" />
    <path d="M32 16c2-5 7-8 13-7-2 5-7 8-13 7z" fill="#5fb03a" />
    <path d="M20 28c2-4 6-7 10-8" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
    {[
      [26, 38],
      [36, 32],
      [40, 42],
      [30, 46],
    ].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r="1" fill={d} opacity=".4" />
    ))}
  </g>
);

export const grape = (c: string, d: string): El => (
  <g>
    <path d="M32 12V5" stroke="#6b4a2a" strokeWidth="3" strokeLinecap="round" />
    <path d="M33 10c5-6 13-6 17-2-5 5-12 5-17 2z" fill="#5fb03a" />
    {[
      [22, 20],
      [32, 18],
      [42, 20],
      [18, 30],
      [28, 29],
      [38, 29],
      [46, 30],
      [24, 39],
      [34, 39],
      [42, 39],
      [29, 48],
      [38, 48],
      [33, 56],
    ].map(([x, y], i) => (
      <g key={i}>
        <circle cx={x} cy={y} r="6.5" fill={d} />
        <circle cx={x - 0.5} cy={y - 0.8} r="5.6" fill={c} />
        <circle cx={x - 2} cy={y - 2.5} r="1.6" fill={HL} />
      </g>
    ))}
  </g>
);

export const watermelon = (c: string, d: string): El => (
  <g>
    <path d="M6 24a26 26 0 0 0 52 0z" fill="#3f8a2a" />
    <path d="M10 24a22 22 0 0 0 44 0z" fill="#e8ffd8" />
    <path d="M13 24a19 19 0 0 0 38 0z" fill={c} />
    {[
      [22, 30],
      [32, 34],
      [42, 30],
      [27, 39],
      [37, 39],
    ].map(([x, y], i) => (
      <ellipse key={i} cx={x} cy={y} rx="1.6" ry="2.6" fill="#2a1a12" />
    ))}
    <path d="M13 24h38" stroke={d} strokeWidth="2" opacity=".4" />
  </g>
);

export const strawberry = (c: string, d: string): El => (
  <g>
    <path d="M32 58C16 46 12 34 15 24c3-7 10-9 17-6 7-3 14-1 17 6 3 10-1 22-17 34z" fill={c} />
    <path d="M32 58c10-8 16-17 17-26-6 10-12 18-17 26z" fill={d} opacity=".4" />
    <path d="M20 16l6 6 6-9 6 9 6-6-3 9H23z" fill="#3f8a2a" />
    {[
      [24, 32],
      [32, 30],
      [40, 32],
      [27, 40],
      [37, 40],
      [32, 48],
    ].map(([x, y], i) => (
      <ellipse key={i} cx={x} cy={y} rx="1.2" ry="1.8" fill="#ffe680" />
    ))}
  </g>
);

export const star = (c: string, d: string): El => (
  <g>
    <path d="M32 5l8 17 19 2-14 13 4 19-17-10-17 10 4-19L5 24l19-2z" fill={d} transform="translate(0 2)" />
    <path d="M32 5l8 17 19 2-14 13 4 19-17-10-17 10 4-19L5 24l19-2z" fill={c} />
    <path d="M32 5l8 17 19 2-14 13 4 19-17-10z" fill={d} opacity=".25" />
    <path d="M28 18l4-9" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const clover = (c: string, d: string): El => (
  <g>
    <path d="M32 34c4 8 8 14 16 20" stroke={d} strokeWidth="3.5" fill="none" strokeLinecap="round" />
    {[0, 90, 180, 270].map((a) => (
      <path key={a} d="M32 32c-10-4-16-12-12-18 3-4 9-3 12 2 3-5 9-6 12-2 4 6-2 14-12 18z" fill={c} transform={`rotate(${a} 32 32) translate(0 -2)`} />
    ))}
    <circle cx="32" cy="32" r="3" fill={d} />
    <path d="M22 16c2-2 5-2 7 0" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const horseshoe = (c: string, d: string): El => (
  <g>
    <path d="M16 54V30a16 16 0 0 1 32 0v24" fill="none" stroke={d} strokeWidth="13" strokeLinecap="round" />
    <path d="M16 52V30a16 16 0 0 1 32 0v22" fill="none" stroke={c} strokeWidth="10" strokeLinecap="round" />
    {[
      [16, 46],
      [16, 34],
      [48, 46],
      [48, 34],
      [24, 19],
      [40, 19],
    ].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r="1.8" fill={d} />
    ))}
    <path d="M14 28a17 17 0 0 1 8-12" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const dice = (c: string, d: string): El => (
  <g>
    <rect x="10" y="12" width="44" height="44" rx="10" fill={d} />
    <rect x="10" y="8" width="44" height="44" rx="10" fill={c} />
    {[
      [21, 19],
      [43, 19],
      [32, 30],
      [21, 41],
      [43, 41],
    ].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r="4.2" fill={d} />
    ))}
    <path d="M15 20c0-4 2-7 6-8" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const chip = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="35" r="24" fill={d} />
    <circle cx="32" cy="32" r="24" fill={c} />
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
      <rect key={a} x="29" y="8" width="6" height="8" rx="1" fill="#fff" transform={`rotate(${a} 32 32)`} />
    ))}
    <circle cx="32" cy="32" r="14" fill="#fff" />
    <circle cx="32" cy="32" r="11" fill={c} />
    <text x="32" y="37" textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff">
      $
    </text>
  </g>
);

export const cards = (c: string, d: string): El => (
  <g>
    <rect x="8" y="12" width="30" height="42" rx="4" fill="#fff" stroke={d} strokeWidth="1.5" transform="rotate(-14 23 33)" />
    <rect x="26" y="10" width="30" height="42" rx="4" fill="#fff" stroke={d} strokeWidth="1.5" transform="rotate(10 41 31)" />
    <g transform="rotate(10 41 31)">
      <text x="31" y="21" fontSize="9" fontWeight="900" fill={c}>
        A
      </text>
      <path d="M41 40c-7-5-9-9-7-12 2-2 5-2 7 1 2-3 5-3 7-1 2 3 0 7-7 12z" fill={c} />
    </g>
  </g>
);

const SUIT = {
  spade: 'M32 8C20 22 10 30 10 39c0 7 6 11 12 10 3 0 6-2 8-4-1 5-3 8-6 11h16c-3-3-5-6-6-11 2 2 5 4 8 4 6 1 12-3 12-10 0-9-10-17-22-31z',
  heart: 'M32 56C10 40 8 26 14 18c6-7 15-6 18 2 3-8 12-9 18-2 6 8 4 22-18 38z',
  diamond: 'M32 6l20 26-20 26-20-26z',
  club: 'M32 8a10 10 0 0 0-9 15 10 10 0 1 0 6 18c-1 6-3 10-7 15h20c-4-5-6-9-7-15a10 10 0 1 0 6-18 10 10 0 0 0-9-15z',
};
export const suit = (k: keyof typeof SUIT, c: string, d: string): El => (
  <g>
    <path d={SUIT[k]} fill={d} transform="translate(0 2)" />
    <path d={SUIT[k]} fill={c} />
    <path d="M22 24c1-3 3-6 6-8" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

/** 낮은 그림: A K Q J 10 */
export const letter = (t: string, c: string, d: string): El => (
  <g>
    <text x="32" y="48" textAnchor="middle" fontSize={t.length > 1 ? 32 : 42} fontWeight="900" fill={c} stroke={d} strokeWidth="4" paintOrder="stroke" fontFamily="Georgia, 'Times New Roman', serif">
      {t}
    </text>
  </g>
);

// ── 보물 · 모험 ──────────────────────────────────────────────
export const chest = (c: string, d: string, g: string): El => (
  <g>
    <path d="M8 30h48v22a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3z" fill={c} />
    <path d="M8 30c0-10 6-16 24-16s24 6 24 16z" fill={c} />
    <path d="M8 30h48v5H8z" fill={d} />
    <rect x="16" y="14" width="5" height="41" fill={g} opacity=".9" />
    <rect x="43" y="14" width="5" height="41" fill={g} opacity=".9" />
    <rect x="27" y="28" width="10" height="12" rx="2" fill={g} />
    <circle cx="32" cy="33" r="2" fill={d} />
    <circle cx="26" cy="13" r="4" fill={g} />
    <circle cx="35" cy="11" r="4" fill={g} />
    <path d="M12 26c2-5 6-8 12-9" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const key = (c: string, d: string): El => (
  <g>
    <circle cx="20" cy="22" r="13" fill="none" stroke={d} strokeWidth="8" />
    <circle cx="20" cy="21" r="13" fill="none" stroke={c} strokeWidth="6" />
    <path d="M29 30l23 23M44 45l5-5M49 50l5-5" stroke={d} strokeWidth="7" strokeLinecap="round" />
    <path d="M29 29l23 23M44 44l5-5M49 49l5-5" stroke={c} strokeWidth="5" strokeLinecap="round" />
    <path d="M10 18a11 11 0 0 1 6-7" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const compass = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="32" r="24" fill={d} />
    <circle cx="32" cy="32" r="20" fill={c} />
    <path d="M32 12l6 20-6 20-6-20z" fill="#fff" />
    <path d="M32 12l6 20H26z" fill="#e33" />
    <circle cx="32" cy="32" r="3" fill={d} />
    <path d="M32 6v4M32 54v4M6 32h4M54 32h4" stroke={d} strokeWidth="3" />
  </g>
);

export const anchor = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="12" r="6" fill="none" stroke={c} strokeWidth="4" />
    <path d="M32 18v36M20 28h24M10 38c2 12 12 18 22 16 10 2 20-4 22-16" fill="none" stroke={c} strokeWidth="5" strokeLinecap="round" />
    <path d="M6 40l4-6 6 4M58 40l-4-6-6 4" fill="none" stroke={d} strokeWidth="3.5" strokeLinecap="round" />
  </g>
);

export const pearl = (c: string, d: string): El => (
  <g>
    <path d="M6 44c4-10 14-16 26-16s22 6 26 16c-8 6-16 9-26 9S14 50 6 44z" fill={d} />
    <circle cx="32" cy="30" r="15" fill={c} />
    <circle cx="32" cy="30" r="15" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="1" />
    <circle cx="26" cy="24" r="5" fill="#fff" opacity=".8" />
    <circle cx="38" cy="36" r="3" fill="#fff" opacity=".25" />
  </g>
);

export const shell = (c: string, d: string): El => (
  <g>
    <path d="M32 54 10 30c0-12 10-20 22-20s22 8 22 20z" fill={c} />
    <path d="M32 54 10 30M32 54 18 18M32 54V10M32 54l14-36M32 54l22-24" stroke={d} strokeWidth="2" opacity=".6" />
    <path d="M24 54h16l-4 5h-8z" fill={d} />
    <path d="M14 26c2-6 6-10 12-12" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const starfish = (c: string, d: string): El => (
  <g>
    <path d="M32 6c3 0 5 12 7 16 4 1 16 2 17 5 1 3-10 9-13 12 1 4 5 15 3 17-3 2-12-6-14-8-2 2-11 10-14 8-2-2 2-13 3-17-3-3-14-9-13-12 1-3 13-4 17-5 2-4 4-16 7-16z" fill={c} />
    {[
      [32, 16],
      [32, 24],
      [45, 28],
      [40, 44],
      [24, 44],
      [19, 28],
      [32, 33],
    ].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r="1.8" fill={d} />
    ))}
  </g>
);

// ── 우주 · 원소 ──────────────────────────────────────────────
export const rocket = (c: string, d: string): El => (
  <g>
    <path d="M26 46c-2 6-1 11 6 14 7-3 8-8 6-14z" fill="#ffb23b" />
    <path d="M29 46c-1 4 0 7 3 9 3-2 4-5 3-9z" fill="#fff3a0" />
    <path d="M32 4c10 8 13 22 10 42H22C19 26 22 12 32 4z" fill="#f4f6fb" />
    <path d="M32 4c10 8 13 22 10 42h-6c3-18 1-32-4-42z" fill="#000" opacity=".1" />
    <path d="M22 34 12 46l11 1zM42 34l10 12-11 1z" fill={c} />
    <circle cx="32" cy="24" r="6" fill={d} />
    <circle cx="32" cy="24" r="4" fill="#8fe3ff" />
    <path d="M27 12c2-3 3-5 5-6" stroke={c} strokeWidth="4" strokeLinecap="round" />
  </g>
);

export const moon = (c: string, d: string): El => (
  <g>
    <path d="M40 6a26 26 0 1 0 18 40A22 22 0 0 1 40 6z" fill={c} />
    <circle cx="24" cy="26" r="4" fill={d} opacity=".35" />
    <circle cx="30" cy="42" r="3" fill={d} opacity=".35" />
    <circle cx="18" cy="38" r="2" fill={d} opacity=".35" />
    <path d="M14 22c3-7 8-11 14-13" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const planet = (c: string, d: string, r: string): El => (
  <g>
    <circle cx="32" cy="32" r="17" fill={c} />
    <path d="M18 26c6 2 22 2 28 0M16 36c8 2 24 2 32 0" stroke={d} strokeWidth="3" opacity=".5" />
    <ellipse cx="32" cy="34" rx="28" ry="8" fill="none" stroke={r} strokeWidth="3.5" transform="rotate(-18 32 34)" />
    <path d="M20 22c2-3 5-5 9-6" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const chartUp = (c: string, d: string): El => (
  <g>
    <rect x="10" y="38" width="9" height="16" rx="2" fill={d} />
    <rect x="23" y="30" width="9" height="24" rx="2" fill={d} />
    <rect x="36" y="22" width="9" height="32" rx="2" fill={d} />
    <path d="M8 36 22 24l10 6 18-18" fill="none" stroke={c} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M40 10h12v12z" fill={c} />
  </g>
);

export const comet = (c: string, d: string): El => (
  <g>
    <path d="M44 20 8 52l12-22-12 4z" fill={d} opacity=".7" />
    <path d="M44 20 14 48l10-18" fill={c} opacity=".6" />
    <circle cx="44" cy="20" r="12" fill={c} />
    <circle cx="40" cy="16" r="4" fill="#fff" opacity=".7" />
  </g>
);

export const snowflake = (c: string, d: string): El => (
  <g stroke={c} strokeWidth="4" strokeLinecap="round" fill="none">
    {[0, 60, 120].map((a) => (
      <g key={a} transform={`rotate(${a} 32 32)`}>
        <path d="M32 6v52M32 14l-6-6M32 14l6-6M32 50l-6 6M32 50l6 6" />
      </g>
    ))}
    <circle cx="32" cy="32" r="5" fill={d} stroke="none" />
  </g>
);

export const flame = (c: string, d: string): El => (
  <g>
    <path d="M32 4c4 10 18 18 18 34a18 18 0 0 1-36 0c0-8 4-14 8-18 0 6 2 10 6 12-2-12 0-20 4-28z" fill={c} />
    <path d="M32 26c2 6 10 10 10 18a10 10 0 0 1-20 0c0-4 2-7 4-9 0 3 1 5 3 6-1-6 0-11 3-15z" fill={d} />
    <path d="M22 38c0-6 2-10 5-13" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const lightning = (c: string, d: string): El => (
  <g>
    <path d="M36 4 12 36h16l-6 24 26-34H32z" fill={d} transform="translate(2 2)" />
    <path d="M36 4 12 36h16l-6 24 26-34H32z" fill={c} />
    <path d="M33 10 19 30" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

// ── 동양 · 고대 ──────────────────────────────────────────────
export const lantern = (c: string, d: string, g: string): El => (
  <g>
    <path d="M32 2v6" stroke={g} strokeWidth="2" />
    <rect x="22" y="8" width="20" height="5" rx="2" fill={g} />
    <ellipse cx="32" cy="31" rx="20" ry="18" fill={c} />
    <path d="M32 13c-6 4-8 11-8 18s2 14 8 18M32 13c6 4 8 11 8 18s-2 14-8 18" fill="none" stroke={d} strokeWidth="1.5" />
    <rect x="22" y="48" width="20" height="5" rx="2" fill={g} />
    <path d="M32 53v9M28 53v6M36 53v6" stroke={g} strokeWidth="2" />
    <path d="M16 26c2-5 5-8 9-10" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const ingot = (c: string, d: string): El => (
  <g>
    <path d="M6 30c4 14 14 22 26 22s22-8 26-22c-6 4-12 4-16 2H22c-4 2-10 2-16-2z" fill={c} />
    <ellipse cx="32" cy="31" rx="12" ry="9" fill={c} />
    <ellipse cx="32" cy="28" rx="9" ry="6" fill={d} opacity=".3" />
    <path d="M10 34c4 8 10 12 16 14" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
    <path d="M6 30c4 14 14 22 26 22s22-8 26-22" fill="none" stroke={d} strokeWidth="2" />
  </g>
);

export const jadeDisc = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="34" r="24" fill={d} />
    <circle cx="32" cy="32" r="24" fill={c} />
    <circle cx="32" cy="32" r="9" fill={d} />
    <circle cx="32" cy="32" r="16" fill="none" stroke={d} strokeWidth="1.2" strokeDasharray="3 3" />
    <path d="M14 24a20 20 0 0 1 10-11" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const envelope = (c: string, d: string, g: string): El => (
  <g>
    <rect x="14" y="6" width="36" height="52" rx="4" fill={c} />
    <path d="M14 10c6 10 30 10 36 0v-1a3 3 0 0 0-3-3H17a3 3 0 0 0-3 3z" fill={d} />
    <circle cx="32" cy="22" r="7" fill={g} />
    <text x="32" y="26" textAnchor="middle" fontSize="9" fontWeight="900" fill={d}>
      福
    </text>
    <path d="M18 30v20" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const orb = (c: string, d: string, f: string): El => (
  <g>
    <path d="M14 38c-6-10 0-22 8-26-2 6 0 10 4 12-2-8 4-16 12-18-2 6 2 10 6 14 4-4 4-8 2-12 8 6 10 18 4 28z" fill={f} />
    <circle cx="32" cy="38" r="17" fill={c} />
    <circle cx="32" cy="38" r="17" fill="none" stroke={d} strokeWidth="2" />
    <circle cx="26" cy="32" r="5" fill="#fff" opacity=".7" />
  </g>
);

export const scarab = (c: string, d: string): El => (
  <g>
    <path d="M16 24 6 18M48 24l10-6M14 36H4M50 36h10M16 48l-8 6M48 48l8 6" stroke={d} strokeWidth="3" strokeLinecap="round" />
    <ellipse cx="32" cy="14" rx="8" ry="6" fill={d} />
    <ellipse cx="32" cy="36" rx="18" ry="22" fill={c} />
    <path d="M32 16v42" stroke={d} strokeWidth="2.5" />
    <path d="M20 26c2-4 6-7 10-8" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const ankh = (c: string, d: string): El => (
  <g>
    <path d="M32 30c-8-6-10-14-6-20 2-3 4-4 6-4s4 1 6 4c4 6 2 14-6 20zM14 30h36M32 30v28" fill="none" stroke={d} strokeWidth="9" strokeLinecap="round" />
    <path d="M32 30c-8-6-10-14-6-20 2-3 4-4 6-4s4 1 6 4c4 6 2 14-6 20zM14 30h36M32 30v28" fill="none" stroke={c} strokeWidth="6" strokeLinecap="round" />
  </g>
);

export const eye = (c: string, d: string): El => (
  <g>
    <path d="M4 30c8-10 18-14 28-14s20 4 28 14c-8 10-18 14-28 14S12 40 4 30z" fill="#fff" stroke={d} strokeWidth="3" />
    <circle cx="32" cy="30" r="10" fill={c} />
    <circle cx="32" cy="30" r="5" fill={d} />
    <path d="M24 44c-2 6-6 10-12 10M34 44v14" fill="none" stroke={d} strokeWidth="3" strokeLinecap="round" />
    <path d="M4 16c10-4 18-4 26 0" fill="none" stroke={d} strokeWidth="3" strokeLinecap="round" />
    <circle cx="29" cy="27" r="2.5" fill="#fff" />
  </g>
);

export const pyramid = (c: string, d: string): El => (
  <g>
    <path d="M32 8 4 54h56z" fill={c} />
    <path d="M32 8l28 46H32z" fill={d} opacity=".45" />
    <path d="M18 31h28M11 43h42" stroke={d} strokeWidth="1.5" opacity=".5" />
    <path d="M32 8 26 18" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const sun = (c: string, d: string): El => (
  <g>
    {Array.from({ length: 12 }, (_, i) => (
      <path key={i} d="M32 2l3 10h-6z" fill={c} transform={`rotate(${i * 30} 32 32)`} />
    ))}
    <circle cx="32" cy="32" r="16" fill={c} />
    <circle cx="32" cy="32" r="16" fill="none" stroke={d} strokeWidth="2.5" />
    <circle cx="32" cy="32" r="9" fill={d} opacity=".35" />
    <path d="M22 26a12 12 0 0 1 6-7" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const mask = (c: string, d: string): El => (
  <g>
    <path d="M10 14h44v20c0 14-10 24-22 24S10 48 10 34z" fill={c} />
    <path d="M32 14h22v20c0 14-10 24-22 24z" fill={d} opacity=".3" />
    <path d="M16 28c3-4 9-4 12 0-3 3-9 3-12 0zM36 28c3-4 9-4 12 0-3 3-9 3-12 0z" fill={d} />
    <path d="M32 30v10M24 46h16" stroke={d} strokeWidth="3" strokeLinecap="round" />
    <path d="M10 14l-4-8 10 8M54 14l4-8-10 8M32 14V4" stroke={c} strokeWidth="3" />
  </g>
);

// ── 베이커리 · 사탕 ──────────────────────────────────────────
export const cake = (c: string, d: string): El => (
  <g>
    <path d="M8 34 46 18l10 8v24H8z" fill="#fff4e0" />
    <path d="M8 34 46 18l10 8z" fill={c} />
    <path d="M8 42h48M8 50h48" stroke={c} strokeWidth="3" />
    <path d="M56 26v24" stroke={d} strokeWidth="2" opacity=".5" />
    <circle cx="44" cy="15" r="5" fill="#e3263f" />
    <path d="M44 10c1-3 3-5 6-5" stroke="#3f8a2a" strokeWidth="2" fill="none" />
    <circle cx="42" cy="13" r="1.5" fill="#fff" />
  </g>
);

export const donut = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="34" r="22" fill="#d99a52" />
    <path d="M32 12a22 22 0 0 1 22 22c0 4-3 4-5 2s-4 2-7 1-3-4-6-3-4 4-8 3-4-4-7-3-5 1-6-1-5 1-5-1a22 22 0 0 1 22-20z" fill={c} />
    <circle cx="32" cy="32" r="7" fill={d} />
    {[
      [22, 22, 20],
      [40, 20, -30],
      [46, 30, 60],
      [18, 32, 80],
      [30, 18, -60],
    ].map(([x, y, r], i) => (
      <rect key={i} x={x} y={y} width="5" height="2" rx="1" fill={['#fff', '#7ee0ff', '#ffe066', '#9dff7a', '#fff'][i]} transform={`rotate(${r} ${x} ${y})`} />
    ))}
  </g>
);

export const croissant = (c: string, d: string): El => (
  <g>
    <path d="M6 40c4-16 16-24 26-24s22 8 26 24c-6-2-10-2-12 0-4-10-8-14-14-14s-10 4-14 14c-2-2-6-2-12 0z" fill={c} />
    <path d="M20 22l6 14M32 18v16M44 22l-6 14" stroke={d} strokeWidth="2.5" strokeLinecap="round" />
    <path d="M14 30c3-5 7-8 12-10" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const cookie = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="33" r="23" fill={d} />
    <circle cx="32" cy="31" r="23" fill={c} />
    {[
      [22, 22],
      [38, 20],
      [44, 34],
      [28, 36],
      [20, 42],
      [36, 46],
    ].map(([x, y], i) => (
      <path key={i} d={`M${x} ${y}l4-1 1 4-4 2-3-3z`} fill="#4a2a18" />
    ))}
  </g>
);

export const muffin = (c: string, d: string, top = '#e3263f'): El => (
  <g>
    <path d="M14 34h36l-5 22H19z" fill={d} />
    <path d="M20 36l2 20M28 36l1 20M36 36l-1 20M44 36l-2 20" stroke="#000" strokeWidth="1.5" opacity=".2" />
    <path d="M10 36c0-14 10-22 22-22s22 8 22 22c-4 2-8-2-12 0s-6 2-10 0-6-2-10 0-8 2-12 0z" fill={c} />
    <circle cx="32" cy="12" r="5" fill={top} />
    <path d="M16 28c2-6 6-9 11-10" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const lollipop = (c: string, d: string): El => (
  <g>
    <rect x="30" y="34" width="4" height="26" rx="2" fill="#f2f2f2" />
    <circle cx="32" cy="24" r="18" fill={c} />
    <path d="M32 24c0-4 4-6 7-4s4 8 0 11-11 3-14-2-1-13 6-15 15 1 17 9" fill="none" stroke={d} strokeWidth="4" strokeLinecap="round" />
    <path d="M18 18c2-4 5-7 9-8" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const candy = (c: string, d: string): El => (
  <g>
    <path d="M18 32 4 20v24zM46 32l14-12v24z" fill={d} />
    <ellipse cx="32" cy="32" rx="16" ry="13" fill={c} />
    <path d="M22 22c4 4 4 16 0 20M32 19c4 5 4 21 0 26M42 22c4 4 4 16 0 20" stroke="#fff" strokeWidth="2.5" opacity=".6" fill="none" />
    <path d="M22 26c2-3 5-5 8-6" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const macaron = (c: string, d: string): El => (
  <g>
    <ellipse cx="32" cy="22" rx="22" ry="11" fill={c} />
    <rect x="12" y="28" width="40" height="7" rx="3" fill="#fff6ec" />
    <ellipse cx="32" cy="42" rx="22" ry="11" fill={c} />
    <path d="M10 42c0 6 10 11 22 11s22-5 22-11" fill={d} opacity=".35" />
    <path d="M18 18c4-3 9-4 14-4" fill="none" stroke={HL} strokeWidth="3" strokeLinecap="round" />
  </g>
);

export const icecream = (c: string, d: string): El => (
  <g>
    <path d="M18 32h28L32 60z" fill="#e2a65a" />
    <path d="M22 36l14 14M30 34l10 10M42 36 28 50M34 34 24 44" stroke="#b97a32" strokeWidth="1.5" />
    <circle cx="24" cy="28" r="10" fill={c} />
    <circle cx="40" cy="28" r="10" fill={d} />
    <circle cx="32" cy="17" r="10" fill={c} />
    <circle cx="32" cy="8" r="3.5" fill="#e3263f" />
    <path d="M25 13c2-3 4-4 7-4" fill="none" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const pretzel = (c: string, d: string): El => (
  <g fill="none" strokeLinecap="round">
    <path d="M20 52c-12-8-14-26-2-32 10-5 18 6 14 16-4 10-14 14-14 14M44 52c12-8 14-26 2-32-10-5-18 6-14 16 4 10 14 14 14 14" stroke={d} strokeWidth="9" />
    <path d="M20 52c-12-8-14-26-2-32 10-5 18 6 14 16-4 10-14 14-14 14M44 52c12-8 14-26 2-32-10-5-18 6-14 16 4 10 14 14 14 14" stroke={c} strokeWidth="6" />
    {[
      [14, 30],
      [48, 28],
      [30, 44],
    ].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r="1.3" fill="#fff" stroke="none" />
    ))}
  </g>
);

export const bagel = (c: string, d: string): El => (
  <g>
    <circle cx="32" cy="34" r="22" fill={d} />
    <circle cx="32" cy="32" r="22" fill={c} />
    <circle cx="32" cy="32" r="7" fill={d} />
    {[
      [20, 22],
      [30, 16],
      [42, 20],
      [46, 34],
      [38, 44],
      [24, 44],
      [17, 34],
    ].map(([x, y], i) => (
      <ellipse key={i} cx={x} cy={y} rx="1.6" ry="1" fill="#fff7dc" transform={`rotate(${i * 40} ${x} ${y})`} />
    ))}
  </g>
);

export const bread = (c: string, d: string): El => (
  <g>
    <path d="M8 30c0-10 8-16 24-16s24 6 24 16c0 4-3 6-6 6v18H14V36c-3 0-6-2-6-6z" fill={c} />
    <path d="M14 36v18h36V36" fill="#fff1d6" />
    <path d="M8 30c0-10 8-16 24-16s24 6 24 16c0 4-3 6-6 6H14c-3 0-6-2-6-6z" fill={c} />
    <path d="M20 22l4 6M32 18v8M44 22l-4 6" stroke={d} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);

export const pudding = (c: string, d: string): El => (
  <g>
    <ellipse cx="32" cy="54" rx="24" ry="5" fill="#fff" opacity=".9" />
    <path d="M16 24h32l6 28H10z" fill={c} />
    <path d="M16 24h32l2 8c-6 3-10-1-14 2-4-3-8 1-12-2-4 3-8-1-10 0z" fill={d} />
    <ellipse cx="32" cy="24" rx="16" ry="4" fill={d} />
    <circle cx="32" cy="16" r="5" fill="#e3263f" />
    <path d="M14 46l3-14" stroke={HL} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);
