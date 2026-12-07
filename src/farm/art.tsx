/** 농장 픽셀 아트 — 12×12 격자에 직접 찍은 원본 도트 */
import type { CropId, ItemId, Tile } from './farm';
import { CROP } from './farm';

type Pal = Record<string, string>;

const BASE: Pal = {
  g: '#6cc644',
  G: '#3f8f2e',
  s: '#8a6234',
  n: '#e9d9a6',
  // 도구
  c: '#b9c6d3',
  C: '#6f8294',
  e: '#d9e4ee',
  b: '#9a6a3c',
  B: '#6b4423',
  w: '#7fd0ff',
  M: '#c9d2dc',
  m: '#7d8a98',
  y: '#ffd24a',
  Y: '#d99a1e',
  k: '#fff4c2',
  // 땅
  a: '#3a3550',
  A: '#5d5878',
  q: '#8c8350',
  Q: '#5f5733',
  // 작물
  p: '#ec6f95',
  W: '#f6f1e4',
  V: '#d9d1bd',
  o: '#f59632',
  O: '#c8661c',
  i: '#c4ecff',
  I: '#78c3ee',
  f: '#eafcff',
  F: '#a3dbee',
  u: '#8fe3f0',
  U: '#3e9fc2',
  z: '#ffe066',
  Z: '#e9a92c',
  v: '#dcbcff',
  x: '#9a68e0',
  r: '#ff9ad5',
  R: '#d0539a',
  h: '#ffffff',
};

/** 정원별 잎 색 (같은 새싹 도트를 정원마다 다르게) */
export const LEAF: Pal[] = [
  { g: '#6cc644', G: '#3f8f2e' },
  { g: '#7fe0c8', G: '#3a9c8f' },
  { g: '#b393ff', G: '#6c4fc4' },
];

/** 정원 테마 색 (바구니 · 자물쇠 · 비옥도 아이콘) */
export const THEME = ['#a6e43c', '#7fd3ff', '#c792ff'];
const themePal = (g: number): Pal => ({ t: THEME[g], T: shade(THEME[g]) });
function shade(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v * 0.62);
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}

const S: Record<string, string[]> = {
  can: [
    '............',
    '...CCCC.....',
    '..C....C....',
    '..C....C....',
    '.cccccccc..e',
    '.ccccccccee.',
    '.cecccccce..',
    '.ceccccccC..',
    '.ceccccccC..',
    '.ccccccccC..',
    '..CCCCCCC...',
    '............',
  ],
  bucket: [
    '............',
    '...mmmmmm...',
    '..m......m..',
    '..m......m..',
    '.bbbbbbbbbb.',
    '.bwwwwwwwwb.',
    '..bBbbbbBb..',
    '..bBbbbbBb..',
    '..bmmmmmmb..',
    '...bBbbBb...',
    '...bbbbbb...',
    '............',
  ],
  hoe: [
    '............',
    '.......MMMM.',
    '.......MmmMM',
    '......bb..MM',
    '.....bb.....',
    '....bb......',
    '...bb.......',
    '..bb........',
    '.bb.........',
    'bb..........',
    '............',
    '............',
  ],
  coin: [
    '............',
    '............',
    '....yyyy....',
    '...ykkyyy...',
    '..ykyyyyYy..',
    '..yyyYYyYy..',
    '..yyyYYyYy..',
    '..yyyyyyYy..',
    '...yYYYYy...',
    '....yyyy....',
    '............',
    '............',
  ],
  stone: [
    '............',
    '............',
    '............',
    '............',
    '....aaaa....',
    '...aAAAAa...',
    '..aAAhAAAa..',
    '..aAAAAAAa..',
    '.aAAAAAAAAa.',
    '.aAAAAAAAaa.',
    '..aaaaaaaa..',
    '............',
  ],
  cracked: [
    '............',
    '............',
    '............',
    '............',
    '....aaaa....',
    '...aAAaAa...',
    '..aAAAaAAa..',
    '..aAAaAAAa..',
    '.aAaaAAAAAa.',
    '.aAAAAaAAaa.',
    '..aaaaaaaa..',
    '............',
  ],
  weed: [
    '............',
    '............',
    '............',
    '............',
    '..q.....q...',
    '..qQ..q.Qq..',
    '...q.qQ.q...',
    '.q.Qq.qQq.q.',
    '.Qq.qQqq.qQ.',
    '..qQqqQqqq..',
    '...QqqqqQ...',
    '............',
  ],
  seed: [
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '....n..n....',
    '......n.....',
    '............',
  ],
  sprout: [
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '....g..g....',
    '....Gg.gG...',
    '.....gg.....',
    '......g.....',
    '......g.....',
    '............',
  ],
  leafy: [
    '............',
    '............',
    '............',
    '...gg..gg...',
    '..gGgg.gGg..',
    '...gGgggG...',
    '....ggGg....',
    '.....gg.....',
    '......g.....',
    '...gg.g.....',
    '....Ggg.....',
    '............',
  ],
  basket: [
    '............',
    '............',
    '...TTTTTT...',
    '..T......T..',
    '..T......T..',
    'tttttttttttt',
    '.TtTtTtTtTt.',
    '.tTtTtTtTtT.',
    '.TtTtTtTtTt.',
    '..tttttttt..',
    '............',
    '............',
  ],
  fert: [
    '............',
    '.t.......t..',
    'tTt.....tTt.',
    '.t...gg..t..',
    '....gGg.....',
    '..gg.g......',
    '..gGgg......',
    '.....g......',
    '...bbbbbb...',
    '..bBBBBBBb..',
    '..bBBBBBBb..',
    '...bbbbbb...',
  ],
  lock: [
    '............',
    '....tttt....',
    '...t....t...',
    '...t....t...',
    '..TTTTTTTT..',
    '..TttttttT..',
    '..TttTTttT..',
    '..TttTTttT..',
    '..TttttttT..',
    '..TTTTTTTT..',
    '............',
    '............',
  ],
  drop: [
    '............',
    '.....w......',
    '....www.....',
    '...wwwww....',
    '...wwhww....',
    '...wwwww....',
    '....www.....',
    '............',
    '............',
    '............',
    '............',
    '............',
  ],
};

const RIPE: Record<CropId, string[]> = {
  radish: [
    '...g..g.....',
    '..gGg.gGg...',
    '...gGgGg....',
    '....gGg.....',
    '.....g......',
    '....pppp....',
    '...pWWWWp...',
    '...WWWWVW...',
    '...WWWWVW...',
    '....WWVW....',
    '.....WW.....',
    '......W.....',
  ],
  carrot: [
    '....g.g.g...',
    '....gGgGg...',
    '.....gGg....',
    '......g.....',
    '....oooo....',
    '....oOoo....',
    '....oooO....',
    '.....oo.....',
    '.....oO.....',
    '......o.....',
    '......o.....',
    '............',
  ],
  pumpkin: [
    '............',
    '............',
    '............',
    '......s.gg..',
    '......sgG...',
    '...oOoooOo..',
    '..ooOooOooo.',
    '..ooOooOooo.',
    '..ooOooOooo.',
    '..ooOooOooo.',
    '...oOoooOo..',
    '............',
  ],
  frostbean: [
    '............',
    '.....g......',
    '....gGg.....',
    '...i.g.i....',
    '..iIi.iIi...',
    '..iIi.iIi...',
    '..iIi.iIi...',
    '..iIi.iIi...',
    '...i.g.i....',
    '.....g......',
    '....gGg.....',
    '.....g......',
  ],
  snowleaf: [
    '............',
    '............',
    '............',
    '....ffff....',
    '..ffFFFFff..',
    '.fFFfFFfFFf.',
    '.fFfFFFFfFf.',
    '.fFFFfFFFFf.',
    '..fFFFFFFf..',
    '...ffffff...',
    '....gGGg....',
    '............',
  ],
  icemelon: [
    '............',
    '............',
    '............',
    '.......gg...',
    '......sG....',
    '...uUuUuUu..',
    '..uUuUuUuUu.',
    '..uUuhuUuUu.',
    '..uUuUuUuUu.',
    '..uUuUuUuUu.',
    '...uUuUuUu..',
    '............',
  ],
  starfruit: [
    '.....z......',
    '....zkz.....',
    '.zzzzkzzzz..',
    '..zzkkkzz...',
    '...zzzzz....',
    '...zZ.Zz....',
    '..zZ.g.Zz...',
    '....gGg.....',
    '...gGgGg....',
    '....gGg.....',
    '.....g......',
    '.....g......',
  ],
  moonbloom: [
    '....vvvv....',
    '...vxxxv....',
    '..vxv.......',
    '..vx.....k..',
    '..vxv.......',
    '...vxxxv....',
    '....vvvv....',
    '.....g......',
    '...g.g.g....',
    '...gGgGg....',
    '....gGg.....',
    '.....g......',
  ],
  comet: [
    '............',
    'h...........',
    '.h..........',
    '..hr........',
    '...rrrrr....',
    '..rRrrrrr...',
    '.rRrrrrhrr..',
    '.rRrrrrrrr..',
    '.rRrrrrrRr..',
    '..rrrrrRr...',
    '...rrrrr....',
    '............',
  ],
};

function Pixels({ rows, pal, size, className }: { rows: string[]; pal?: Pal; size?: number | string; className?: string }) {
  const p = pal ? { ...BASE, ...pal } : BASE;
  const rects: JSX.Element[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === '.') {
        x++;
        continue;
      }
      let w = 1;
      while (row[x + w] === ch) w++;
      rects.push(<rect key={x + '-' + y} x={x} y={y} width={w} height={1} fill={p[ch] ?? '#f0f'} />);
      x += w;
    }
  });
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden>
      {rects}
    </svg>
  );
}

export function Sprite({ name, garden = 0, size }: { name: keyof typeof S; garden?: number; size?: number | string }) {
  return <Pixels rows={S[name]} pal={{ ...LEAF[garden], ...themePal(garden) }} size={size} />;
}

export function CropSprite({ crop, size }: { crop: CropId; size?: number | string }) {
  return <Pixels rows={RIPE[crop]} pal={LEAF[CROP[crop].garden]} size={size} />;
}

export function ItemSprite({ item, size }: { item: ItemId; size?: number | string }) {
  if (item === 'can' || item === 'bucket' || item === 'hoe') return <Sprite name={item} size={size} />;
  return (
    <span className="seed-item">
      <CropSprite crop={item} size={size} />
      <i />
    </span>
  );
}

/** 밭 위에 올라가는 그림 */
export function TileSprite({ t, garden }: { t: Tile; garden: number }) {
  if (t.k === 'stone') return <Sprite name={(t.hits ?? 2) > 1 ? 'stone' : 'cracked'} />;
  if (t.k === 'weed') return <Sprite name="weed" />;
  if (t.k !== 'soil' || !t.crop) return null;
  const c = CROP[t.crop];
  const st = t.stage ?? 0;
  if (st >= c.stages) return <CropSprite crop={t.crop} />;
  const r = st / c.stages;
  if (st === 0) return <Sprite name="seed" garden={garden} />;
  if (r < 0.5) return <Sprite name="sprout" garden={garden} />;
  return <Sprite name="leafy" garden={garden} />;
}
