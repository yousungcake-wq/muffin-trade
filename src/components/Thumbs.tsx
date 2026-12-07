import type { CasinoGame } from '../ui';
import { GAME_META } from '../casino/meta';

/** 로비 게임 카드 썸네일 (자체 일러스트, 150×200) */
export function GameThumb({ game }: { game: CasinoGame }) {
  const m = GAME_META[game];
  const id = 'th-' + game;
  return (
    <svg viewBox="0 0 150 200" className="thumb-svg" role="img" aria-label={m.name}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor={m.hue[0]} />
          <stop offset="1" stopColor={m.hue[1]} />
        </linearGradient>
        <radialGradient id={id + 'r'} cx="0.5" cy="0.35" r="0.6">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="150" height="200" rx="10" fill={`url(#${id})`} />
      <rect width="150" height="200" rx="10" fill={`url(#${id}r)`} />
      <g transform="translate(75 78)">{ART[game]}</g>
      <text x="75" y="166" textAnchor="middle" className="thumb-name">
        {m.name.toUpperCase()}
      </text>
      <text x="75" y="184" textAnchor="middle" className="thumb-sub">
        MUFFINX ORIGINALS
      </text>
    </svg>
  );
}

const W = '#fff';
const S = 'rgba(0,0,0,.28)';

const pip = (x: number, y: number, c = '#1b2a3a') => <circle cx={x} cy={y} r="4" fill={c} />;

const ART: Record<CasinoGame, JSX.Element> = {
  dice: (
    <g>
      <g transform="rotate(-14) translate(-44 -30)">
        <rect width="52" height="52" rx="12" fill={S} transform="translate(3 5)" />
        <rect width="52" height="52" rx="12" fill={W} />
        {pip(14, 14)}
        {pip(26, 26)}
        {pip(38, 38)}
      </g>
      <g transform="rotate(12) translate(2 -12)">
        <rect width="46" height="46" rx="11" fill={S} transform="translate(3 5)" />
        <rect width="46" height="46" rx="11" fill="#ffe4c2" />
        {pip(13, 13)}
        {pip(33, 13)}
        {pip(13, 33)}
        {pip(33, 33)}
      </g>
    </g>
  ),
  mines: (
    <g>
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => <rect key={r * 3 + c} x={-45 + c * 31} y={-42 + r * 31} width="27" height="27" rx="6" fill="rgba(255,255,255,.16)" />),
      )}
      <g transform="translate(0 2) scale(1.5)">
        <path d="M-14-10h28l9 11L0 22-23 1z" fill={S} transform="translate(2 3)" />
        <path d="M-14-10h28l9 11L0 22-23 1z" fill="#8ff5c4" />
        <path d="M-23 1h46M-6-10 0 22M6-10 0 22" stroke="#1a8f5c" strokeWidth="1.6" fill="none" />
        <path d="M-14-10h28l9 11h-46z" fill="#c8ffe4" />
      </g>
    </g>
  ),
  limbo: (
    <g>
      <circle r="44" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="2" />
      <circle r="30" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="2" />
      <text y="10" textAnchor="middle" className="thumb-big">
        2.00×
      </text>
      <path d="M30-46 46-46 46-30" stroke={W} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18-34 46-46" stroke={W} strokeWidth="4" strokeLinecap="round" />
    </g>
  ),
  hilo: (
    <g>
      <g transform="rotate(-12) translate(-46 -36)">
        <rect width="50" height="70" rx="7" fill={S} transform="translate(3 4)" />
        <rect width="50" height="70" rx="7" fill={W} />
        <text x="9" y="22" className="thumb-card" fill="#1b2a3a">
          K
        </text>
        <path d="m25 40 7 9-7 9-7-9z" fill="#1b2a3a" />
      </g>
      <g transform="rotate(10) translate(-2 -30)">
        <rect width="50" height="70" rx="7" fill={S} transform="translate(3 4)" />
        <rect width="50" height="70" rx="7" fill={W} />
        <text x="9" y="22" className="thumb-card" fill="#d23a52">
          7
        </text>
        <path d="M25 58c-9-7-13-11-13-15.5a6.5 6.5 0 0 1 13-1 6.5 6.5 0 0 1 13 1C38 47 34 51 25 58z" fill="#d23a52" />
      </g>
    </g>
  ),
  plinko: (
    <g>
      {[0, 1, 2, 3, 4].map((r) =>
        Array.from({ length: r + 2 }, (_, i) => <circle key={r + '-' + i} cx={(i - (r + 1) / 2) * 18} cy={-40 + r * 17} r="3" fill="rgba(255,255,255,.75)" />),
      )}
      <circle cx="-9" cy="-24" r="7" fill="#c3f27a" stroke={S} strokeWidth="2" />
      {[-48, -24, 0, 24, 48].map((x, i) => (
        <rect key={x} x={x - 10} y="38" width="20" height="10" rx="3" fill={['#ff5c6c', '#ff9b4a', '#ffd36e', '#ff9b4a', '#ff5c6c'][i]} />
      ))}
    </g>
  ),
  keno: (
    <g>
      {Array.from({ length: 16 }, (_, i) => {
        const r = Math.floor(i / 4);
        const c = i % 4;
        const hit = [1, 6, 9, 15].includes(i);
        const pick = [3, 6, 12, 15].includes(i);
        return (
          <g key={i} transform={`translate(${-46 + c * 24} ${-46 + r * 24})`}>
            <rect width="20" height="20" rx="5" fill={hit && pick ? '#8ff5c4' : pick ? '#fff' : 'rgba(255,255,255,.18)'} />
            {hit && !pick && <circle cx="10" cy="10" r="4" fill="rgba(255,255,255,.7)" />}
          </g>
        );
      })}
    </g>
  ),
  crash: (
    <g>
      <path d="M-55 45h110M-55 45v-95" stroke="rgba(255,255,255,.3)" strokeWidth="2" />
      <path d="M-55 45C-10 42 20 20 40-30" stroke={W} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M-55 45C-10 42 20 20 40-30V45z" fill="rgba(255,255,255,.18)" />
      <circle cx="40" cy="-30" r="8" fill="#fff4d6" stroke={S} strokeWidth="2" />
      <text x="-50" y="-30" className="thumb-mid">
        5.21×
      </text>
    </g>
  ),
};
