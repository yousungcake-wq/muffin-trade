import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { act, game } from '../engine/store';
import { fmtUsd } from '../lib/format';
import { useGame, useNow } from '../ui';
import { ItemSprite, Sprite, THEME, TileSprite } from '../farm/art';
import {
  COLS,
  CROP,
  GARDENS,
  TEST_STAGE_MS,
  TOOLS,
  WEED_AFTER,
  bucketArea,
  buy,
  costOf,
  discard,
  farmOf,
  fertCost,
  fertMult,
  harvest,
  isRipe,
  itemName,
  needsWater,
  shopItems,
  stageLeft,
  todayUsdt,
  unlockGarden,
  upgradeFert,
  useItem as applyItem,
  viewTile,
  type Crop,
  type CropId,
  type FarmState,
  type ItemId,
  type Tile,
  type ToolId,
} from '../farm/farm';
import '../farm.css';

function dur(ms: number): string {
  if (ms < 60_000) return `${Math.max(1, Math.ceil(ms / 1000))}초`;
  const m = Math.ceil(ms / 60000);
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}
/** 단계 시간. 테스트 모드면 '10초 (실제 2시간)' */
function stageText(c: Crop): string {
  return TEST_STAGE_MS != null ? `${dur(TEST_STAGE_MS)} (실제 ${c.hours}시간)` : `${c.hours}시간`;
}
const fmtU = (v: number) => (v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.?0+$/, '') || '0';

function describeTile(t: Tile, g: number, f: FarmState, now: number): string {
  if (t.k === 'wild') return '개간 전 땅 · 괭이로 일구면 밭이 돼요';
  if (t.k === 'stone') return `돌 · 괭이질 ${t.hits ?? 2}번이면 치울 수 있어요`;
  if (t.k === 'weed') return '잡초 · 괭이로 뽑아 주세요';
  if (!t.crop) {
    const weedIn = t.wetAt == null && t.idleAt != null ? t.idleAt + WEED_AFTER - now : Infinity;
    const base = t.wetAt != null ? '젖은 흙 · 씨앗을 심으면 바로 자라기 시작해요' : '빈 흙 · 씨앗을 심어 주세요';
    return weedIn < 12 * 3600e3 ? `${base} · ${dur(weedIn)} 뒤 잡초가 나요` : base;
  }
  const c = CROP[t.crop];
  const st = t.stage ?? 0;
  const head = `${c.name} ${Math.min(st, c.stages)}/${c.stages}단계`;
  if (isRipe(t)) return `${head} · 다 자랐어요! 눌러서 수확 (+${c.gold}G · +${fmtU(c.usdt * fertMult(f.gardens[g].fert))} USDT)`;
  if (t.wetAt != null) return `${head} · ${dur(stageLeft(t, now))} 뒤 다음 단계` + (TEST_STAGE_MS != null ? ` (실제 단계 ${c.hours}시간)` : '');
  return `${head} · 물이 필요해요`;
}

function describeItem(item: ItemId, g: number, f: FarmState): string {
  if (item in TOOLS) return `${TOOLS[item as ToolId].name} · ${TOOLS[item as ToolId].desc}`;
  const c = CROP[item as CropId];
  return `${c.name} 씨앗 · 물 ${c.stages}번 · 단계마다 ${stageText(c)} · 수확하면 ${c.gold}G + ${fmtU(c.usdt * fertMult(f.gardens[g]?.fert ?? 0))} USDT`;
}

type Sel = { g: number; slot: number } | null;
type Floater = { id: number; g: number; i: number; text: string };
let fid = 0;

function tileAt(x: number, y: number): { g: number; i: number } | null {
  const el = document.elementFromPoint(x, y)?.closest('[data-i]') as HTMLElement | null;
  if (!el) return null;
  return { g: Number(el.dataset.g), i: Number(el.dataset.i) };
}

export function FarmPage() {
  const now = useNow(1000);
  const raw = useGame((s) => s.farm);
  const f = raw && (raw as Partial<FarmState>).v === 2 ? raw : null;
  useEffect(() => {
    if (!f) act((s) => void farmOf(s), true);
  }, [f]);

  const [sel, setSel] = useState<Sel>(null);
  const [hover, setHover] = useState<{ g: number; i: number } | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [drag, setDrag] = useState<{ g: number; slot: number; x: number; y: number; moving: boolean } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  const float = (g: number, i: number, text: string) => {
    const id = ++fid;
    setFloaters((x) => [...x, { id, g, i, text }]);
    setTimeout(() => setFloaters((x) => x.filter((y) => y.id !== id)), 1400);
  };

  /** 한 칸에 손대기: 다 자랐으면 수확, 아니면 고른 아이템 사용 */
  const touch = (g: number, i: number, item: Sel, first: boolean): 'used' | 'none' => {
    const fs = game.get().farm;
    if (!fs || fs.v !== 2) return 'none';
    const t = viewTile(fs.gardens[g].tiles[i], Date.now());
    if (isRipe(t)) {
      const r = act((s, n) => harvest(s, g, [i], n), !first);
      if (r) float(g, i, `+${r.gold}G${r.usdt > 0 ? ` +${fmtU(r.usdt)}$` : ''}`);
      return r ? 'used' : 'none';
    }
    if (item && item.g === g) {
      const r = act((s, n) => applyItem(s, g, item.slot, i, n), !first);
      if (!game.get().farm?.gardens[g].inv[item.slot]) setSel(null);
      return r ? 'used' : 'none';
    }
    if (first) setInfo(describeTile(t, g, fs, Date.now()));
    return 'none';
  };

  // 밭 위를 누른 채 쓸면 지나가는 칸마다 적용 (물주기 · 심기 · 수확)
  const sweep = useRef<{ g: number; seen: Set<number> } | null>(null);
  const onFieldDown = (g: number) => (e: RPointerEvent<HTMLDivElement>) => {
    const hit = tileAt(e.clientX, e.clientY);
    if (!hit || hit.g !== g) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    sweep.current = { g, seen: new Set([hit.i]) };
    touch(g, hit.i, sel, true);
  };
  const onFieldMove = (g: number) => (e: RPointerEvent<HTMLDivElement>) => {
    const hit = tileAt(e.clientX, e.clientY);
    setHover(hit && hit.g === g ? hit : null);
    const sw = sweep.current;
    if (!sw || !hit || hit.g !== sw.g || sw.seen.has(hit.i)) return;
    sw.seen.add(hit.i);
    touch(g, hit.i, sel, false);
  };
  const onFieldUp = () => {
    sweep.current = null;
  };

  // 가방에서 끌어다 놓기
  const onSlotDown = (g: number, slot: number) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (!f?.gardens[g].inv[slot]) {
      setSel(null);
      return;
    }
    e.preventDefault();
    setDrag({ g, slot, x: e.clientX, y: e.clientY, moving: false });
  };
  useEffect(() => {
    if (!drag) return;
    const sx = drag.x;
    const sy = drag.y;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const moving = d.moving || Math.hypot(e.clientX - sx, e.clientY - sy) > 6;
      setDrag({ ...d, x: e.clientX, y: e.clientY, moving });
      if (moving) {
        const hit = tileAt(e.clientX, e.clientY);
        setHover(hit && hit.g === d.g ? hit : null);
      }
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      if (!d.moving) {
        setSel((s) => (s && s.g === d.g && s.slot === d.slot ? null : { g: d.g, slot: d.slot }));
        const it = game.get().farm?.gardens[d.g].inv[d.slot];
        if (it && f) setInfo(describeItem(it.item, d.g, f));
        return;
      }
      const hit = tileAt(e.clientX, e.clientY);
      if (hit && hit.g === d.g) touch(d.g, hit.i, { g: d.g, slot: d.slot }, true);
      setHover(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null]);

  if (!f) return null;

  const today = todayUsdt(f, now);
  const heldItem = drag?.moving ? f.gardens[drag.g].inv[drag.slot]?.item : sel ? f.gardens[sel.g]?.inv[sel.slot]?.item : undefined;
  const heldG = drag?.moving ? drag.g : sel?.g;
  const area = heldItem === 'bucket' && hover && hover.g === heldG ? new Set(bucketArea(hover.i)) : null;
  const hoverText = hover ? describeTile(viewTile(f.gardens[hover.g].tiles[hover.i], now), hover.g, f, now) : null;
  const next = GARDENS[f.gardens.length];

  return (
    <div className="farm-page">
      <div className="farm-top">
        <p className="farm-tag">
          씨앗을 심고, 물을 주고, 잊어버렸다가 다시 와서 거두세요.
          {TEST_STAGE_MS != null && <span className="farm-test"> 테스트 모드 · 모든 단계 {dur(TEST_STAGE_MS)}</span>}
        </p>
        <div className="farm-wallet">
          <span className="fw-gold">
            <Sprite name="coin" size={24} />
            {Math.floor(f.gold).toLocaleString()}
          </span>
          <span className="fw-usdt" title="오늘 농장에서 받은 USDT">
            오늘 +{fmtUsd(today)} USDT
          </span>
        </div>
      </div>

      {f.gardens.map((_, g) => (
        <GardenStrip
          key={g}
          f={f}
          g={g}
          now={now}
          sel={sel}
          setSel={setSel}
          area={area}
          hover={hover}
          floaters={floaters.filter((x) => x.g === g)}
          onSlotDown={onSlotDown}
          onFieldDown={onFieldDown(g)}
          onFieldMove={onFieldMove(g)}
          onFieldUp={onFieldUp}
          onLeave={() => setHover(null)}
          setInfo={setInfo}
          dragSlot={drag?.moving && drag.g === g ? drag.slot : null}
        />
      ))}

      {next && (
        <button className="garden locked" style={{ ['--t' as string]: THEME[f.gardens.length] }} onClick={() => act((s, n) => (unlockGarden(s, n), { kind: 'success' as const, text: `${next.name}을(를) 열었어요!` }))}>
          <Sprite name="lock" garden={f.gardens.length} size={36} />
          <span>
            {next.name} 열기
            <em>
              <Sprite name="coin" size={24} /> {next.unlock.toLocaleString()}
            </em>
          </span>
        </button>
      )}

      <p className="farm-info">{hoverText ?? info ?? '가방의 아이템을 밭으로 끌어다 놓거나, 눌러서 고른 뒤 밭을 누르세요. 누른 채로 밭을 쓸면 여러 칸에 한 번에 써요.'}</p>

      <div className="farm-stats">
        <span>수확 {f.harvested.toLocaleString()}번</span>
        <span>누적 {fmtUsd(f.totalUsdt)} USDT</span>
        <span>누적 {Math.floor(f.totalGold).toLocaleString()}G</span>
      </div>

      {drag?.moving && heldItem && (
        <div className="farm-ghost" style={{ left: drag.x, top: drag.y }}>
          <ItemSprite item={heldItem} size={40} />
        </div>
      )}
    </div>
  );
}

function GardenStrip(props: {
  f: FarmState;
  g: number;
  now: number;
  sel: Sel;
  setSel: (s: Sel) => void;
  area: Set<number> | null;
  hover: { g: number; i: number } | null;
  floaters: Floater[];
  onSlotDown: (g: number, slot: number) => (e: RPointerEvent<HTMLButtonElement>) => void;
  onFieldDown: (e: RPointerEvent<HTMLDivElement>) => void;
  onFieldMove: (e: RPointerEvent<HTMLDivElement>) => void;
  onFieldUp: () => void;
  onLeave: () => void;
  setInfo: (s: string | null) => void;
  dragSlot: number | null;
}) {
  const { f, g, now, sel, area, hover } = props;
  const garden = f.gardens[g];
  const [panel, setPanel] = useState<'field' | 'shop' | 'fert'>('field');
  const [qty, setQty] = useState(1);
  const def = GARDENS[g];
  const fc = fertCost(f, g);

  return (
    <section className={'garden g' + g} style={{ ['--t' as string]: THEME[g] }}>
      <div className="g-inv">
        {garden.inv.map((it, s) => (
          <button
            key={s}
            className={'g-slot' + (sel?.g === g && sel.slot === s ? ' on' : '') + (props.dragSlot === s ? ' lift' : '')}
            onPointerDown={props.onSlotDown(g, s)}
            onPointerEnter={() => it && props.setInfo(describeItem(it.item, g, f))}
            aria-label={it ? itemName(it.item) : '빈 칸'}
          >
            {it && (
              <>
                <ItemSprite item={it.item} />
                {it.n > 1 && <b>{it.n}</b>}
              </>
            )}
          </button>
        ))}
      </div>

      <div className="g-name">
        {def.name}
        {garden.fert > 0 && <em> · 비옥도 {garden.fert} (USDT ×{fertMult(garden.fert)})</em>}
      </div>
      <div className="g-main">
        {panel === 'field' && (
          <div className="g-field" onPointerDown={props.onFieldDown} onPointerMove={props.onFieldMove} onPointerUp={props.onFieldUp} onPointerCancel={props.onFieldUp} onPointerLeave={props.onLeave}>
            {garden.tiles.map((raw, i) => {
              const t = viewTile(raw, now);
              const ripe = isRipe(t);
              const cls =
                'ft k-' +
                t.k +
                (t.k === 'soil' && t.wetAt != null ? ' wet' : '') +
                (ripe ? ' ripe' : '') +
                (area?.has(i) ? ' aim' : '') +
                (hover?.g === g && hover.i === i ? ' hov' : '');
              return (
                <div key={i} className={cls} data-g={g} data-i={i} style={{ gridColumn: (i % COLS) + 1, gridRow: Math.floor(i / COLS) + 1 }}>
                  <TileSprite t={t} garden={g} />
                  {needsWater(t) && (
                    <span className="t-drop">
                      <Sprite name="drop" />
                    </span>
                  )}
                </div>
              );
            })}
            {props.floaters.map((fl) => (
              <span key={fl.id} className="t-float" style={{ gridColumn: (fl.i % COLS) + 1, gridRow: Math.floor(fl.i / COLS) + 1 }}>
                {fl.text}
              </span>
            ))}
          </div>
        )}
        {panel === 'shop' && (
          <div className="g-shop">
            {shopItems(g).map((item) => {
              const cost = costOf(f, g, item, qty);
              return (
                <button
                  key={item}
                  className={'shop-item' + (f.gold + 1e-9 < cost ? ' poor' : '')}
                  onPointerEnter={() => props.setInfo(describeItem(item, g, f))}
                  onClick={() => {
                    props.setInfo(describeItem(item, g, f));
                    act((s, n) => void buy(s, g, item, qty, n));
                  }}
                >
                  <span className="si-price">
                    <Sprite name="coin" size={24} />
                    {cost.toLocaleString()}
                  </span>
                  <span className="si-icon">
                    <ItemSprite item={item} />
                  </span>
                </button>
              );
            })}
            <div className="shop-side">
              {[1, 5, 10].map((q) => (
                <button key={q} className={'qty' + (qty === q ? ' on' : '')} onClick={() => setQty(q)}>
                  ×{q}
                </button>
              ))}
              {sel?.g === g && garden.inv[sel.slot] && (
                <button
                  className="qty danger"
                  onClick={() => {
                    act((s) => void discard(s, g, sel.slot));
                    props.setSel(null);
                  }}
                >
                  버리기
                </button>
              )}
            </div>
          </div>
        )}
        {panel === 'fert' && (
          <div className="g-fert">
            <div className="fert-bar">
              {def.fert.map((_, k) => (
                <i key={k} className={k < garden.fert ? 'on' : ''} />
              ))}
            </div>
            <p>
              비옥도 {garden.fert} / {def.fert.length} · 이 정원의 수확 USDT ×{fertMult(garden.fert)}
            </p>
            {fc != null ? (
              <button className={'fert-buy' + (f.gold + 1e-9 < fc ? ' poor' : '')} onClick={() => act((s, n) => (upgradeFert(s, g, n), { kind: 'success' as const, text: `${def.name} 비옥도 ${garden.fert + 1}!` }))}>
                ×{fertMult(garden.fert + 1)}로 올리기
                <span>
                  <Sprite name="coin" size={24} /> {fc.toLocaleString()}
                </span>
              </button>
            ) : (
              <p className="muted">최고 단계예요.</p>
            )}
          </div>
        )}
      </div>

      <div className="g-side">
        <button className={'g-btn' + (panel === 'shop' ? ' on' : '')} onClick={() => setPanel(panel === 'shop' ? 'field' : 'shop')} title="상점" aria-label="상점">
          <Sprite name="basket" garden={g} />
        </button>
        <button className={'g-btn' + (panel === 'fert' ? ' on' : '')} onClick={() => setPanel(panel === 'fert' ? 'field' : 'fert')} title="비옥도" aria-label="비옥도">
          <Sprite name="fert" garden={g} />
        </button>
      </div>
    </section>
  );
}

