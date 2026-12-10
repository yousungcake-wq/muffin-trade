import { useMemo, type ReactNode } from 'react';
import { go, useGame, type CasinoGame } from '../../ui';
import { FavStar } from '../../components/Thumbs';
import { GAME_META } from '../meta';
import { I } from '../../components/Icons';
import type { BetRecord } from '../../engine/types';
import { useRevealed } from '../../fx/watch';

export function GameLayout({ game, panel, stage, info, rtp = 99 }: { game: CasinoGame; panel: ReactNode; stage: ReactNode; info?: ReactNode; rtp?: number }) {
  const m = GAME_META[game];
  return (
    <div className="game">
      <div className="game-frame">
        <div className="game-panel">{panel}</div>
        <div className="game-stage">{stage}</div>
      </div>
      <div className="game-foot">
        <div className="gf-title">
          <m.icon size={16} />
          <b>{m.name}</b>
          <FavStar game={game} cls="inline" />
          <span className="muted hide-sm">MuffinX Originals</span>
        </div>
        <div className="gf-right">
          <span className="chip">RTP {rtp}%</span>
          <button className="link-btn" onClick={() => go('fairness')}>
            <I.Shield size={14} /> 공정성
          </button>
        </div>
      </div>
      <div className="game-info">
        <p>{m.desc}</p>
        {info}
      </div>
    </div>
  );
}

const fmtRes = (b: BetRecord) => {
  if (b.game === 'dice' && b.result !== undefined) return b.result.toFixed(2);
  if (b.result !== undefined) return b.result.toFixed(2) + '×';
  return b.multiplier.toFixed(2) + '×';
};

/** 최근 결과 칩 (스테이지 우상단) */
export function RecentStrip({ game, limit = 8 }: { game: CasinoGame; limit?: number }) {
  // 애니메이션이 끝나 결과가 공개된 기록만 (먼저 보이면 '이미 정해진 결과' 처럼 느껴진다)
  const bets = useRevealed(useGame((g) => g.bets));
  const list = useMemo(() => bets.filter((b) => b.game === game).slice(0, limit), [bets, game, limit]);
  return (
    <div className="recent-strip">
      {list.map((b, i) => (
        <span key={b.id} className={'rs-chip ' + (b.payout > b.amount ? 'win' : b.payout === b.amount ? 'push' : 'lose') + (i === 0 ? ' new' : '')}>
          {fmtRes(b)}
        </span>
      ))}
    </div>
  );
}
