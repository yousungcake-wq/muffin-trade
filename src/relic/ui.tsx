import { useState } from 'react';
import { Modal } from '../components/Common';
import { I } from '../components/Icons';
import { fmtUsd } from '../lib/format';
import { fmtDuration } from '../lib/time';
import { useGame, goUser } from '../ui';
import { RelicArt } from './RelicArt';
import {
  BACKDROPS,
  GRADES,
  MATERIALS,
  RELIC_FEE,
  RELIC_PRICE_MAX,
  RELIC_PRICE_MIN,
  SHOWCASE,
  SYMBOLS,
  SYSTEM_SELLER,
  TYPES,
  attrTier,
  bgPct,
  gradeOf,
  gradePct,
  modelPct,
  relicName,
  sellerGets,
  symPct,
  type Relic,
} from './catalog';
import { mine, relicAvatar, relicBuy, relicHide, relicList, relicShowcase, relicUnlist } from './api';
import { useStore } from '../lib/store';
import { sfx } from '../fx/sound';
import { celebrate, flash, shake, vibrate } from '../fx/fx';

export const sellerName = (u: string) => (u === SYSTEM_SELLER ? 'MuffinX' : u);
const pctTxt = (p: number) => (p >= 10 ? p.toFixed(0) : p >= 1 ? p.toFixed(1) : p.toFixed(2)) + '%';

/** 등급 배지 */
export function GradeTag({ model, small }: { model: number; small?: boolean }) {
  const g = GRADES[gradeOf(model)];
  return (
    <span className={'rl-grade' + (small ? ' sm' : '')} style={{ ['--gc' as string]: g.color }}>
      {g.name}
    </span>
  );
}

/** 목록 칸 */
export function RelicTile({ r, onClick, sub, badge, sel, dim }: { r: Relic; onClick?: () => void; sub?: React.ReactNode; badge?: React.ReactNode; sel?: boolean; dim?: boolean }) {
  const g = GRADES[gradeOf(r.model)];
  return (
    <button className={'rl-tile g-' + g.key + (r.hidden || dim ? ' hid' : '') + (sel ? ' sel' : '')} style={{ ['--gc' as string]: g.color }} onClick={onClick}>
      <div className="rl-tile-art">
        <RelicArt r={r} size="100%" />
        {badge && <span className="rl-tile-badge">{badge}</span>}
        {sel && <span className="rl-tile-check"><I.Check size={16} /></span>}
      </div>
      <div className="rl-tile-name">
        <b>{TYPES[r.type].name}</b>
        <span>#{r.no}</span>
      </div>
      {sub && <div className="rl-tile-sub">{sub}</div>}
    </button>
  );
}

/** 대표 유물 동그라미 (없으면 이니셜) */
export function Avatar({ r, name, size = 40 }: { r?: Relic | null; name: string; size?: number }) {
  return (
    <span className="rl-avatar" style={{ width: size, height: size, ['--gc' as string]: r ? GRADES[gradeOf(r.model)].color : 'var(--line-2)' }}>
      {r ? <RelicArt r={r} size="100%" still /> : <b style={{ fontSize: size * 0.42 }}>{name.slice(0, 1).toUpperCase()}</b>}
    </span>
  );
}

/**
 * 유물 상세. 내 것이면 대표·진열·판매·숨김, 남의 것이면 구매.
 * onChanged: 바뀐 뒤 목록 새로고침
 */
export function RelicSheet({ r, onClose, onChanged }: { r: Relic; onClose: () => void; onChanged?: () => void }) {
  const me = useStore(mine, (m) => m);
  const balance = useGame((g) => g.balance);
  const myName = me?.user;
  const isMine = !!myName && r.owner === myName;
  const [price, setPrice] = useState(r.price ? String(r.price) : '');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const gi = gradeOf(r.model);
  const g = GRADES[gi];
  const isAvatar = me?.avatar === r.id;
  const slot = me?.show.indexOf(r.id) ?? -1;
  const now = Date.now();
  const locked = !!r.lockUntil && now < r.lockUntil;

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    const ok = (await fn()) !== undefined;
    setBusy(false);
    if (ok) onChanged?.();
    return ok;
  };
  const toggleShow = () => {
    if (!me) return;
    const show = [...me.show];
    while (show.length < SHOWCASE) show.push(null);
    if (slot >= 0) show[slot] = null;
    else {
      const free = show.indexOf(null);
      if (free < 0) return;
      show[free] = r.id;
    }
    void act(() => relicShowcase(show));
  };
  const n = Number(price);
  const priceOk = n >= RELIC_PRICE_MIN && n <= RELIC_PRICE_MAX && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
  const showFull = !!me && slot < 0 && me.show.filter(Boolean).length >= SHOWCASE;

  return (
    <Modal title={relicName(r)} onClose={onClose}>
      <div className="rl-sheet" style={{ ['--gc' as string]: g.color }}>
        <div className="rl-sheet-art">
          <RelicArt r={r} size="100%" />
        </div>
        <div className="rl-sheet-head">
          <GradeTag model={r.model} />
          <b>
            {TYPES[r.type].name} <span className="muted">#{r.no}</span>
          </b>
          <p className="muted">{TYPES[r.type].lore}</p>
        </div>
        <div className="rl-attrs">
          <Attr k="등급" v={g.name} p={gradePct(gi)} tier={gi} />
          <Attr k="모델" v={MATERIALS[r.model].name} p={modelPct(r.model)} tier={gi} />
          <Attr k="배경" v={BACKDROPS[r.bg].name} p={bgPct(r.bg)} tier={attrTier(bgPct(r.bg))} />
          <Attr k="문양" v={SYMBOLS[r.sym].name} p={symPct(r.sym)} tier={attrTier(symPct(r.sym))} />
        </div>
        <div className="rl-owner">
          <span className="muted">소유</span>
          <button className="link-btn" onClick={() => (onClose(), goUser(r.owner))}>
            {sellerName(r.owner)}
          </button>
          <span className="muted">· {r.via === 'system' ? '시스템 발행' : r.via === 'grind' ? '갈아서 발행' : '뽑기 발행'}</span>
        </div>

        {isMine ? (
          <div className="rl-actions">
            <div className="rl-row2">
              <button className="btn-ghost" disabled={busy || r.hidden} onClick={() => act(() => relicAvatar(isAvatar ? null : r.id))}>
                {isAvatar ? '대표 해제' : '대표 유물로'}
              </button>
              <button className="btn-ghost" disabled={busy || r.hidden || showFull} onClick={toggleShow}>
                {slot >= 0 ? '진열장에서 빼기' : showFull ? '진열장이 가득 찼어요' : '진열장에 놓기'}
              </button>
            </div>
            {r.price !== undefined ? (
              <div className="rl-sell on">
                <span>
                  판매 중 <b>{fmtUsd(r.price)} USDT</b> · 받는 금액 {fmtUsd(sellerGets(r.price))}
                </span>
                <button className="btn-ghost" disabled={busy} onClick={() => act(() => relicUnlist(r.id))}>
                  판매 취소
                </button>
              </div>
            ) : (
              <div className="rl-sell">
                <div className="input-wrap">
                  <input inputMode="decimal" placeholder="판매 가격" value={price} disabled={locked} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} />
                  <span className="unit">USDT</span>
                </div>
                <button className="btn-accent" disabled={busy || !priceOk || locked} onClick={() => act(() => relicList(r.id, n))}>
                  판매 등록
                </button>
                <small className="muted">
                  {locked
                    ? `산 지 24시간이 지나야 팔 수 있어요 · ${fmtDuration(r.lockUntil! - now)} 남음`
                    : priceOk
                      ? `팔리면 수수료 ${RELIC_FEE * 100}%를 떼고 ${fmtUsd(sellerGets(n))} USDT를 받아요`
                      : `${RELIC_PRICE_MIN}–${RELIC_PRICE_MAX.toLocaleString()} USDT · 수수료 ${RELIC_FEE * 100}%`}
                </small>
              </div>
            )}
            <button className="link-btn rl-hide" disabled={busy} onClick={() => act(() => relicHide(r.id, !r.hidden))}>
              <I.EyeOff size={14} /> {r.hidden ? '계정에 다시 보이기' : '계정에서 숨기기 (나만 보임)'}
            </button>
          </div>
        ) : r.price !== undefined ? (
          <div className="rl-actions">
            {!confirm ? (
              <button className="btn-accent rl-buy" disabled={busy || balance < r.price} onClick={() => setConfirm(true)}>
                {fmtUsd(r.price)} USDT에 구매
                {balance < r.price && <small>잔고 부족</small>}
              </button>
            ) : (
              <div className="rl-row2">
                <button className="btn-ghost" onClick={() => setConfirm(false)}>
                  취소
                </button>
                <button
                  className="btn-accent"
                  disabled={busy}
                  onClick={async () => {
                    if (await act(() => relicBuy(r.id, r.price!))) onClose();
                  }}
                >
                  확인 · {fmtUsd(r.price)} USDT
                </button>
              </div>
            )}
            <small className="muted center">산 유물은 24시간 동안 다시 팔 수 없어요</small>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

function Attr({ k, v, p, tier }: { k: string; v: string; p: number; tier: number }) {
  const t = GRADES[tier];
  return (
    <div className={'rl-attr t-' + t.key} style={{ ['--ac' as string]: t.color }}>
      <span className="muted">{k}</span>
      <b>{v}</b>
      <span className="rl-pct">
        {pctTxt(p)} · {t.name}
      </span>
    </div>
  );
}

/** 새 유물이 나왔을 때 등급만큼 화면 효과 */
export function revealFx(r: Relic) {
  const gi = gradeOf(r.model);
  flash(GRADES[gi].color + '88');
  shake(Math.min(3, 1 + Math.floor(gi / 2)));
  vibrate(gi >= 4 ? [80, 40, 80, 40, 200] : [40, 30, 60]);
  if (gi >= 2) celebrate({ amount: 0, mult: [1, 1, 3, 6, 20, 100][gi], noCombo: true, noBanner: true, tier: (gi >= 4 ? 4 : 3) as 3 | 4 });
  else sfx.win(1, 1);
}

/** 뽑기 결과 카드 */
export function RelicReveal({ r, onClose, onDetail, title }: { r: Relic; onClose: () => void; onDetail?: () => void; title?: string }) {
  return (
    <div className="rl-reveal" onClick={onClose}>
      <div className="rl-reveal-card" style={{ ['--gc' as string]: GRADES[gradeOf(r.model)].color }} onClick={(e) => e.stopPropagation()}>
        <div className="rl-rays" />
        {title && <small className="rl-reveal-title">{title}</small>}
        <GradeTag model={r.model} />
        <div className="rl-reveal-art">
          <RelicArt r={r} size="100%" />
        </div>
        <b className="rl-reveal-name">
          {MATERIALS[r.model].name} {TYPES[r.type].name} <span>#{r.no}</span>
        </b>
        <div className="rl-row2">
          <button className="btn-ghost" onClick={onDetail ?? onClose}>
            자세히
          </button>
          <button className="btn-accent" onClick={onClose}>
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
