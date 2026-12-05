import { useState } from 'react';
import { act, resetGame } from '../engine/store';
import { adjustDebt, canAdjustDebt, canAttend, claimAttendance, debtAdjustAmount, isBankrupt, openBox } from '../engine/game';
import { BANKRUPT_THRESHOLD, BOX_SLOTS, BOX_TABLE, DAILY_REWARD, DEBT_PROFIT_CUT } from '../engine/config';
import type { LedgerKind } from '../engine/types';
import { fmtDuration, nextDayStart } from '../lib/time';
import { fmtDateTime, fmtSigned, fmtUsd, pnlClass } from '../lib/format';
import { secureRandom } from '../lib/rng';
import { go, useAccount, useGame, useNow } from '../ui';
import { Empty, Modal, Stat } from '../components/Common';

const LEDGER_LABEL: Record<LedgerKind, string> = {
  attendance: '출석 보상',
  box: '랜덤박스',
  asset_buy: '자산 구입',
  loan_out: '대출 실행',
  loan_repay: '대출 상환',
  loan_collect: '대출 회수',
  debt_add: '부채 발생',
  debt_adjust: '부채조정',
  debt_profit: '수익 상환',
};

export function WalletPage() {
  const now = useNow(1000);
  const acc = useAccount();
  const s = useGame((g) => g);
  const attend = canAttend(s, now);
  const bankrupt = isBankrupt(s);
  const debtOk = canAdjustDebt(s, now);
  const [prize, setPrize] = useState<number | null>(null);

  return (
    <div className="page">
      <section className="page-head">
        <h1>🎁 지갑 · 보상</h1>
        <p className="muted">입출금은 없어요. 모든 자금은 게임 머니(USDT)입니다.</p>
      </section>

      <section className="card wallet-summary">
        <div className="ws-main">
          <span className="muted">총자산</span>
          <b>{fmtUsd(acc.equity)}</b>
          <span className="muted">USDT</span>
        </div>
        <div className="ws-grid">
          <Stat label="사용 가능" value={fmtUsd(acc.available)} />
          <Stat label="포지션 증거금" value={fmtUsd(acc.posMargin)} />
          <Stat label="미실현 손익" value={fmtSigned(acc.upnl)} cls={pnlClass(acc.upnl)} />
          <Stat label="부채" value={fmtUsd(acc.debt)} cls={acc.debt > 0 ? 'down' : ''} />
        </div>
      </section>

      <div className="reward-grid">
        <section className="card reward">
          <div className="rw-icon">📅</div>
          <h2>출석 보상</h2>
          <p className="muted">매일(한국 시간 자정 기준) {DAILY_REWARD.toLocaleString()} USDT</p>
          <button className="btn-gold full" disabled={!attend} onClick={() => act((st, t) => claimAttendance(st, t))}>
            {attend ? `+${DAILY_REWARD.toLocaleString()} USDT 받기` : `다음 보상까지 ${fmtDuration(nextDayStart(now) - now)}`}
          </button>
        </section>

        <section className="card reward">
          <div className="rw-icon">🎲</div>
          <h2>파산 랜덤박스</h2>
          <div className="box-slots">
            {Array.from({ length: BOX_SLOTS }, (_, i) => (
              <span key={i} className={'slot' + (i < s.boxes ? ' full' : '')}>
                {i < s.boxes ? '🎁' : ''}
              </span>
            ))}
          </div>
          <p className="muted small">
            {s.nextBoxAt ? `다음 충전까지 ${fmtDuration(s.nextBoxAt - now)}` : '슬롯이 가득 찼어요'} · 8시간마다 1개
          </p>
          <button
            className="btn-primary full"
            disabled={!bankrupt || s.boxes <= 0}
            onClick={() => {
              const r = act((st, t) => openBox(st, t, secureRandom()));
              if (r) setPrize(r.amount);
            }}
          >
            {bankrupt ? (s.boxes > 0 ? '랜덤박스 열기' : '충전 대기 중') : `파산 시 사용 가능 (≤ ${BANKRUPT_THRESHOLD} USDT)`}
          </button>
          <details className="odds">
            <summary>확률표</summary>
            <table className="bracket-table">
              <tbody>
                {BOX_TABLE.map((b) => (
                  <tr key={b.amount}>
                    <td>{b.amount.toLocaleString()} USDT</td>
                    <td className="right">{b.weight.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>

        <section className="card reward">
          <div className="rw-icon">🧾</div>
          <h2>부채</h2>
          <div className={'debt-amount ' + (s.debt > 0 ? 'down' : '')}>{fmtUsd(s.debt)} USDT</div>
          <p className="muted small">
            하루 한 번 부채조정으로 10%(최소 100) 감축 · 부채가 있으면 수익 청산 시 {DEBT_PROFIT_CUT * 100}%가 자동 상환돼요.
          </p>
          <button className="btn-ghost full" disabled={!debtOk} onClick={() => act((st, t) => adjustDebt(st, t))}>
            {s.debt <= 0
              ? '부채 없음'
              : debtOk
                ? `부채조정 (−${fmtUsd(debtAdjustAmount(s.debt))})`
                : `다음 조정까지 ${fmtDuration(nextDayStart(now) - now)}`}
          </button>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>📊 기록</h2>
        </div>
        <div className="ws-grid">
          <Stat label="누적 실현손익" value={fmtSigned(s.stats.realized)} cls={pnlClass(s.stats.realized)} />
          <Stat label="최고 수익 거래" value={fmtSigned(s.stats.bestTrade)} />
          <Stat label="청산 당한 횟수" value={s.stats.liquidations} />
          <Stat label="열어본 랜덤박스" value={s.stats.boxesOpened} />
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>📒 입출 내역</h2>
        </div>
        {s.ledger.length === 0 ? (
          <Empty>아직 내역이 없어요</Empty>
        ) : (
          <div className="history">
            {s.ledger.slice(0, 80).map((l) => (
              <div key={l.id} className="hist-item">
                <div>
                  <b>{LEDGER_LABEL[l.kind]}</b>
                  <div className="muted small">
                    {fmtDateTime(l.time)} · {l.note}
                  </div>
                </div>
                <div className={'right ' + (l.kind.startsWith('debt') ? (l.amount > 0 ? 'down' : 'up') : pnlClass(l.amount))}>
                  {l.kind.startsWith('debt') ? '부채 ' : ''}
                  {fmtSigned(l.amount)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card danger-zone">
        <h2>⚙️ 데이터</h2>
        <p className="muted small">진행 상황은 이 브라우저에만 저장됩니다. 초기화하면 되돌릴 수 없어요.</p>
        <button
          className="btn-ghost danger"
          onClick={() => confirm('정말 모든 진행 상황을 초기화할까요?') && (resetGame(), go('trade'))}
        >
          게임 초기화
        </button>
      </section>

      {prize !== null && (
        <Modal title="랜덤박스 결과" onClose={() => setPrize(null)}>
          <div className="prize">
            <div className="prize-box">🎁</div>
            <div className={'prize-amount' + (prize >= 5000 ? ' jackpot' : '')}>+{prize.toLocaleString()} USDT</div>
            <p className="muted">{prize >= 5000 ? '대박! 이번엔 신중하게…' : '다시 일어설 시간이에요.'}</p>
            <button
              className="btn-primary full"
              onClick={() => {
                setPrize(null);
                go('trade');
              }}
            >
              거래하러 가기
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
