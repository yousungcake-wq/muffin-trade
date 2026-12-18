/**
 * Booster · Gems · Dig 자체 일러스트 (SVG). 썸네일과 게임 화면이 같이 쓴다.
 * 모두 100×100 좌표, 가운데 (0,0) 기준 <g> 로 그린다.
 */
import type { ReactNode } from 'react';

// ── 보석 ─────────────────────────────────────────────────────
// 색마다 컷(모양)도 달라서 색을 구분하기 어려워도 모양으로 알아볼 수 있다

export const GEM_HEX = ['#ff3b5c', '#ff8a2a', '#ffd23f', '#22d37a', '#3a8bff', '#a35cff', '#bff4ff'];
const GEM_DARK = ['#8c0f26', '#9a3f05', '#9a6d00', '#0b6b38', '#12348f', '#4a1a99', '#4f8fa6'];

const ring = (n: number, r: number, rot = -Math.PI / 2, sx = 1, sy = 1): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = rot + (i / n) * Math.PI * 2;
    return [Math.cos(a) * r * sx, Math.sin(a) * r * sy];
  });

/** 보석 윤곽 (가운데 기준, 반지름 ≈ 44) */
const GEM_SHAPES: [number, number][][] = [
  ring(6, 44, -Math.PI / 2), // 루비: 육각
  ring(3, 50, -Math.PI / 2).map(([x, y]) => [x, y + 8]), // 토파즈: 삼각(트릴리언)
  [
    [-26, -40],
    [26, -40],
    [38, -28],
    [38, 28],
    [26, 40],
    [-26, 40],
    [-38, 28],
    [-38, -28],
  ], // 시트린: 세로 에메랄드 컷
  ring(8, 44, -Math.PI / 8), // 에메랄드: 팔각
  ring(16, 43), // 사파이어: 라운드
  [
    [0, -46],
    [22, -24],
    [36, 2],
    [32, 26],
    [16, 40],
    [0, 44],
    [-16, 40],
    [-32, 26],
    [-36, 2],
    [-22, -24],
  ], // 자수정: 물방울(페어)
  [
    [0, -46],
    [40, -12],
    [0, 46],
    [-40, -12],
  ], // 다이아: 마름모
];

const pts = (p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/** 면 하나의 밝기 (왼쪽 위에서 오는 빛) */
function shade(a: [number, number], b: [number, number]) {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const len = Math.hypot(mx, my) || 1;
  return (-mx * 0.6 - my * 0.8) / len; // -1 ~ 1
}

export function GemArt({ color, size = 1, dim }: { color: number; size?: number; dim?: boolean }) {
  const outer = GEM_SHAPES[color];
  const inner = outer.map(([x, y]) => [x * 0.52, y * 0.52 - 4] as [number, number]);
  const c = GEM_HEX[color];
  const d = GEM_DARK[color];
  return (
    <g transform={`scale(${size})`} opacity={dim ? 0.4 : 1}>
      <polygon points={pts(outer)} fill={d} stroke={d} strokeWidth="3" strokeLinejoin="round" />
      {outer.map((a, i) => {
        const b = outer[(i + 1) % outer.length];
        const l = shade(a, b);
        return (
          <g key={i}>
            <polygon points={pts([a, b, inner[(i + 1) % inner.length], inner[i]])} fill={c} />
            <polygon
              points={pts([a, b, inner[(i + 1) % inner.length], inner[i]])}
              fill={l > 0 ? '#fff' : '#000'}
              fillOpacity={Math.abs(l) * (l > 0 ? 0.45 : 0.35)}
            />
          </g>
        );
      })}
      <polygon points={pts(inner)} fill={c} />
      <polygon points={pts(inner)} fill="#fff" fillOpacity="0.28" />
      <polygon points={pts(outer)} fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M-12 -22 l4 -4 l4 4 l-4 4z" fill="#fff" opacity="0.9" transform="translate(-6 4)" />
    </g>
  );
}

// ── 베이커리 카드 아이콘 (등급별) ─────────────────────────────

export const TIER_COLOR = ['#c9d3de', '#4fd1a5', '#4da3ff', '#b06cff', '#ffb02e', '#ff5fd2'];

const Cookie = ({ k }: { k: number }) => (
  <g>
    <circle r="34" fill="#c98a4b" />
    <circle r="34" fill="url(#bk-sheen)" />
    <path d="M-26 -12 a34 34 0 0 1 30 -21" stroke="#e8b27a" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.7" />
    {[
      [-12, -10],
      [10, -16],
      [14, 8],
      [-8, 14],
      [-20, 4],
      [2, -2],
    ]
      .slice(0, 3 + (k % 4))
      .map(([x, y], i) => (
        <ellipse key={i} cx={x} cy={y} rx="5" ry="4" fill="#4a2a14" transform={`rotate(${i * 37} ${x} ${y})`} />
      ))}
  </g>
);

const DONUT_ICING = ['#f6e7c8', '#ff8fb8', '#6b3a22', '#fff4fb'];
const Donut = ({ k }: { k: number }) => (
  <g>
    <circle r="36" fill="#d99a52" />
    <path
      d="M0 -33 C18 -33 33 -20 32 -4 C34 4 28 6 30 14 C24 30 8 34 0 33 C-10 34 -26 30 -30 16 C-34 8 -30 2 -33 -4 C-32 -22 -18 -33 0 -33z"
      fill={DONUT_ICING[k % 4]}
    />
    <circle r="12" fill="#2a1a0e" />
    <circle r="12" fill="none" stroke="#b8763a" strokeWidth="3" />
    {Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2;
      const r = 22 + (i % 2) * 4;
      return (
        <rect
          key={i}
          x={Math.cos(a) * r - 1.5}
          y={Math.sin(a) * r - 4}
          width="3"
          height="8"
          rx="1.5"
          fill={['#ff4d6d', '#4da3ff', '#ffd23f', '#22d37a'][i % 4]}
          transform={`rotate(${i * 50} ${Math.cos(a) * r} ${Math.sin(a) * r})`}
        />
      );
    })}
    <ellipse cx="-14" cy="-20" rx="9" ry="4" fill="#fff" opacity="0.35" transform="rotate(-30 -14 -20)" />
  </g>
);

const Croissant = ({ k }: { k: number }) => (
  <g transform="rotate(-8)">
    {[
      [-34, 10, 10, 15],
      [-20, -2, 13, 20],
      [0, -8, 15, 23],
      [20, -2, 13, 20],
      [34, 10, 10, 15],
    ].map(([x, y, rx, ry], i) => (
      <g key={i}>
        <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={i === 2 ? '#e3a24f' : '#d38b3a'} transform={`rotate(${(i - 2) * 28} ${x} ${y})`} />
        <ellipse cx={x - 2} cy={y - 6} rx={rx * 0.5} ry={ry * 0.35} fill="#f5cf8a" opacity="0.6" transform={`rotate(${(i - 2) * 28} ${x} ${y})`} />
      </g>
    ))}
    {k === 2 && <path d="M-20 -6 Q0 -18 20 -6" stroke="#5a2e14" strokeWidth="4" fill="none" strokeLinecap="round" />}
    {k === 1 && [-10, 0, 10].map((x) => <ellipse key={x} cx={x} cy={-14} rx="3" ry="1.6" fill="#fff3d6" />)}
  </g>
);

const MUFFIN_TOP = ['#3f5bd8', '#5a2e14', '#d83a6a'];
const Muffin = ({ k, gold }: { k: number; gold?: boolean }) => (
  <g>
    <path d="M-28 0 L-20 34 H20 L28 0z" fill={gold ? '#c98a00' : '#f2f5f8'} />
    {[-18, -9, 0, 9, 18].map((x) => (
      <path key={x} d={`M${x} 2 L${x * 0.75} 33`} stroke={gold ? '#8a5c00' : '#c9d3de'} strokeWidth="2.4" />
    ))}
    <path d="M-34 4 C-40 -16 -24 -34 0 -34 C24 -34 40 -16 34 4 C26 10 -26 10 -34 4z" fill={gold ? '#ffd23f' : '#c98a4b'} />
    <path d="M-24 -18 C-14 -30 10 -32 22 -22" stroke={gold ? '#fff6c2' : '#e8b27a'} strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.8" />
    {!gold &&
      [
        [-14, -12],
        [6, -20],
        [16, -6],
        [-2, -4],
        [-22, -2],
      ].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4.2" fill={MUFFIN_TOP[k % 3]} />)}
    {gold && (
      <g fill="#fff">
        <path d="M-18 -44 l3 -8 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3z" />
        <path d="M22 -30 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z" opacity="0.8" />
      </g>
    )}
  </g>
);

const Cake = ({ k }: { k: number }) => (
  <g>
    <path d="M-36 -2 L36 -2 L36 30 L-36 30z" fill={k ? '#b3123a' : '#fff1f4'} />
    <path d="M-36 10 H36" stroke={k ? '#fff' : '#ff9fb6'} strokeWidth="5" />
    <path d="M-36 -2 C-30 -10 -24 4 -18 -4 C-12 -12 -6 4 0 -4 C6 -12 12 4 18 -4 C24 -12 30 4 36 -2 V-14 H-36z" fill="#fff" />
    <path d="M-12 -30 C-12 -40 4 -44 8 -34 C14 -24 2 -12 -2 -14 C-8 -16 -12 -22 -12 -30z" fill="#ff2d55" />
    <path d="M-6 -38 L-2 -46 L4 -40" stroke="#22b35e" strokeWidth="3" fill="none" strokeLinecap="round" />
    {[-6, 0, 4].map((x, i) => (
      <circle key={i} cx={x - 2} cy={-28 + i * 4} r="0.9" fill="#ffe08a" />
    ))}
  </g>
);

/** 카드 그림: 등급(tier)과 그 안의 순번(idx) */
export function BakeryArt({ tier, idx }: { tier: number; idx: number }) {
  return (
    <g>
      <defs>
        <radialGradient id="bk-sheen" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {tier === 0 ? (
        <Cookie k={idx} />
      ) : tier === 1 ? (
        <Donut k={idx} />
      ) : tier === 2 ? (
        <Croissant k={idx} />
      ) : tier === 3 ? (
        <Muffin k={idx} />
      ) : tier === 4 ? (
        <Cake k={idx} />
      ) : (
        <Muffin k={0} gold />
      )}
    </g>
  );
}

// ── 팩 (봉지) ───────────────────────────────────────────────

export function PackArt({ torn }: { torn?: boolean }): ReactNode {
  return (
    <g>
      <defs>
        <linearGradient id="pk-foil" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffcf6b" />
          <stop offset="0.45" stopColor="#ff8a3d" />
          <stop offset="1" stopColor="#b3361e" />
        </linearGradient>
        <linearGradient id="pk-shine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {!torn && <path d="M-44 -70 h88 v12 l-4 4 l4 4 l-4 4 l4 4 h-88 l4 -4 l-4 -4 l4 -4 l-4 -4z" fill="#7a2210" />}
      <rect x="-44" y="-42" width="88" height="120" rx="6" fill="url(#pk-foil)" />
      <path
        d="M-44 70 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 V78 H-44z"
        fill="#7a2210"
      />
      <rect x="-30" y="-42" width="18" height="120" fill="url(#pk-shine)" opacity="0.7" />
      <g transform="translate(0 6) scale(0.62)">
        <Muffin k={1} />
      </g>
      <text x="0" y="-22" textAnchor="middle" fontSize="11" fontWeight="900" fill="#fff" letterSpacing="2">
        MUFFINX
      </text>
      <text x="0" y="52" textAnchor="middle" fontSize="10" fontWeight="800" fill="#fff" opacity="0.9" letterSpacing="1.5">
        BAKERY · 5
      </text>
    </g>
  );
}

// ── 드릴 ─────────────────────────────────────────────────────

export const DRILL_HUE = ['#ffd23f', '#3ad6ff', '#ff5f8a'];

/** 드릴 하나 (끝이 (0,0), 위로 몸통). spin 은 나선 무늬 위치(0~1) */
export function DrillArt({ hue, spin = 0 }: { hue: string; spin?: number }) {
  const off = (spin % 1) * 10;
  return (
    <g>
      <defs>
        <clipPath id="dr-bit">
          <path d="M-13 -40 H13 L0 0z" />
        </clipPath>
      </defs>
      <path d="M-13 -40 H13 L0 0z" fill="#c7d0da" />
      <g clipPath="url(#dr-bit)">
        {Array.from({ length: 7 }, (_, i) => (
          <path key={i} d={`M-16 ${-46 + i * 10 + off} L16 ${-38 + i * 10 + off}`} stroke="#6f7c8a" strokeWidth="3.4" />
        ))}
      </g>
      <path d="M-13 -40 H13 L0 0z" fill="none" stroke="#2b3440" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="-17" y="-56" width="34" height="16" rx="3" fill="#39434f" />
      <rect x="-21" y="-86" width="42" height="32" rx="7" fill={hue} />
      <rect x="-21" y="-86" width="42" height="32" rx="7" fill="url(#dr-sh)" />
      <rect x="-12" y="-78" width="24" height="5" rx="2.5" fill="#0f1923" opacity="0.5" />
      <rect x="-12" y="-69" width="24" height="5" rx="2.5" fill="#0f1923" opacity="0.5" />
      <defs>
        <linearGradient id="dr-sh" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.25" />
        </linearGradient>
      </defs>
    </g>
  );
}
