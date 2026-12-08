import { useMemo, useState } from 'react';
import { send } from '../engine/store';
import { AccountPanel } from '../components/Account';
import { boxesOpenedToday, canOpenBox, canAttend, claimAttendance, isBankrupt, nextAttendAt, NIGHT_FROM, NIGHT_REWARD, NIGHT_TO } from '../engine/game';
import { BANKRUPT_THRESHOLD, BOX_DAILY, BOX_SLOTS, BOX_TABLE, MONEY_BOX_GOAL, DAILY_REWARD } from '../engine/config';
import type { LedgerKind, TradeRecord } from '../engine/types';
import { dayKey, fmtDuration, nextDayStart } from '../lib/time';
import { fmtDateTime, fmtSigned, fmtUsd, pnlClass } from '../lib/format';
import { useAccount, useGame, useNow } from '../ui';
import { Empty, Tabs } from '../components/Common';
import { BetTable } from '../components/Bets';
import { I } from '../components/Icons';
import { BoxOpen } from '../fx/BoxOpen';
import { hold, useHeld } from '../casino/reveal';

const LEDGER_LABEL: Record<LedgerKind, string> = {
  attendance: '출석 보상',
  box: '랜덤박스',
  moneybox: '머니박스',
  migration: '개편 정산',
  farm: '농장',
  watch: '영상 시청',
  night: '야간 보너스',
};

const ACTION: Record<string, string> = { open: '진입', add: '추가 진입', close: '종료', liquidation: '강제 청산', tp: '익절', sl: '손절' };

function Stat({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div className="stat">
      <span className="muted">{label}</span>
      <b className={cls}>{value}</b>
    </div>
  );
}

function TradeTable({ trades }: { trades: TradeRecord[] }) {
  if (!trades.length) return <Empty>선물 거래 기록이 없어요</Empty>;
  return (
    <div className="scroll">
      <table className="table">
        <thead>
          <tr>
            <th>시간</th>
            <th>심볼</th>
            <th>유형</th>
            <th className="right">가격</th>
            <th className="right">손익</th>
          </tr>
        </thead>
        <tbody>
          {trades.slice(0, 100).map((t) => (
            <tr key={t.id}>
              <td className="muted nowrap">{fmtDateTime(t.time)}</td>
              <td className="nowrap">
                {t.symbol.replace('USDT', '')} <span className={t.side === 'long' ? 'up' : 'down'}>{t.side === 'long' ? '롱' : '숏'}</span>{' '}
                <span className="muted">{t.leverage}×</span>
              </td>
              <td className="nowrap">{ACTION[t.action] ?? t.action}</td>
              <td className="right nowrap">{t.price}</td>
              <td className={'right nowrap ' + pnlClass(t.pnl)}>{t.action === 'open' || t.action === 'add' ? '--' : fmtSigned(t.pnl)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WalletPage() {
  const now = useNow(1000);
  const acc = useAccount();
  // 상자 연출 중인 상금은 열리기 전까지 숨긴다
  const held = useHeld();
  const s = useGame((g) => g);
  const attend = canAttend(s, now);
  const bankrupt = isBankrupt(s);
  const openedToday = boxesOpenedToday(s, now);
  const dayDone = openedToday >= BOX_DAILY;
  const [prize, setPrize] = useState<{ amount: number; tier: number; release: () => void; n: number } | null>(null);
  const [tab, setTab] = useState<'bets' | 'trades' | 'rewards'>('bets');
  const bets = useMemo(() => s.bets.slice(0, 100), [s.bets]);

  const [opening, setOpening] = useState(false);
  const doOpenBox = async () => {
    if (opening) return;
    setOpening(true);
    // 상자 내용물은 서버가 정한다
    const r = await send<{ amount: number }>('openBox');
    setOpening(false);
    if (!r) return;
    // 연출이 끝날 때까지 잔고에 미리 보이지 않게
    const release = hold(r.amount, 30_000);
    setPrize({ amount: r.amount, tier: Math.max(0, BOX_TABLE.findIndex((b) => b.amount === r.amount)), release, n: Date.now() });
  };

  return (
    <div className="page-wide wallet">
      <div className="wallet-top">
        <section className="card wallet-balance">
          <span className="muted">총 자산가치</span>
          <div className="wb-total">
            {fmtUsd(Math.max(0, acc.equity - held))} <span className="muted">USDT</span>
          </div>
          <div className="wb-split">
            <Stat label="사용 가능" value={fmtUsd(Math.max(0, acc.available - held))} />
            <Stat label="선물 증거금" value={fmtUsd(acc.posMargin + acc.orderMargin)} />
            <Stat label="미실현 PnL" value={fmtSigned(acc.upnl)} cls={pnlClass(acc.upnl)} />
            <Stat label="게임 진행 중" value={fmtUsd(acc.inPlay)} />
          </div>
        </section>
        <section className="card reward-card">
          <div className="rc-icon">
            <I.Calendar size={22} />
          </div>
          <div className="rc-body">
            <b>출석 보상</b>
            <span className="muted">매일 22:00 KST · {DAILY_REWARD.toLocaleString()} USDT + 농장 물뿌리개 1개 · 2G</span>
          </div>
          <button className="btn-accent" disabled={!attend} onClick={() => send('claimAttendance', undefined, { local: claimAttendance })}>
            {attend ? '받기' : fmtDuration(nextAttendAt(now) - now)}
          </button>
        </section>
        <section className="card reward-card">
          <div className="rc-icon">
            <I.Clock size={22} />
          </div>
          <div className="rc-body">
            <b>야간 접속 보너스</b>
            <span className="muted">
              새벽 {NIGHT_FROM}시–{NIGHT_TO}시(KST)에 접속하면 {NIGHT_REWARD} USDT 자동 지급 · 하루 한 번
            </span>
          </div>
          <button className="btn-accent" disabled>
            {s.nightDay === dayKey(now) ? '받음' : '자동'}
          </button>
        </section>
        <section className="card reward-card">
          <div className="rc-icon">
            <I.Gift size={22} />
          </div>
          <div className="rc-body">
            <b>파산 랜덤박스</b>
            <span className="muted box-line">
              <span className="mini-slots">
                {Array.from({ length: BOX_SLOTS }, (_, i) => (
                  <i key={i} className={i < s.boxes ? 'on' : ''} />
                ))}
              </span>
              {s.nextBoxAt ? `충전 ${fmtDuration(s.nextBoxAt - now)}` : '가득 참'} · 오늘 {openedToday}/{BOX_DAILY}
            </span>
          </div>
          <button className="btn-accent" disabled={!bankrupt || s.boxes <= 0 || dayDone} onClick={doOpenBox}>
            {!bankrupt ? '파산 시' : dayDone ? fmtDuration(nextDayStart(now) - now) : s.boxes > 0 ? '열기' : '없음'}
          </button>
        </section>
        <section className="card reward-card money-box">
          <div className="rc-icon">
            <I.Coin size={22} />
          </div>
          <div className="rc-body">
            <b>머니박스</b>
            <span className="muted">
              0.01 USDT 아래 끝전이 모여요 · {MONEY_BOX_GOAL} USDT가 차면 보너스로 지급
            </span>
            <div className="mb-bar">
              <i style={{ width: `${Math.min(100, ((s.moneyBox ?? 0) / MONEY_BOX_GOAL) * 100)}%` }} />
            </div>
          </div>
          <div className="mb-val">
            <b>{(s.moneyBox ?? 0).toFixed(6)}</b>
            <span className="muted">/ {MONEY_BOX_GOAL}</span>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>통계</h2>
        </div>
        <div className="stat-grid">
          <Stat label="총 베팅액" value={fmtUsd(s.stats.wagered)} />
          <Stat label="베팅 횟수" value={s.stats.betCount.toLocaleString()} />
          <Stat label="카지노 손익" value={fmtSigned(s.stats.betProfit)} cls={pnlClass(s.stats.betProfit)} />
          <Stat label="최고 배당" value={s.stats.bestMultiplier ? s.stats.bestMultiplier.toFixed(2) + '×' : '--'} />
          <Stat label="선물 실현 손익" value={fmtSigned(s.stats.realized)} cls={pnlClass(s.stats.realized)} />
          <Stat label="최고 수익 거래" value={s.stats.bestTrade > 0 ? fmtSigned(s.stats.bestTrade) : '--'} />
          <Stat label="청산 횟수" value={String(s.stats.liquidations || '--')} />
          <Stat label="연 랜덤박스" value={String(s.stats.boxesOpened || '--')} />
        </div>
      </section>

      <section className="card">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'bets', label: '베팅' },
            { value: 'trades', label: '선물 거래' },
            { value: 'rewards', label: '보상' },
          ]}
        />
        {tab === 'bets' && <BetTable bets={bets} />}
        {tab === 'trades' && <TradeTable trades={s.trades} />}
        {tab === 'rewards' &&
          (s.ledger.length ? (
            <div className="scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>시간</th>
                    <th>유형</th>
                    <th className="hide-sm">내용</th>
                    <th className="right">금액</th>
                  </tr>
                </thead>
                <tbody>
                  {s.ledger.slice(0, 100).map((l) => (
                    <tr key={l.id}>
                      <td className="muted nowrap">{fmtDateTime(l.time)}</td>
                      <td className="nowrap">{LEDGER_LABEL[l.kind] ?? l.kind}</td>
                      <td className="muted hide-sm">{l.note}</td>
                      <td className={'right nowrap ' + pnlClass(l.amount)}>{fmtSigned(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>보상 기록이 없어요</Empty>
          ))}
      </section>

      <section className="card rules">
        <div className="card-head">
          <h2>규칙</h2>
        </div>
        <div className="rules-grid">
          <div>
            <h3>출석 보상</h3>
            <p className="muted">매일 한국 시간 00:00에 초기화되며 {DAILY_REWARD.toLocaleString()} USDT와 농장 물뿌리개 1개, 골드 2G를 받아요.</p>
            <h3>랜덤박스</h3>
            <p className="muted">
              선물 포지션·진행 중 게임·바이너리가 없고 잔고가 {BANKRUPT_THRESHOLD} USDT 이하일 때 열 수 있어요. 슬롯 {BOX_SLOTS}개, 빈 슬롯은 20분마다 1개씩
              충전되고, 하루에 {BOX_DAILY}개까지 열 수 있어요.
            </p>
          </div>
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
        </div>
      </section>

      <AccountPanel />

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
          onNext={canOpenBox(s, now) ? () => (prize.release(), doOpenBox()) : undefined}
        />
      )}
    </div>
  );
}
