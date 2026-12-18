import { useRevealed } from '../fx/watch';
import { useMemo, useState } from 'react';
import { useGame, go, type CasinoGame } from '../ui';
import type { BetRecord, GameId } from '../engine/types';
import { fmtTime, fmtDateTime, fmtUsd } from '../lib/format';
import { GAME_META } from '../casino/meta';
import { I } from './Icons';
import { Empty, Modal } from './Common';
import { recentlyPressedBet } from '../casino/ui/BetPanel';

export const GAME_NAME: Record<GameId, string> = {
  dice: 'Dice',
  limbo: 'Limbo',
  mines: 'Mines',
  hilo: 'HiLo',
  plinko: 'Plinko',
  keno: 'Keno',
  crash: 'Crash',
  chicken: 'Chicken',
  moles: 'Moles',
  flip: 'Flip',
  viper: 'Viper',
  deadlock: 'DEADLOCK',
  balloon: 'Balloon',
  slot: 'Slot',
  binary: '바이너리',
  baccarat: 'Baccarat',
  blackjack: 'Blackjack',
  yacht: 'Yacht',
  booster: 'Booster',
  gems: 'Gems',
  dig: 'Dig',
};

function GameIcon({ game }: { game: GameId }) {
  // 내린 게임(바카라)의 예전 기록도 있으니 없으면 기본 아이콘
  const Icon = game === 'binary' ? I.Binary : (GAME_META[game as CasinoGame]?.icon ?? I.Chip);
  return <Icon size={14} />;
}

/** 내 베팅 기록 표 */
export function BetTable({ bets, showGame = true }: { bets: BetRecord[]; showGame?: boolean }) {
  const [open, setOpen] = useState<BetRecord | null>(null);
  if (!bets.length) return <Empty>아직 베팅 기록이 없어요</Empty>;
  return (
    <>
      <div className="scroll">
        <table className="table bets-table">
          <thead>
            <tr>
              {showGame && <th>게임</th>}
              <th className="hide-sm">시간</th>
              <th className="right">베팅</th>
              <th className="right">배당</th>
              <th className="right">손익</th>
            </tr>
          </thead>
          <tbody>
            {bets.map((b) => {
              const profit = b.payout - b.amount;
              return (
                <tr key={b.id} onClick={() => !recentlyPressedBet() && setOpen(b)} className="clickable">
                  {showGame && (
                    <td className="nowrap">
                      <span className="game-cell">
                        <GameIcon game={b.game} />
                        {GAME_NAME[b.game]}
                      </span>
                    </td>
                  )}
                  <td className="muted nowrap hide-sm">{fmtTime(b.time)}</td>
                  <td className="right nowrap">{fmtUsd(b.amount)}</td>
                  <td className="right nowrap muted">{b.multiplier.toFixed(2)}×</td>
                  <td className={'right nowrap ' + (profit > 0 ? 'up' : profit < 0 ? 'down' : '')}>
                    {profit > 0 ? '+' : ''}
                    {fmtUsd(profit)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {open && (
        <Modal title={GAME_NAME[open.game] + ' 베팅'} onClose={() => setOpen(null)}>
          <div className="bet-detail">
            <div className={'bd-big ' + (open.payout > open.amount ? 'up' : open.payout < open.amount ? 'down' : '')}>{open.multiplier.toFixed(2)}×</div>
            <div className="kv">
              <span className="muted">시간</span>
              <span>{fmtDateTime(open.time)}</span>
            </div>
            <div className="kv">
              <span className="muted">베팅</span>
              <span>{fmtUsd(open.amount)} USDT</span>
            </div>
            <div className="kv">
              <span className="muted">지급</span>
              <span>{fmtUsd(open.payout)} USDT</span>
            </div>
            <div className="kv">
              <span className="muted">결과</span>
              <span>{open.detail}</span>
            </div>
            {open.serverSeedHash && (
              <>
                <div className="kv">
                  <span className="muted">클라이언트 시드</span>
                  <span className="mono">{open.clientSeed}</span>
                </div>
                <div className="kv">
                  <span className="muted">논스</span>
                  <span className="mono">{open.nonce}</span>
                </div>
                <div className="kv col">
                  <span className="muted">서버 시드 해시</span>
                  <span className="mono break">{open.serverSeedHash}</span>
                </div>
                <button className="btn-ghost" onClick={() => (setOpen(null), go('fairness'))}>
                  <I.Shield size={16} /> 공정성 검증하기
                </button>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

export function MyBets({ game, limit = 20 }: { game?: GameId; limit?: number }) {
  const all = useRevealed(useGame((g) => g.bets));
  const list = useMemo(() => (game ? all.filter((b) => b.game === game) : all).slice(0, limit), [all, game, limit]);
  return (
    <section className="card bets-card">
      <div className="card-head">
        <h2>내 베팅</h2>
      </div>
      <BetTable bets={list} showGame={!game} />
    </section>
  );
}
