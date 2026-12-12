import { useEffect, useMemo, useState } from 'react';
import { send } from '../engine/store';
import { AccountPanel } from '../components/Account';
import { withdrawMoneyBox, boxesOpenedToday, canOpenBox, canAttend, claimAttendance, isBankrupt, nextAttendAt, NIGHT_FROM, NIGHT_REWARD, NIGHT_TO } from '../engine/game';
import { BANKRUPT_THRESHOLD, BOX_DAILY, BOX_SLOTS, BOX_TABLE, MONEY_BOX_GOAL, MONEY_BOX_BONUS, DAILY_REWARD } from '../engine/config';
import type { GameState, LedgerKind, TradeRecord } from '../engine/types';
import { dayKey, fmtDuration } from '../lib/time';
import { fmtDateTime, fmtSigned, fmtUsd, pnlClass } from '../lib/format';
import { go, useAccount, useGame, useNow, type CasinoGame } from '../ui';
import { Empty, Modal, Tabs } from '../components/Common';
import { GAME_META } from '../casino/meta';
import { BetTable } from '../components/Bets';
import { I } from '../components/Icons';
import { BoxOpen } from '../fx/BoxOpen';
import { hold, useHeld } from '../casino/reveal';
import { useStore } from '../lib/store';
import { loadMine, mine } from '../relic/api';
import { levelOf, XP_PER_FEE } from '../engine/level';
import { openPass } from '../components/LevelPass';
import { TRAIT_LABEL, type XpGame } from '../relic/trait';

function LevelCard({ xp, boost }: { xp: number; boost?: Partial<Record<string, number>> }) {
  const lv = levelOf(xp);
  const pct = lv.need ? Math.min(100, (lv.cur / lv.need) * 100) : 100;
  const boosts = Object.entries(boost ?? {}).filter(([, v]) => (v ?? 0) > 0).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  return (
    <section className="card reward-card level-card" onClick={openPass} role="button">
      <div className="rc-icon lv-badge">{lv.level}</div>
      <div className="rc-body">
        <b>레벨 {lv.level}</b>
        <span className="muted">
          {lv.need ? `${Math.floor(lv.cur).toLocaleString()} / ${lv.need.toLocaleString()} XP · 눌러서 레벨 패스` : '최대 레벨'}
        </span>
        <div className="mb-bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <span className="muted lv-help">
          카지노 · 바이너리 베팅 1 USDT = 1 XP (블랙잭 0.5) · 선물 마진 피 1 USDT = {XP_PER_FEE} XP
          {boosts.length > 0 && ' · 유물 특성 ' + boosts.map(([g, v]) => `${TRAIT_LABEL[g as XpGame] ?? g} +${v}%`).join(', ')}
        </span>
      </div>
    </section>
  );
}

const LEDGER_LABEL: Record<LedgerKind, string> = {
  attendance: '출석 보상',
  box: '랜덤박스',
  moneybox: '머니박스',
  migration: '개편 정산',
  farm: '농장',
  watch: '영상 시청',
  night: '야간 보너스',
  relic: '유물',
  admin: '관리자 조정',
  level: '레벨업 보상',
  invite: '초대 보상',
};

const ACTION: Record<string, string> = { open: '진입', add: '추가 진입', close: '종료', liquidation: '강제 청산', tp: '익절', sl: '손절' };

function Stat({ label, value, cls, sub }: { label: string; value: string; cls?: string; sub?: string }) {
  return (
    <div className="stat">
      <span className="muted">{label}</span>
      <b className={cls}>{value}</b>
      {sub && <span className="muted small">{sub}</span>}
    </div>
  );
}

/** 끝나지 않은 게임 (판돈이 묶여 있는 것) — 파산 상자를 못 여는 이유를 바로 찾게 */
export function unfinishedGames(s: GameState) {
  const out: { key: string; label: string; amount: number; open: () => void; game?: CasinoGame }[] = [];
  for (const [k, r] of Object.entries(s.active)) {
    const amt = (r as { amount?: number } | undefined)?.amount;
    if (!r || !amt) continue;
    const g = k as CasinoGame;
    out.push({ key: k, label: GAME_META[g]?.name ?? k, amount: amt, game: g, open: () => go('casino', g) });
  }
  if (s.binary.length) out.push({ key: 'binary', label: `바이너리 ${s.binary.length}건`, amount: s.binary.reduce((a, b) => a + b.amount, 0), open: () => go('binary') });
  return out;
}

function InPlayStat({ s, value }: { s: GameState; value: number }) {
  const [open, setOpen] = useState(false);
  const list = unfinishedGames(s);
  return (
    <>
      <button className={'stat stat-link' + (list.length ? ' live' : '')} onClick={() => setOpen(true)} disabled={!list.length}>
        <span className="muted">
          게임 진행 중{list.length ? ` · ${list.length}` : ''}
          {list.length > 0 && <I.ChevronRight size={12} />}
        </span>
        <b>{fmtUsd(value)}</b>
      </button>
      {open && (
        <Modal title="진행 중인 게임" onClose={() => setOpen(false)}>
          {list.length ? (
            <div className="inplay-list">
              {list.map((x) => {
                const Icon = x.game ? (GAME_META[x.game]?.icon ?? I.Chip) : I.Binary;
                return (
                  <button
                    key={x.key}
                    className="inplay-row"
                    onClick={() => {
                      setOpen(false);
                      x.open();
                    }}
                  >
                    <Icon size={18} />
                    <span className="ip-name">{x.label}</span>
                    <b>{fmtUsd(x.amount)} USDT</b>
                    <span className="ip-go">
                      이어하기 <I.ChevronRight size={14} />
                    </span>
                  </button>
                );
              })}
              <p className="muted small">진행 중인 판돈이 남아 있으면 파산 랜덤박스를 열 수 없어요. 끝내거나 캐시아웃하면 열려요.</p>
            </div>
          ) : (
            <Empty>진행 중인 게임이 없어요</Empty>
          )}
        </Modal>
      )}
    </>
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
              <td className={'right nowrap ' + pnlClass(t.pnl)}>{t.action === 'open' || t.action === 'add' ? '--' : fmtSigned(t.pnl)}
                {t.fee ? <div className="muted small">피 -{t.fee.toFixed(4)}</div> : null}
              </td>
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
  const relics = useStore(mine, (m) => (m ? m.relics.length : null));
  useEffect(() => void loadMine(), []);
  const attend = canAttend(s, now);
  const bankrupt = isBankrupt(s);
  const openedToday = boxesOpenedToday(s, now);
  const dayDone = openedToday >= BOX_DAILY;
  const [prize, setPrize] = useState<{ amount: number; tier: number; release: () => void; n: number } | null>(null);
  const [tab, setTab] = useState<'bets' | 'trades' | 'rewards'>('bets');
  const bets = useMemo(() => s.bets.slice(0, 100), [s.bets]);

  const [opening, setOpening] = useState(false);
  const doOpenBox = async (op: 'openBox' | 'openFreeBox' = 'openBox') => {
    if (opening) return;
    setOpening(true);
    // 상자 내용물은 서버가 정한다
    const r = await send<{ amount: number }>(op);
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
            <InPlayStat s={s} value={acc.inPlay} />
          </div>
        </section>
        <LevelCard xp={s.xp ?? 0} boost={s.xpBoost} />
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
        <section className={'card reward-card' + (canOpenBox(s, now) ? ' hot' : '')}>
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
          <button className="btn-accent" disabled={!bankrupt || s.boxes <= 0 || dayDone} onClick={() => doOpenBox()}>
            {!bankrupt ? '파산 시' : dayDone ? fmtDuration(nextAttendAt(now) - now) : s.boxes > 0 ? '열기' : '없음'}
          </button>
        </section>
        {(s.freeBoxes ?? 0) > 0 && (
          <section className="card reward-card hot">
            <div className="rc-icon">
              <I.Gift size={22} />
            </div>
            <div className="rc-body">
              <b>초대 보상 상자 × {s.freeBoxes}</b>
              <span className="muted">파산이 아니어도 · 하루 한도와 상관없이 열 수 있어요</span>
            </div>
            <button className="btn-accent" disabled={opening} onClick={() => doOpenBox('openFreeBox')}>
              열기
            </button>
          </section>
        )}
        <section className="card reward-card money-box">
          <div className="rc-icon">
            <I.Coin size={22} />
          </div>
          <div className="rc-body">
            <b>머니박스</b>
            <span className="muted">
              끝전이 모여요 · {MONEY_BOX_GOAL} 이상이면 인출 + 보너스 {MONEY_BOX_BONUS} (넘쳐도 보너스는 {MONEY_BOX_BONUS})
            </span>
            <div className="mb-bar">
              <i style={{ width: `${Math.min(100, ((s.moneyBox ?? 0) / MONEY_BOX_GOAL) * 100)}%` }} />
            </div>
          </div>
          <div className="mb-val">
            <b>{(s.moneyBox ?? 0).toFixed(6)}</b>
            <span className="muted">/ {MONEY_BOX_GOAL}</span>
          </div>
          <button className="btn-accent" disabled={(s.moneyBox ?? 0) < MONEY_BOX_GOAL} onClick={() => send('withdrawMoneyBox', undefined, { local: withdrawMoneyBox })}>
            인출
          </button>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>통계</h2>
        </div>
        <div className="stat-grid">
          <Stat label="총 베팅액" value={fmtUsd(s.stats.wagered)} />
          <Stat label="베팅 횟수" value={s.stats.betCount.toLocaleString()} />
          <Stat label="최장 연승" value={s.stats.bestStreak ? `${s.stats.bestStreak}연승` : '--'} sub={s.stats.streak ? `지금 ${s.stats.streak}연승 중` : undefined} />
          <Stat label="최고 배당" value={s.stats.bestMultiplier ? s.stats.bestMultiplier.toFixed(2) + '×' : '--'} />
          <Stat label="보유한 유물" value={relics == null ? '--' : `${relics}개`} />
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
            <p className="muted">매일 한국 시간 22:00에 초기화되며 {DAILY_REWARD.toLocaleString()} USDT와 농장 물뿌리개 1개, 골드 2G를 받아요.</p>
            <h3>랜덤박스</h3>
            <p className="muted">
              선물 포지션·진행 중 게임·바이너리가 없고 잔고가 {BANKRUPT_THRESHOLD} USDT 이하일 때 열 수 있어요. 슬롯 {BOX_SLOTS}개, 빈 슬롯은 20분마다 1개씩
              충전되고, 하루에 {BOX_DAILY}개까지 열 수 있어요. 금액은 20 ~ 1,000 USDT 중 무작위예요.
            </p>
          </div>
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
