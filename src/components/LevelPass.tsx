import { useEffect, useRef, useState } from 'react';
import { Modal } from './Common';
import { I } from './Icons';
import { useGame } from '../ui';
import { send } from '../engine/store';
import { claimLevels, levelClaimedOf, levelPending } from '../engine/game';
import { levelOf, levelReward, MAX_LEVEL, XP_PER_FEE } from '../engine/level';
import { TRAIT_LABEL, type XpGame } from '../relic/trait';
import { createStore, useStore } from '../lib/store';

export const passOpen = createStore(false);
export const openPass = () => passOpen.set(true);

/** 상단 레벨 배지: 진행률 고리 + 받을 보상이 있으면 빨간 점 */
export function LevelBadge() {
  const xp = useGame((g) => g.xp ?? 0);
  const pending = useGame((g) => levelPending(g).count);
  const lv = levelOf(xp);
  const pct = lv.need ? lv.cur / lv.need : 1;
  const R = 15;
  const C = 2 * Math.PI * R;
  return (
    <button className={'lv-chip' + (pending ? ' hot' : '')} onClick={openPass} aria-label={`레벨 ${lv.level} · 레벨 패스`}>
      <svg viewBox="0 0 36 36" className="lv-ring">
        <circle cx="18" cy="18" r={R} className="lv-ring-bg" />
        <circle cx="18" cy="18" r={R} className="lv-ring-fg" strokeDasharray={`${C * pct} ${C}`} transform="rotate(-90 18 18)" />
      </svg>
      <b className="lv-num">{lv.level}</b>
      {pending > 0 && <i className="lv-dot">{pending > 9 ? '9+' : pending}</i>}
    </button>
  );
}

/** 레벨 패스: 레벨마다 보상 칸, 달성한 칸을 눌러 직접 받는다 */
export function LevelPassModal() {
  const open = useStore(passOpen, (v) => v);
  const s = useGame((g) => g);
  const listRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const lv = levelOf(s.xp ?? 0);
  const claimed = levelClaimedOf(s);
  const pend = levelPending(s);
  const last = Math.min(MAX_LEVEL, Math.max(lv.level + 8, 12));
  const rows = Array.from({ length: last - 1 }, (_, i) => i + 2);

  useEffect(() => {
    if (!open) return;
    // 받을 칸(없으면 지금 레벨)이 보이게
    const target = listRef.current?.querySelector('.lp-row.ready, .lp-row.next');
    target?.scrollIntoView({ block: 'center' });
  }, [open]);

  if (!open) return null;
  const claim = async (upTo?: number) => {
    if (busy) return;
    setBusy(true);
    await send('claimLevels', upTo ? { upTo } : {}, { local: (d, now) => claimLevels(d, now, upTo) });
    setBusy(false);
  };
  const boosts = Object.entries(s.xpBoost ?? {}).filter(([, v]) => (v ?? 0) > 0);

  return (
    <Modal title="레벨 패스" onClose={() => passOpen.set(false)}>
      <div className="lp">
        <div className="lp-head">
          <div className="lp-badge">{lv.level}</div>
          <div className="lp-prog">
            <b>레벨 {lv.level}</b>
            <span className="muted">{lv.need ? `${Math.floor(lv.cur).toLocaleString()} / ${lv.need.toLocaleString()} XP` : '최대 레벨'}</span>
            <div className="mb-bar">
              <i style={{ width: `${lv.need ? Math.min(100, (lv.cur / lv.need) * 100) : 100}%` }} />
            </div>
          </div>
        </div>
        <button className="btn-accent lp-all" disabled={!pend.count || busy} onClick={() => claim()}>
          <I.Gift size={16} /> {pend.count ? `보상 모두 받기 · ${pend.total.toLocaleString()} USDT (${pend.count}개)` : '받을 보상이 없어요'}
        </button>
        <div className="lp-list" ref={listRef}>
          {rows.map((l) => {
            const st = l <= claimed ? 'done' : l <= lv.level ? 'ready' : l === lv.level + 1 ? 'next' : 'lock';
            return (
              <div key={l} className={'lp-row ' + st}>
                <span className="lp-lv">Lv {l}</span>
                <span className="lp-track" />
                <span className="lp-reward">
                  <I.Coin size={16} /> {levelReward(l - 1).toLocaleString()} USDT
                </span>
                {st === 'done' ? (
                  <span className="lp-state">
                    <I.Check size={14} /> 받음
                  </span>
                ) : st === 'ready' ? (
                  <button className="btn-accent sm" disabled={busy} onClick={() => claim(l)}>
                    열기
                  </button>
                ) : (
                  <span className="lp-state muted">
                    <I.Lock size={13} /> {st === 'next' ? `${Math.ceil(lv.need - lv.cur).toLocaleString()} XP` : ''}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="muted small lp-help">
          카지노 · 바이너리 베팅 1 USDT = 1 XP (블랙잭 0.5) · 선물 마진 피 1 USDT = {XP_PER_FEE} XP. 원금을 그대로 돌려받은 판은 XP 가 없어요.
          {boosts.length > 0 && ' 유물 특성: ' + boosts.map(([g, v]) => `${TRAIT_LABEL[g as XpGame] ?? g} +${v}%`).join(', ')}
        </p>
      </div>
    </Modal>
  );
}
