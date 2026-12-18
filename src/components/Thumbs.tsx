import { go, hrefOf, toggleFav, useFavs, type CasinoGame } from '../ui';
import { I } from './Icons';
import { GAME_META } from '../casino/meta';
import { BakeryArt, DrillArt, DRILL_HUE, GemArt, PackArt, TIER_COLOR } from '../casino/ui/trioArt';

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
  yacht: (
    <g>
      <ellipse cx="0" cy="40" rx="60" ry="12" fill="rgba(0,0,0,.25)" />
      <g transform="rotate(-16) translate(-66 -2)">
        <rect width="40" height="40" rx="9" fill={S} transform="translate(3 4)" />
        <rect width="40" height="40" rx="9" fill={W} />
        {pip(11, 11)}
        {pip(29, 29)}
        {pip(20, 20)}
      </g>
      <g transform="rotate(8) translate(-16 -4)">
        <rect width="40" height="40" rx="9" fill={S} transform="translate(3 4)" />
        <rect width="40" height="40" rx="9" fill={W} />
        {pip(11, 11)}
        {pip(29, 11)}
        {pip(11, 29)}
        {pip(29, 29)}
        {pip(20, 20)}
      </g>
      <g transform="rotate(-6) translate(26 -10)">
        <rect width="40" height="40" rx="9" fill={S} transform="translate(3 4)" />
        <rect width="40" height="40" rx="9" fill="#ffd84a" />
        {pip(11, 10, '#5a3a00')}
        {pip(29, 10, '#5a3a00')}
        {pip(11, 20, '#5a3a00')}
        {pip(29, 20, '#5a3a00')}
        {pip(11, 30, '#5a3a00')}
        {pip(29, 30, '#5a3a00')}
      </g>
      <g transform="rotate(14) translate(-16 -64)">
        <rect width="34" height="34" rx="8" fill={S} transform="translate(3 4)" />
        <rect width="34" height="34" rx="8" fill="#c9c2ff" />
        {pip(17, 17, '#d23a52')}
      </g>
    </g>
  ),
  booster: (
    <g>
      <g transform="rotate(14) translate(30 4)">
        <rect x="-26" y="-36" width="52" height="72" rx="7" fill={S} transform="translate(3 4)" />
        <rect x="-26" y="-36" width="52" height="72" rx="7" fill="#1d1640" stroke={TIER_COLOR[3]} strokeWidth="3" />
        <g transform="translate(0 -2) scale(0.5)">
          <BakeryArt tier={3} idx={2} />
        </g>
      </g>
      <g transform="rotate(-10) translate(-22 -6) scale(0.55)">
        <PackArt />
      </g>
    </g>
  ),
  gems: (
    <g>
      <ellipse cx="0" cy="44" rx="58" ry="10" fill="rgba(0,0,0,.25)" />
      <g transform="translate(-36 14) scale(0.46)">
        <GemArt color={4} />
      </g>
      <g transform="translate(34 16) scale(0.46)">
        <GemArt color={0} />
      </g>
      <g transform="translate(0 -10) scale(0.62)">
        <GemArt color={6} />
      </g>
      <g transform="translate(-30 -40) scale(0.3)">
        <GemArt color={3} />
      </g>
      <g transform="translate(34 -36) scale(0.3)">
        <GemArt color={5} />
      </g>
    </g>
  ),
  dig: (
    <g>
      <path d="M-75 -6 H75 V60 H-75z" fill="#5a3a22" />
      <path d="M-75 -6 C-50 -12 -30 0 0 -6 C30 -12 50 0 75 -6 V8 H-75z" fill="#7a5233" />
      <path d="M-75 22 C-40 16 -20 30 10 22 C40 14 60 26 75 22 V34 H-75z" fill="#3f2818" />
      <path d="M-4 -6 V40" stroke="#1a0f08" strokeWidth="14" strokeLinecap="round" />
      {[
        [-40, 30, 4],
        [36, 44, 5],
        [52, 10, 3],
      ].map(([x, y, i]) => (
        <g key={i} transform={`translate(${x} ${y}) scale(0.16)`}>
          <GemArt color={i} />
        </g>
      ))}
      <g transform="translate(-4 44) scale(0.62)">
        <DrillArt hue={DRILL_HUE[0]} />
      </g>
    </g>
  ),
  blackjack: (
    <g>
      <g transform="rotate(-12) translate(-46 -36)">
        <rect width="50" height="70" rx="7" fill={S} transform="translate(3 4)" />
        <rect width="50" height="70" rx="7" fill={W} />
        <text x="9" y="22" className="thumb-card" fill="#1b2a3a">
          A
        </text>
        <path d="M25 38c-6 6-11 9-11 13.5a5 5 0 0 0 8.6 3.4L21 60h8l-1.6-5.1A5 5 0 0 0 36 51.5C36 47 31 44 25 38z" fill="#1b2a3a" />
      </g>
      <g transform="rotate(10) translate(-2 -30)">
        <rect width="50" height="70" rx="7" fill={S} transform="translate(3 4)" />
        <rect width="50" height="70" rx="7" fill={W} />
        <text x="9" y="22" className="thumb-card" fill="#d23a52">
          K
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
  chicken: (
    <g>
      {[-30, 0, 30].map((x) => (
        <path key={x} d={`M${x} -54v108`} stroke="rgba(255,255,255,.35)" strokeWidth="3" strokeDasharray="10 9" />
      ))}
      <g transform="translate(36 -26)">
        <rect x="-11" y="-18" width="22" height="36" rx="7" fill={S} transform="translate(2 3)" />
        <rect x="-11" y="-18" width="22" height="36" rx="7" fill="#ff5c6c" />
        <rect x="-8" y="-10" width="16" height="8" rx="2" fill="#ffd2d7" />
      </g>
      <g transform="translate(-12 14)">
        <ellipse cx="2" cy="26" rx="20" ry="5" fill={S} />
        <path d="M-6 22v6M6 22v6" stroke="#ff9b2f" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="0" cy="6" rx="22" ry="20" fill={W} />
        <circle cx="12" cy="-12" r="13" fill={W} />
        <path d="M6-28c2-6 9-6 9 0 3-5 9-2 7 3" fill="#ff5c6c" />
        <path d="M24-13l9 3-9 4z" fill="#ffb02e" />
        <circle cx="15" cy="-14" r="2.6" fill="#1b2a3a" />
        <path d="M-14 4c6 6 14 6 18 0" stroke="#e8e0d0" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
    </g>
  ),
  moles: (
    <g>
      {[-38, 0, 38].map((x, i) => (
        <ellipse key={x} cx={x} cy={i === 1 ? 42 : 30} rx="17" ry="6" fill="rgba(0,0,0,.32)" />
      ))}
      <g transform="translate(0 42)">
        <path d="M-17 0v-30a17 17 0 0 1 34 0V0z" fill="#8a5a3c" />
        <ellipse cx="0" cy="-18" rx="11" ry="9" fill="#c99a76" />
        <circle cx="-6" cy="-32" r="2.6" fill="#1b2a3a" />
        <circle cx="6" cy="-32" r="2.6" fill="#1b2a3a" />
        <ellipse cx="0" cy="-23" rx="4.5" ry="3.4" fill="#ff8fa0" />
        <ellipse cx="0" cy="0" rx="18" ry="6" fill="#4a2f1f" opacity=".55" />
      </g>
      <g transform="translate(14 -40) rotate(28)">
        <rect x="-5" y="-4" width="10" height="44" rx="4" fill="#ffd9a8" />
        <rect x="-20" y="-20" width="40" height="20" rx="7" fill={S} transform="translate(2 3)" />
        <rect x="-20" y="-20" width="40" height="20" rx="7" fill="#c3f27a" />
      </g>
      <path d="M-30-18l-8-6M-34-4h-10M30-6l9-4" stroke={W} strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
  flip: (
    <g>
      <ellipse cx="4" cy="44" rx="30" ry="6" fill={S} />
      <g transform="translate(-14 -4)">
        <circle r="36" fill="#c98a12" />
        <circle r="33" fill="#ffd257" />
        <circle r="24" fill="none" stroke="#e0a524" strokeWidth="3" />
        <text y="11" textAnchor="middle" className="thumb-big" fill="#9a5b0d">
          ×2
        </text>
      </g>
      <g transform="translate(36 -38) rotate(20)">
        <ellipse rx="18" ry="7" fill="#c98a12" />
        <ellipse rx="18" ry="5" fill="#ffd257" cy="-1.5" />
      </g>
    </g>
  ),
  viper: (
    <g>
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2, 3].map((c) =>
          r === 0 || r === 3 || c === 0 || c === 3 ? (
            <rect key={r + '-' + c} x={-52 + c * 26} y={-56 + r * 26} width="23" height="23" rx="5" fill={(r + c) % 2 ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.12)'} />
          ) : null,
        ),
      )}
      <path d="M-34 30c10-14 22 6 32-8s20-2 26-18" stroke="#ffd257" strokeWidth="9" fill="none" strokeLinecap="round" />
      <path d="M-34 30c10-14 22 6 32-8s20-2 26-18" stroke="#1b8a5a" strokeWidth="3" fill="none" strokeLinecap="round" strokeDasharray="2 6" />
      <circle cx="25" cy="3" r="9" fill="#ffd257" />
      <circle cx="28" cy="0" r="2.2" fill="#1b2a3a" />
      <path d="M33 6l6 3-6 1" stroke="#ff4d6d" strokeWidth="2" fill="none" strokeLinecap="round" />
      <g transform="translate(-6 -10) rotate(-12)">
        <rect x="-11" y="-11" width="22" height="22" rx="5" fill={W} />
        {pip(-5, -5)}
        {pip(5, 5)}
      </g>
    </g>
  ),
  balloon: (
    <g>
      <ellipse cx="2" cy="4" rx="38" ry="44" fill={S} />
      <ellipse cx="0" cy="0" rx="38" ry="44" fill="#ff5fa2" />
      <ellipse cx="-14" cy="-18" rx="9" ry="14" fill="#fff" opacity=".35" transform="rotate(-24 -14 -18)" />
      <path d="M-5 44h10l-5 7z" fill="#d93d83" />
      <path d="M0 51c-6 8 6 10 0 18" stroke={W} strokeWidth="2" fill="none" />
      <text y="10" textAnchor="middle" className="thumb-big" fill="#fff">
        ×24
      </text>
      <path d="M44-30l8-6M46-14h10M-44-30l-8-6" stroke={W} strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
  slot: (
    <g>
      <rect x="-56" y="-46" width="112" height="92" rx="12" fill="rgba(0,0,0,.25)" />
      {[0, 1, 2].map((c) =>
        [0, 1, 2].map((r) => (
          <rect key={c + '-' + r} x={-50 + c * 34} y={-40 + r * 28} width="30" height="24" rx="6" fill="rgba(255,255,255,.16)" />
        )),
      )}
      <text x="-35" y="-21" textAnchor="middle" fontSize="18">🧁</text>
      <text x="-1" y="-21" textAnchor="middle" fontSize="18">🍩</text>
      <text x="33" y="-21" textAnchor="middle" fontSize="18">🍰</text>
      <text x="-35" y="7" textAnchor="middle" fontSize="18">🍪</text>
      <text x="33" y="7" textAnchor="middle" fontSize="18">🧁</text>
      <text x="-1" y="35" textAnchor="middle" fontSize="18">🧁</text>
      <circle cx="-1" cy="1" r="15" fill="#ffd257" stroke="#fff" strokeWidth="3" />
      <text x="-1" y="6" textAnchor="middle" fontSize="12" fontWeight="800" fill="#7a1fa8">×50</text>
      <path d="M-62-52l10 8M62-52l-10 8M-62 52l10-8M62 52l-10-8" stroke="#ffd257" strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
  deadlock: (
    <g>
      <circle r="62" fill="none" stroke="#ff1f3d" strokeWidth="1.5" strokeDasharray="3 5" opacity=".7" />
      <path d="M-70 0h22M48 0h22M0-70v22M0 48v22" stroke="#ff1f3d" strokeWidth="2.5" />
      <circle r="42" fill="#1a1a1f" stroke="#d9dde4" strokeWidth="4" />
      <circle r="42" fill="none" stroke="#ff1f3d" strokeWidth="1.5" opacity=".5" transform="scale(1.12)" />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i * Math.PI) / 3 - Math.PI / 2;
        return <circle key={i} cx={Math.cos(a) * 24} cy={Math.sin(a) * 24} r="10" fill={i === 0 ? '#ff1f3d' : '#050507'} stroke={i === 0 ? '#ffd0d6' : '#5a5f6a'} strokeWidth="2" />;
      })}
      <circle r="6" fill="#d9dde4" />
      <text y="70" textAnchor="middle" fontSize="15" fontWeight="900" fill="#ffd257" letterSpacing="1">
        10,000×
      </text>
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

/** 크립토 상품 포스터 일러스트 (자체 제작, 오른쪽 170×170) — 배경 그라데이션과 글자는 CSS/HTML 이 맡는다 */
export function CryptoPoster({ kind }: { kind: 'futures' | 'binary' }) {
  return (
    <svg viewBox="150 0 170 170" className="cp-svg" aria-hidden="true">
      <defs>
        <radialGradient id={'cp-r-' + kind} cx="0.6" cy="0.35" r="0.6">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="150" width="170" height="170" fill={`url(#cp-r-${kind})`} />
      {kind === 'futures' ? FUTURES_ART : BINARY_ART}
    </svg>
  );
}

const UP = '#3ee6a0';
const DN = '#ff5c7a';

const candle = (x: number, o: number, c: number, hi: number, lo: number) => {
  const up = c < o;
  return (
    <g key={x}>
      <path d={`M${x} ${hi}V${lo}`} stroke={up ? UP : DN} strokeWidth="2.4" strokeLinecap="round" />
      <rect x={x - 7} y={Math.min(o, c)} width="14" height={Math.max(4, Math.abs(o - c))} rx="2.5" fill={up ? UP : DN} />
    </g>
  );
};

const FUTURES_ART = (
  <g>
    <g opacity="0.95">
      {candle(178, 118, 100, 92, 126)}
      {candle(202, 102, 112, 96, 120)}
      {candle(226, 112, 84, 76, 118)}
      {candle(250, 86, 92, 78, 100)}
      {candle(274, 92, 58, 50, 98)}
      {candle(298, 60, 34, 26, 66)}
    </g>
    <path d="M166 128 202 106 226 112 266 76 310 36" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity=".85" />
    <g transform="translate(240 150)">
      <rect x="-30" y="-13" width="60" height="26" rx="13" fill="rgba(0,0,0,.35)" />
      <text y="6" textAnchor="middle" className="cp-tag">
        125×
      </text>
    </g>
  </g>
);

const BINARY_ART = (
  <g>
    <circle cx="246" cy="76" r="56" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="2" />
    <circle cx="246" cy="76" r="56" fill="none" stroke="#fff" strokeWidth="4" strokeDasharray="91 274" strokeLinecap="round" transform="rotate(-90 246 76)" />
    <g transform="translate(222 76)">
      <path d="M-16 6 0-14 16 6Z" fill={UP} />
      <rect x="-6" y="4" width="12" height="18" rx="3" fill={UP} />
    </g>
    <g transform="translate(270 76)">
      <path d="M-16-6 0 14 16-6Z" fill={DN} />
      <rect x="-6" y="-22" width="12" height="18" rx="3" fill={DN} />
    </g>
    <text x="246" y="162" textAnchor="middle" className="cp-tag">
      15s · 2m
    </text>
  </g>
);

/** 즐겨찾기 별 (썸네일 모서리 · 게임 화면) */
export function FavStar({ game, cls = '' }: { game: CasinoGame; cls?: string }) {
  const on = useFavs().includes(game);
  return (
    <button
      className={'fav-star ' + cls + (on ? ' on' : '')}
      aria-label={on ? '즐겨찾기 해제' : '즐겨찾기'}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFav(game);
      }}
    >
      <I.Star size={16} />
    </button>
  );
}

/** 게임 썸네일 링크 + 즐겨찾기 별 */
export function ThumbLink({ game, className = 'thumb' }: { game: CasinoGame; className?: string }) {
  return (
    <div className={'thumb-wrap ' + className}>
      <a href={hrefOf('casino', game)} onClick={(e) => (e.preventDefault(), go('casino', game))} draggable={false}>
        <GameThumb game={game} />
      </a>
      <FavStar game={game} />
    </div>
  );
}
