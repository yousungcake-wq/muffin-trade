import { useEffect, useRef, useState } from 'react';
import { Modal } from './Common';
import { I } from './Icons';
import { useGame } from '../ui';
import { send } from '../engine/store';
import { levelClaimedOf, levelPending } from '../engine/game';
import { LEVEL_BOX, levelBoxValue, levelOf, XP_PER_FEE } from '../engine/level';
import { BoxOpen, BOX_COLORS } from '../fx/BoxOpen';
import { hold } from '../casino/reveal';
import { TRAIT_LABEL, type XpGame } from '../relic/trait';
import { createStore, useStore } from '../lib/store';

export const passOpen = createStore(false);
export const openPass = () => passOpen.set(true);

/** 상단 레벨 배지: 진행률 고리 + 받을 보상이 있으면 빨간 점 */
export function LevelBadge() {
  const xp = useGame((g) => g.xp ?? 0);
  const pending = useGame((g) => levelPending(g).count);
  const lv = levelOf(xp);
  const pct = lv.cur / lv.need;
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
  const [prize, setPrize] = useState<{
    amount: number;
    tier: number;
    release: () => void;
    n: number;
  } | null>(null);
  const lv = levelOf(s.xp ?? 0);
  const claimed = levelClaimedOf(s);
  const pend = levelPending(s);
  const last = Math.max(lv.level + 8, 12);
  const first = claimed + 1;
  const rows = Array.from({ length: last - 1 }, (_, i) => i + 2);

  useEffect(() => {
    if (!open) return;
    // 받을 칸(없으면 지금 레벨)이 보이게
    const target = listRef.current?.querySelector('.lp-row.ready, .lp-row.next');
    target?.scrollIntoView({ block: 'center' });
  }, [open]);

  if (!open && !prize) return null;
  // 박스 내용물은 서버가 정한다. 연출이 끝날 때까지 잔고에 미리 보이지 않게
  const claim = async (upTo?: number) => {
    if (busy) return;
    setBusy(true);
    const r = await send<{ amount: number; tier: number }>('claimLevels', upTo ? { upTo } : {});
    setBusy(false);
    if (!r) return;
    setPrize({
      amount: r.amount,
      tier: r.tier,
      release: hold(r.amount, 30_000),
      n: Date.now(),
    });
  };
  const boosts = Object.entries(s.xpBoost ?? {}).filter(([, v]) => (v ?? 0) > 0);

  return (
    <>
      {open && (
        <Modal title="레벨 패스" onClose={() => passOpen.set(false)}>
          <div className="lp">
            <div className="lp-head">
              <div className="lp-badge">{lv.level}</div>
              <div className="lp-prog">
                <b>레벨 {lv.level}</b>
                <span className="muted">{`${Math.floor(lv.cur).toLocaleString()} / ${lv.need.toLocaleString()} XP`}</span>
                <div className="mb-bar">
                  <i
                    style={{
                      width: `${Math.min(100, (lv.cur / lv.need) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
            <button className="btn-accent lp-all" disabled={!pend.count || busy} onClick={() => claim()}>
              <I.Gift size={16} /> {pend.count ? `레벨 박스 모두 열기 (${pend.count}개)` : '열 수 있는 레벨 박스가 없어요'}
            </button>
            <div className="lp-list" ref={listRef}>
              {rows.map((l) => {
                const st = l <= claimed ? 'done' : l <= lv.level ? 'ready' : l === lv.level + 1 ? 'next' : 'lock';
                return (
                  <div key={l} className={'lp-row ' + st}>
                    <span className="lp-lv">Lv {l}</span>
                    <span className="lp-track" />
                    <span className="lp-reward">
                      <LevelBoxIcon tier={st === 'lock' ? -1 : 2} />
                      <span>
                        레벨 박스
                        <small>최대 {fmtAmt(levelBoxValue(l - 1) * LEVEL_BOX[LEVEL_BOX.length - 1].mult)} USDT</small>
                      </span>
                    </span>
                    {st === 'done' ? (
                      <span className="lp-state">
                        <I.Check size={14} /> 열었음
                      </span>
                    ) : st === 'ready' ? (
                      l === first ? (
                        <button className="btn-accent sm" disabled={busy} onClick={() => claim(l)}>
                          열기
                        </button>
                      ) : (
                        <span className="lp-state ready">대기</span>
                      )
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
              카지노 · 바이너리 베팅 1 USDT = 1 XP · 선물 마진 피 1 USDT = {XP_PER_FEE} XP. 원금을 그대로 돌려받은 판은 XP 가 없어요. 레벨 상한은 없고, 레벨이
              오를 때마다 레벨 박스가 하나씩 생겨요. 높은 레벨일수록 박스가 커져요.
              {boosts.length > 0 && ' 유물 특성: ' + boosts.map(([g, v]) => `${TRAIT_LABEL[g as XpGame] ?? g} +${v}%`).join(', ')}
            </p>
          </div>
        </Modal>
      )}
      {prize && (
        <BoxOpen
          key={prize.n}
          prize={prize.amount}
          tier={prize.tier}
          release={prize.release}
          onClose={() => {
            prize.release();
            setPrize(null);
          }}
          onNext={levelPending(s).count > 0 ? () => (prize.release(), setPrize(null), claim(levelClaimedOf(s) + 1)) : undefined}
        />
      )}
    </>
  );
}

const fmtAmt = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: v >= 100 ? 0 : 2 });

/** 레벨 박스 아이콘 (tier -1 = 잠김) */
function LevelBoxIcon({ tier }: { tier: number }) {
  const c = tier < 0 ? '#5b6b7c' : BOX_COLORS[tier];
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" className="lp-box" aria-hidden>
      <rect x="3" y="9" width="18" height="12" rx="2.5" fill={c} opacity="0.9" />
      <rect x="2" y="6" width="20" height="5" rx="1.8" fill={c} />
      <rect x="10.5" y="6" width="3" height="15" fill="#0f1923" opacity="0.35" />
      <path d="M12 6c-1.5-3-5-3.5-5-1.2C7 6 10 6 12 6c2 0 5 0 5-1.2C17 2.5 13.5 3 12 6z" fill="none" stroke={c} strokeWidth="1.6" />
    </svg>
  );
}
