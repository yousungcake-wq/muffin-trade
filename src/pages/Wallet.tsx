import { useState, type ReactNode } from 'react';
import { act, resetGame } from '../engine/store';
import { adjustDebt, canAdjustDebt, canAttend, claimAttendance, debtAdjustAmount, isBankrupt, openBox } from '../engine/game';
import { BANKRUPT_THRESHOLD, BOX_SLOTS, BOX_TABLE, DAILY_REWARD, DEBT_ADJUST_MIN, DEBT_PROFIT_CUT } from '../engine/config';
import type { LedgerKind } from '../engine/types';
import { fmtDuration, nextDayStart } from '../lib/time';
import { fmtDateTime, fmtSigned, fmtUsd, pnlClass } from '../lib/format';
import { secureRandom } from '../lib/rng';
import { go, useAccount, useGame, useNow } from '../ui';
import { Empty, Modal, Tabs, Term } from '../components/Common';
import { I } from '../components/Icons';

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
  const [tab, setTab] = useState<'overview' | 'rules'>('overview');
  const toMidnight = fmtDuration(nextDayStart(now) - now);
  const loans = s.assets.filter((a) => a.loan);

  const doOpenBox = () => {
    const r = act((st, t) => openBox(st, t, secureRandom()));
    if (r) setPrize(r.amount);
  };

  return (
    <div className="page">
      <div className="page-title">
        <h1>포트폴리오</h1>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'overview', label: '개요' },
          { value: 'rules', label: '보상 규칙' },
        ]}
        right={
          <div className="pill-row">
            <button className={'pill' + (attend ? ' cream' : '')} disabled={!attend} onClick={() => act((st, t) => claimAttendance(st, t))}>
              {attend ? `출석 +${DAILY_REWARD.toLocaleString()}` : `출석 ${toMidnight}`}
            </button>
            <button className="pill" disabled={!debtOk} onClick={() => act((st, t) => adjustDebt(st, t))}>
              부채조정
            </button>
            <button className="pill" disabled={!bankrupt || s.boxes <= 0} onClick={doOpenBox}>
              랜덤박스 ({s.boxes})
            </button>
          </div>
        }
      />

      {tab === 'overview' ? (
        <>
          <div className="pf-grid">
            <section className="panel pf-summary">
              <div className="pf-total">
                <Term tip="잔고 + 증거금 + 미실현 손익">총 자산가치</Term>
                <b>{fmtUsd(acc.equity)}</b>
                <span className="muted">
                  미실현 PnL <span className={pnlClass(acc.upnl)}>{fmtSigned(acc.upnl)}</span>
                </span>
              </div>
              <div className="pf-rows">
                <Kv tip="새 주문에 쓸 수 있는 잔고" label="사용 가능" value={fmtUsd(acc.available)} />
                <Kv tip="열린 포지션에 묶인 격리 증거금" label="포지션 증거금" value={fmtUsd(acc.posMargin)} />
                <Kv tip="미체결 지정가 주문에 묶인 증거금" label="주문 증거금" value={fmtUsd(acc.orderMargin)} />
              </div>
              <div className="pf-rows">
                <Kv tip="닫은 거래의 손익 합계" label="누적 실현 PnL" value={fmtSigned(s.stats.realized)} cls={pnlClass(s.stats.realized)} />
                <Kv tip="한 번의 종료로 얻은 최대 수익" label="최고 수익 거래" value={s.stats.bestTrade > 0 ? fmtSigned(s.stats.bestTrade) : '--'} />
                <Kv tip="강제 청산된 횟수" label="청산 횟수" value={s.stats.liquidations || '--'} />
              </div>
              <div className="pf-rows">
                <Kv tip="대출 회수 부족분" label="부채" value={s.debt > 0 ? fmtUsd(s.debt) : '--'} cls={s.debt > 0 ? 'down' : ''} />
                <Kv tip="보유 중인 실물자산" label="보유 자산" value={s.assets.length || '--'} />
                <Kv
                  tip="실행 중인 담보대출 원금 합계"
                  label="대출 중"
                  value={loans.length ? fmtUsd(loans.reduce((a, x) => a + x.loan!.principal, 0)) : '--'}
                />
              </div>
            </section>
            <section className="panel pf-ledger">
              <div className="panel-head">
                <span>입출 내역</span>
              </div>
              {s.ledger.length === 0 ? (
                <Empty>내역 없음</Empty>
              ) : (
                <div className="scroll">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>시간</th>
                        <th>유형</th>
                        <th className="hide-sm">내용</th>
                        <th className="right">금액 (USDT)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.ledger.slice(0, 100).map((l) => {
                        const isDebt = l.kind.startsWith('debt');
                        return (
                          <tr key={l.id}>
                            <td className="muted nowrap">{fmtDateTime(l.time)}</td>
                            <td className="nowrap">{LEDGER_LABEL[l.kind]}</td>
                            <td className="muted hide-sm">{l.note}</td>
                            <td className={'right nowrap ' + (isDebt ? (l.amount > 0 ? 'down' : 'up') : pnlClass(l.amount))}>
                              {isDebt && <span className="muted">부채 </span>}
                              {fmtSigned(l.amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <div className="product-row">
            <ProductCard
              icon={<I.Calendar size={22} />}
              title="출석 보상"
              action={attend ? '받기' : `${toMidnight} 후`}
              onAction={attend ? () => act((st, t) => claimAttendance(st, t)) : undefined}
              desc={`매일 00:00 KST, ${DAILY_REWARD.toLocaleString()} USDT`}
            />
            <ProductCard
              icon={<I.Gift size={22} />}
              title="랜덤박스"
              action={bankrupt && s.boxes > 0 ? '열기' : undefined}
              onAction={bankrupt && s.boxes > 0 ? doOpenBox : undefined}
              desc={
                <span className="box-line">
                  <span className="mini-slots">
                    {Array.from({ length: BOX_SLOTS }, (_, i) => (
                      <i key={i} className={i < s.boxes ? 'on' : ''} />
                    ))}
                  </span>
                  {s.nextBoxAt ? `다음 충전 ${fmtDuration(s.nextBoxAt - now)}` : '가득 참'} · 파산 시 사용
                </span>
              }
            />
            <ProductCard
              icon={<I.Receipt size={22} />}
              title="부채조정"
              action={debtOk ? `−${fmtUsd(debtAdjustAmount(s.debt))}` : undefined}
              onAction={debtOk ? () => act((st, t) => adjustDebt(st, t)) : undefined}
              desc={s.debt > 0 ? `부채 ${fmtUsd(s.debt)} · 하루 1회 10%` : '부채 없음'}
            />
          </div>
        </>
      ) : (
        <section className="panel rules-panel">
          <h2>출석 보상</h2>
          <p className="muted">매일 한국 시간 00:00에 초기화되며 {DAILY_REWARD.toLocaleString()} USDT를 받습니다.</p>
          <h2>랜덤박스</h2>
          <p className="muted">
            열린 포지션이 없고 잔고가 {BANKRUPT_THRESHOLD} USDT 이하일 때 열 수 있습니다. 슬롯은 {BOX_SLOTS}개이며, 빈 슬롯이 있으면 8시간마다 1개씩
            충전됩니다.
          </p>
          <table className="table compact-table narrow">
            <thead>
              <tr>
                <th>금액 (USDT)</th>
                <th className="right">확률</th>
              </tr>
            </thead>
            <tbody>
              {BOX_TABLE.map((b) => (
                <tr key={b.amount}>
                  <td>{b.amount.toLocaleString()}</td>
                  <td className="right">{b.weight.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>부채</h2>
          <p className="muted">
            담보대출 회수 시 부족한 금액이 부채가 됩니다. 부채조정은 하루 1회 부채의 10%(최소 {DEBT_ADJUST_MIN} USDT)를 감축하며, 부채가 있는 동안 수익으로
            포지션을 종료하면 수익의 {DEBT_PROFIT_CUT * 100}%가 자동 상환됩니다.
          </p>
          <h2>데이터</h2>
          <p className="muted">진행 상황은 이 브라우저에만 저장됩니다.</p>
          <div>
            <button className="pill danger" onClick={() => confirm('모든 진행 상황을 초기화합니다. 되돌릴 수 없습니다.') && (resetGame(), go('trade'))}>
              데이터 초기화
            </button>
          </div>
        </section>
      )}

      {prize !== null && (
        <Modal title="랜덤박스" onClose={() => setPrize(null)}>
          <div className="prize">
            <div className="prize-icon">
              <I.Gift size={40} />
            </div>
            <div className={'prize-amount' + (prize >= 5000 ? ' jackpot' : '')}>+{prize.toLocaleString()} USDT</div>
            <p className="muted small">사용 가능 잔고에 추가되었습니다.</p>
            <button
              className="btn-cream"
              onClick={() => {
                setPrize(null);
                go('trade');
              }}
            >
              거래하기
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Kv({ label, tip, value, cls }: { label: string; tip: string; value: ReactNode; cls?: string }) {
  return (
    <div className="kv">
      <Term tip={tip}>{label}</Term>
      <span className={cls}>{value}</span>
    </div>
  );
}

function ProductCard({
  icon,
  title,
  action,
  onAction,
  desc,
}: {
  icon: ReactNode;
  title: string;
  action?: string;
  onAction?: () => void;
  desc: ReactNode;
}) {
  return (
    <div className="product-card panel">
      <div className="pc-icon">{icon}</div>
      <div className="pc-text">
        <div className="pc-title">
          <span>{title}</span>
          {action &&
            (onAction ? (
              <button className="link-btn" onClick={onAction}>
                {action} <I.ArrowRight size={12} />
              </button>
            ) : (
              <span className="muted small">{action}</span>
            ))}
        </div>
        <div className="muted small">{desc}</div>
      </div>
    </div>
  );
}
