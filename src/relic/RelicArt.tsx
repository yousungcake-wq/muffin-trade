import { useId } from 'react';
import { BACKDROPS, MATERIALS, SYMBOLS, TYPES, type Relic } from './catalog';

/** 그림에 쓰는 색: 본체 m · 밝은 면 l · 어두운 면 d · 장식 a · 빛 g · 본체 채우기 f */
interface P {
  m: string;
  l: string;
  d: string;
  a: string;
  g: string;
  f: string;
}

/** 배경에 흩뿌리는 문양 위치 (x, y, 크기, 회전) — 가운데는 비워 둔다 */
const SPOTS: [number, number, number, number][] = [
  [10, 12, 9, -12], [32, 6, 7, 10], [58, 7, 7, -6], [84, 12, 9, 14],
  [5, 38, 7, 8], [94, 40, 7, -10], [7, 66, 8, -16], [93, 66, 8, 12],
  [14, 90, 9, 6], [38, 94, 7, -8], [63, 94, 7, 10], [87, 89, 9, -14],
  [22, 26, 5, 20], [78, 26, 5, -20], [22, 78, 5, -18], [78, 78, 5, 18],
];

/**
 * 유물 그림 (정사각형). 배경 · 문양 · 본체 · 희귀 효과.
 * bare: 배경 없이 본체만 (작은 아이콘용)
 */
export function RelicArt({ r, size, bare, still }: { r: Pick<Relic, 'type' | 'model' | 'bg' | 'sym'>; size?: number | string; bare?: boolean; still?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const mat = MATERIALS[r.model];
  const bg = BACKDROPS[r.bg];
  const sym = SYMBOLS[r.sym];
  const [m, l, d, a, g] = mat.c;
  const f = mat.flow ? `url(#${uid}fl)` : `url(#${uid}b)`;
  const p: P = { m, l, d, a, g, f };
  const draw = ART[TYPES[r.type]?.key] ?? FALLBACK;
  const rare = !!mat.shine;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={'relic-art' + (still ? ' still' : '')} role="img">
      <defs>
        <radialGradient id={uid + 'bg'} cx="50%" cy="45%" r="70%">
          <stop offset="0" stopColor={bg.c[0]} />
          <stop offset="1" stopColor={bg.c[1]} />
        </radialGradient>
        <linearGradient id={uid + 'b'} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor={l} />
          <stop offset="0.45" stopColor={m} />
          <stop offset="1" stopColor={d} />
        </linearGradient>
        <linearGradient id={uid + 'fl'} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={m} />
          <stop offset="0.33" stopColor={l} />
          <stop offset="0.66" stopColor={a} />
          <stop offset="1" stopColor={m} />
          {!still && <animateTransform attributeName="gradientTransform" type="rotate" values="0 .5 .5;360 .5 .5" dur="6s" repeatCount="indefinite" />}
        </linearGradient>
        <radialGradient id={uid + 'gl'} r="0.5">
          <stop offset="0" stopColor={g} stopOpacity="0.75" />
          <stop offset="1" stopColor={g} stopOpacity="0" />
        </radialGradient>
        {bg.aurora && (
          <linearGradient id={uid + 'au'} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
            {!still && <animateTransform attributeName="gradientTransform" type="translate" values="-1 0;1 0" dur="3.2s" repeatCount="indefinite" />}
          </linearGradient>
        )}
      </defs>
      {!bare && (
        <>
          <rect width="100" height="100" fill={`url(#${uid}bg)`} />
          {bg.aurora && <rect width="100" height="100" fill={`url(#${uid}au)`} />}
          <g fill="#fff" opacity="0.13">
            {SPOTS.map(([x, y, s, rot], i) => (
              <path key={i} d={sym.d} transform={`translate(${x - s / 2} ${y - s / 2}) rotate(${rot} ${s / 2} ${s / 2}) scale(${s / 24})`} />
            ))}
          </g>
          <circle cx="50" cy="52" r="36" fill={`url(#${uid}gl)`} opacity={rare ? 0.9 : 0.5} />
        </>
      )}
      <g className="ra-body" opacity={mat.glass ? 0.86 : 1}>
        <ellipse cx="50" cy="86" rx="22" ry="4" fill="#000" opacity="0.28" />
        {draw(p)}
      </g>
      {rare && !bare && (
        <g className="ra-spark" fill={a}>
          {[
            [22, 30, 2.2],
            [79, 34, 1.8],
            [74, 74, 2.4],
            [26, 70, 1.6],
          ].map(([x, y, s], i) => (
            <path key={i} d={`M${x} ${y - s * 2}L${x + s * 0.5} ${y - s * 0.5}L${x + s * 2} ${y}L${x + s * 0.5} ${y + s * 0.5}L${x} ${y + s * 2}L${x - s * 0.5} ${y + s * 0.5}L${x - s * 2} ${y}L${x - s * 0.5} ${y - s * 0.5}z`} style={{ animationDelay: i * 0.4 + 's' }} />
          ))}
        </g>
      )}
    </svg>
  );
}

const S = 'rgba(255,255,255,.55)';

/** 종류 key → 그림. 새 종류를 TYPES 에 넣으면 여기에도 같은 key 로 추가 */
const ART: Record<string, (p: P) => JSX.Element> = {
  // 엠버 코어: 육각 결정 + 안의 불씨
  core: (p) => (
    <g>
      <path d="M50 16l22 13v26L50 84 28 55V29z" fill={p.f} stroke={p.d} strokeWidth="2" />
      <path d="M50 16l22 13-22 12-22-12z" fill={p.l} opacity=".55" />
      <path d="M50 41v43" stroke={p.d} strokeWidth="1.2" opacity=".6" />
      <path d="M50 66c-6 0-9-4-9-9 0-6 6-8 6-14 3 3 4 6 4 8 2-2 2-4 2-6 4 4 6 7 6 12 0 5-3 9-9 9z" fill={p.g} />
      <path d="M50 64c-3 0-4-2-4-4 0-3 3-4 3-7 2 2 5 4 5 7 0 2-2 4-4 4z" fill="#fff" opacity=".85" />
      <path d="M34 31l6 4" stroke={S} strokeWidth="2.5" strokeLinecap="round" />
    </g>
  ),
  // 머핀 왕관
  crown: (p) => (
    <g>
      <path d="M22 66l-4-32 16 14 16-24 16 24 16-14-4 32z" fill={p.f} stroke={p.d} strokeWidth="2" strokeLinejoin="round" />
      <rect x="21" y="64" width="58" height="12" rx="3" fill={p.m} stroke={p.d} strokeWidth="2" />
      <circle cx="18" cy="33" r="4" fill={p.a} stroke={p.d} strokeWidth="1.5" />
      <circle cx="50" cy="23" r="5" fill={p.a} stroke={p.d} strokeWidth="1.5" />
      <circle cx="82" cy="33" r="4" fill={p.a} stroke={p.d} strokeWidth="1.5" />
      <circle cx="35" cy="70" r="3" fill={p.g} />
      <circle cx="50" cy="70" r="3.5" fill={p.a} />
      <circle cx="65" cy="70" r="3" fill={p.g} />
      <path d="M30 50l4 10" stroke={S} strokeWidth="2.5" strokeLinecap="round" />
    </g>
  ),
  // 달빛 등불
  lantern: (p) => (
    <g>
      <path d="M44 14h12l-2 6h-8z" fill={p.m} stroke={p.d} strokeWidth="1.5" />
      <path d="M50 8a5 5 0 0 1 0 6" stroke={p.d} strokeWidth="2" fill="none" />
      <path d="M33 26h34l-4 6H37z" fill={p.f} stroke={p.d} strokeWidth="2" />
      <rect x="36" y="32" width="28" height="38" rx="4" fill="#0d1430" opacity=".55" stroke={p.d} strokeWidth="2" />
      <path d="M56 42a10 10 0 1 0 3 16 8 8 0 0 1-3-16z" fill={p.g} />
      <path d="M36 44h28M36 58h28M50 32v38" stroke={p.m} strokeWidth="2" />
      <path d="M33 70h34l-3 8H36z" fill={p.f} stroke={p.d} strokeWidth="2" />
      <path d="M40 36v10" stroke={S} strokeWidth="2" strokeLinecap="round" />
    </g>
  ),
  // 유령 촛불
  candle: (p) => (
    <g>
      <path d="M50 12c7 8 10 13 10 19a10 10 0 0 1-20 0c0-6 3-11 10-19z" fill={p.g} opacity=".9" />
      <circle cx="46.5" cy="30" r="1.8" fill="#11131c" />
      <circle cx="53.5" cy="30" r="1.8" fill="#11131c" />
      <ellipse cx="50" cy="35" rx="2" ry="2.6" fill="#11131c" />
      <path d="M50 41v5" stroke="#222" strokeWidth="1.5" />
      <rect x="38" y="46" width="24" height="34" rx="3" fill={p.f} stroke={p.d} strokeWidth="2" />
      <path d="M38 50c4 0 4 8 8 8s2-8 6-8 4 6 10 6" fill="none" stroke={p.l} strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="50" cy="80" rx="16" ry="4" fill={p.m} stroke={p.d} strokeWidth="2" />
      <path d="M42 62v12" stroke={S} strokeWidth="2.5" strokeLinecap="round" />
    </g>
  ),
  // 황금 머핀
  muffin: (p) => (
    <g>
      <path d="M24 46c0-14 12-24 26-24s26 10 26 24c0 4-3 6-6 6H30c-3 0-6-2-6-6z" fill={p.f} stroke={p.d} strokeWidth="2" />
      <circle cx="40" cy="36" r="3" fill={p.d} opacity=".6" />
      <circle cx="56" cy="31" r="2.5" fill={p.d} opacity=".6" />
      <circle cx="62" cy="42" r="2.5" fill={p.d} opacity=".6" />
      <path d="M28 52h44l-6 28H34z" fill={p.m} stroke={p.d} strokeWidth="2" strokeLinejoin="round" />
      <path d="M36 54l3 24M44 54l1.5 24M52 54v24M60 54l-1.5 24M66 54l-3 24" stroke={p.d} strokeWidth="1.6" opacity=".7" />
      <circle cx="50" cy="18" r="4" fill={p.a} stroke={p.d} strokeWidth="1.5" />
      <path d="M33 38c2-5 6-8 10-9" stroke={S} strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </g>
  ),
  // 태엽 심장
  heart: (p) => (
    <g>
      <g fill={p.m} stroke={p.d} strokeWidth="1.5">
        {Array.from({ length: 10 }, (_, i) => (
          <rect key={i} x="47" y="14" width="6" height="8" rx="1" transform={`rotate(${i * 36} 50 52)`} />
        ))}
      </g>
      <path d="M50 80S22 64 22 44a14 14 0 0 1 28-6 14 14 0 0 1 28 6c0 20-28 36-28 36z" fill={p.f} stroke={p.d} strokeWidth="2" />
      <circle cx="50" cy="50" r="9" fill={p.d} />
      <path d="M50 44a3 3 0 0 1 2 5l1 7h-6l1-7a3 3 0 0 1 2-5z" fill={p.g} />
      <path d="M80 30h6v6h-6zM83 36v6" stroke={p.d} strokeWidth="2" fill={p.a} />
      <path d="M30 40c1-4 4-7 8-7" stroke={S} strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </g>
  ),
  // 해골 주사위
  dice: (p) => (
    <g>
      <path d="M50 18l28 14v32L50 80 22 64V32z" fill={p.m} stroke={p.d} strokeWidth="2" strokeLinejoin="round" />
      <path d="M50 18l28 14-28 14-28-14z" fill={p.l} />
      <path d="M50 46v34L22 64V32z" fill={p.d} opacity=".45" />
      <g fill={p.d}>
        <ellipse cx="50" cy="32" rx="7" ry="4" />
      </g>
      <circle cx="47" cy="31.5" r="1.4" fill={p.a} />
      <circle cx="53" cy="31.5" r="1.4" fill={p.a} />
      <circle cx="31" cy="48" r="3" fill={p.a} />
      <circle cx="41" cy="62" r="3" fill={p.a} />
      <circle cx="60" cy="52" r="3" fill={p.a} />
      <circle cx="69" cy="62" r="3" fill={p.a} />
      <circle cx="60" cy="66" r="3" fill={p.a} />
      <circle cx="69" cy="48" r="3" fill={p.a} />
    </g>
  ),
  // 폭풍 병
  jar: (p) => (
    <g>
      <rect x="42" y="12" width="16" height="10" rx="2" fill="#a0703a" stroke="#4a2e10" strokeWidth="1.5" />
      <path d="M42 22h16v6c10 4 16 12 16 24 0 16-10 28-24 28S26 68 26 52c0-12 6-20 16-24z" fill={p.f} opacity=".55" stroke={p.d} strokeWidth="2" />
      <path d="M36 50c4-6 10-6 14-2s10 4 14-2" stroke="#fff" strokeOpacity=".5" strokeWidth="2" fill="none" />
      <path d="M53 40l-9 16h7l-5 14 12-18h-7l4-12z" fill={p.g} stroke="#fff" strokeWidth="1" />
      <path d="M34 46c-2 6-2 14 2 20" stroke={S} strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  ),
  // 별자리 나침반
  compass: (p) => (
    <g>
      <circle cx="50" cy="52" r="30" fill={p.f} stroke={p.d} strokeWidth="2" />
      <circle cx="50" cy="52" r="23" fill="#0d1430" stroke={p.l} strokeWidth="1.5" />
      <rect x="46" y="16" width="8" height="8" rx="2" fill={p.m} stroke={p.d} strokeWidth="1.5" />
      <g fill={p.a} opacity=".8">
        <circle cx="38" cy="42" r="1" />
        <circle cx="64" cy="46" r="1.2" />
        <circle cx="58" cy="66" r="1" />
        <circle cx="40" cy="62" r="1.1" />
      </g>
      <path d="M50 32l5 20-5 20-5-20z" fill={p.g} />
      <path d="M50 32l5 20h-10z" fill="#fff" opacity=".8" />
      <circle cx="50" cy="52" r="3" fill={p.m} stroke={p.d} />
    </g>
  ),
  // 용의 알
  egg: (p) => (
    <g>
      <path d="M50 14c14 0 24 24 24 40 0 15-11 26-24 26S26 69 26 54c0-16 10-40 24-40z" fill={p.f} stroke={p.d} strokeWidth="2" />
      <g fill="none" stroke={p.d} strokeWidth="1.4" opacity=".55">
        <path d="M34 46q6 5 12 0q6 5 12 0q6 5 12 0" />
        <path d="M30 58q7 5 14 0q6 5 12 0q7 5 14 0" />
        <path d="M33 70q6 5 12 0q5 5 10 0q6 5 12 0" />
      </g>
      <path d="M52 30l-3 7 4 3-2 6" stroke={p.g} strokeWidth="2" fill="none" />
      <path d="M38 30c2-6 6-10 10-11" stroke={S} strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  ),
  // 저주 거울
  mirror: (p) => (
    <g>
      <rect x="45" y="62" width="10" height="22" rx="4" fill={p.m} stroke={p.d} strokeWidth="2" />
      <ellipse cx="50" cy="40" rx="22" ry="26" fill={p.f} stroke={p.d} strokeWidth="2" />
      <ellipse cx="50" cy="40" rx="16" ry="20" fill="#1a1530" stroke={p.l} strokeWidth="1.5" />
      <path d="M44 38q2-3 4 0M52 38q2-3 4 0" stroke={p.g} strokeWidth="1.6" fill="none" />
      <path d="M44 48q6 5 12 0" stroke={p.g} strokeWidth="1.6" fill="none" />
      <path d="M58 24l-5 10 4 4-6 8" stroke="#fff" strokeOpacity=".7" strokeWidth="1.2" fill="none" />
      <circle cx="50" cy="14" r="3" fill={p.a} />
    </g>
  ),
  // 불사조 깃펜
  quill: (p) => (
    <g>
      <path d="M70 14C48 18 34 36 30 62l6 2c4-22 16-38 34-50z" fill={p.f} stroke={p.d} strokeWidth="2" />
      <path d="M70 14C60 30 48 44 33 63" stroke={p.d} strokeWidth="1.5" />
      <g stroke={p.l} strokeWidth="1.3" opacity=".7">
        <path d="M60 22l6 2M54 30l7 2M48 38l7 2M43 46l6 2" />
      </g>
      <path d="M33 63l-5 14 3 1 6-13z" fill={p.d} />
      <path d="M70 10c4 4 6 8 4 12-2-2-4-2-6-1 1-3 1-6 2-11z" fill={p.g} />
      <path d="M26 80c6-2 10-2 16 0" stroke={p.g} strokeWidth="2" strokeLinecap="round" />
    </g>
  ),
  // 은하 구슬
  orb: (p) => (
    <g>
      <path d="M36 76h28l-4-8H40z" fill={p.m} stroke={p.d} strokeWidth="2" />
      <rect x="32" y="76" width="36" height="6" rx="2" fill={p.f} stroke={p.d} strokeWidth="2" />
      <circle cx="50" cy="44" r="26" fill="#120a36" stroke={p.l} strokeWidth="2" />
      <path d="M30 48c10-10 30-14 40-6-10 2-24 6-40 6z" fill={p.g} opacity=".7" />
      <path d="M34 36c10 4 22 4 32-2-6 8-22 10-32 2z" fill={p.a} opacity=".5" />
      <g fill="#fff">
        <circle cx="40" cy="32" r="1" />
        <circle cx="60" cy="56" r="1.2" />
        <circle cx="56" cy="30" r=".8" />
        <circle cx="38" cy="56" r=".9" />
      </g>
      <path d="M36 30c3-4 7-6 11-7" stroke={S} strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  ),
  // 사자 인장 반지
  seal: (p) => (
    <g>
      <ellipse cx="50" cy="62" rx="24" ry="18" fill="none" stroke={p.f} strokeWidth="9" />
      <ellipse cx="50" cy="62" rx="24" ry="18" fill="none" stroke={p.d} strokeWidth="1.5" opacity=".6" />
      <rect x="32" y="20" width="36" height="32" rx="10" fill={p.f} stroke={p.d} strokeWidth="2" />
      <circle cx="50" cy="36" r="12" fill={p.d} opacity=".55" />
      <g fill={p.a}>
        {Array.from({ length: 10 }, (_, i) => (
          <circle key={i} cx={50 + Math.cos((i * Math.PI) / 5) * 9} cy={36 + Math.sin((i * Math.PI) / 5) * 9} r="2.6" />
        ))}
      </g>
      <circle cx="50" cy="36" r="6" fill={p.m} />
      <circle cx="47.8" cy="35" r="1" fill={p.d} />
      <circle cx="52.2" cy="35" r="1" fill={p.d} />
      <path d="M48 39q2 1.5 4 0" stroke={p.d} strokeWidth="1" fill="none" />
    </g>
  ),
};

/** 그림이 아직 없는 종류: 빛나는 보석 */
const FALLBACK = (p: P) => (
  <g>
    <path d="M50 18l24 22-24 44-24-44z" fill={p.f} stroke={p.d} strokeWidth="2" />
    <path d="M26 40h48M38 40l12-22 12 22M38 40l12 44 12-44" stroke={p.d} strokeWidth="1.4" fill="none" opacity=".7" />
    <path d="M40 30l6-6" stroke={S} strokeWidth="2.5" strokeLinecap="round" />
  </g>
);
