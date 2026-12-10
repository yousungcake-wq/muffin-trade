import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { XP_PER_FEE } from '../engine/level';
import { lastTrade } from '../market/feed';
import { send } from '../engine/store';
import { canAttend, claimAttendance, liqPrice, maxMarginFor, maxNotionalFor, setLeverage } from '../engine/game';
import { DAILY_REWARD, LEVERAGE_BRACKETS, MARGIN_FEE_RATE, MAX_LEVERAGE, MIN_NOTIONAL } from '../engine/config';
import type { Side } from '../engine/types';
import { fmtPrice, fmtSigned, fmtUsd, pnlClass } from '../lib/format';
import { go, useAccount, useGame, useMarket, useNow, useSymbolLeverage, useUi } from '../ui';
import { Modal, Term } from './Common';
import { I } from './Icons';
import { usePrec } from './SymbolBar';

export function useLastPrice(symbol: string) {
  const lt = useStore(lastTrade, (x) => (x?.symbol === symbol ? x.price : undefined));
  const t = useMarket((m) => m.tickers[symbol]?.last);
  return lt ?? t;
}

export function OrderPanel({ compact }: { compact?: boolean }) {
  const symbol = useUi((u) => u.symbol);
  const prec = usePrec(symbol);
  const last = useLastPrice(symbol);
  const lev = useSymbolLeverage(symbol);
  const pos = useGame((g) => g.positions[symbol]);
  const acc = useAccount();

  // 주문은 시장가만 (지정가는 없앰)
  const [size, setSize] = useState('');
  const [pct, setPct] = useState(0);
  const [tpsl, setTpsl] = useState(false);
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [reduce, setReduce] = useState(false);
  const [levOpen, setLevOpen] = useState(false);

  useEffect(() => {
    setSize('');
    setPct(0);
    setTp('');
    setSl('');
  }, [symbol]);
  const px = last ?? 0;
  const cap = maxNotionalFor(lev);
  const maxFor = (s: Side) => Math.max(0, Math.min(acc.available * lev, cap - (pos?.side === s ? pos.qty * pos.entry : 0)));
  const maxL = maxFor('long');
  const maxS = maxFor('short');
  const maxAny = Math.max(maxL, maxS);
  const notional = +size || 0;
  const margin = notional / lev;

  const setByPct = (p: number) => {
    setPct(p);
    setSize(p > 0 ? String(Math.floor(((maxAny * p) / 100) * 100) / 100) : '');
  };

  const [sending, setSending] = useState(false);
  // 체결 가격은 서버가 직접 받은 시세로 정한다
  const submit = async (s: Side) => {
    if (!last || sending) return;
    setSending(true);
    const r = await send('placeOrder', {
      symbol,
      side: s,
      type: 'market',
      notional,
      leverage: lev,
      reduceOnly: reduce,
      tp: tpsl && +tp > 0 ? +tp : undefined,
      sl: tpsl && +sl > 0 ? +sl : undefined,
    });
    setSending(false);
    if (r) {
      setSize('');
      setPct(0);
    }
  };

  const estLiq = (s: Side) => {
    if (!notional || !px) return undefined;
    if (pos && pos.side === s) {
      const q = pos.qty + notional / px;
      return liqPrice({ side: s, entry: (pos.entry * pos.qty + notional) / q, leverage: pos.leverage });
    }
    return liqPrice({ side: s, entry: px, leverage: lev });
  };

  const info = (s: Side) => (
    <div className={'op-info ' + (s === 'long' ? 'up' : 'down')}>
      <div>
        <Term tip="마크 가격이 이 가격을 넘으면 청산됩니다 (유지증거금 없음)">청산 가격</Term>
        <span>{estLiq(s) ? fmtPrice(estLiq(s), prec) : '--'}</span>
      </div>
      <div>
        <Term tip="이 주문에 묶이는 격리 증거금">증거금</Term>
        <span>{fmtUsd(notional ? margin : 0)}</span>
      </div>
      <div>
        <Term tip={`포지션을 종료할 때만 붙는 수수료: 레버리지 1배당 증거금의 ${MARGIN_FEE_RATE * 100}% (= 명목가의 ${MARGIN_FEE_RATE * 100}%). 강제 청산에는 없어요. 1 USDT 당 ${XP_PER_FEE} XP`}>마진 피</Term>
        <span>{notional ? fmtUsd(notional * MARGIN_FEE_RATE) : '--'}</span>
      </div>
      <div>
        <Term tip="현재 레버리지와 구간 한도에서 열 수 있는 최대 크기">최대 오픈</Term>
        <span>
          {fmtUsd(s === 'long' ? maxL : maxS)} <em>USDT</em>
        </span>
      </div>
    </div>
  );

  return (
    <div className={'order-panel panel' + (compact ? ' compact' : '')}>
      <div className="op-body">
        <div className="op-avbl">
          <span className="muted">사용 가능</span>
          <span>
            {fmtUsd(acc.available)} USDT
            <button className="icon-btn xs" onClick={() => go('wallet')} aria-label="보상 받기">
              <I.Plus size={14} />
            </button>
          </span>
        </div>
        <div className="op-chips">
          <span className="chip-btn" title="모든 포지션은 격리 증거금입니다">
            격리
          </span>
          <button className="chip-btn" onClick={() => setLevOpen(true)}>
            {lev}x
          </button>
          <span className="chip-btn" title="심볼당 한 방향 포지션 (단방향 모드)">
            단방향
          </span>
        </div>
        <div className="input-box">
          <label>
            <span className={size ? '' : 'ph'}>크기</span>
            <input
              inputMode="decimal"
              value={size}
              onChange={(e) => {
                setSize(e.target.value);
                setPct(maxAny ? Math.min(100, Math.round(((+e.target.value || 0) / maxAny) * 100)) : 0);
              }}
            />
          </label>
          <span className="ib-unit">USDT</span>
        </div>
        <div className="dots-slider" style={{ ['--p' as string]: pct + '%' }}>
          <input type="range" min={0} max={100} step={1} value={pct} onChange={(e) => setByPct(+e.target.value)} aria-label="크기 비율" />
          <div className="ds-track">
            <i className="ds-fill" />
            {[0, 25, 50, 75, 100].map((p) => (
              <button key={p} className={'ds-dot' + (pct >= p ? ' on' : '')} style={{ left: p + '%' }} onClick={() => setByPct(p)} aria-label={p + '%'} />
            ))}
          </div>
          {pct > 0 && <span className="ds-label">{pct}%</span>}
        </div>
        <div className="op-checks">
          <label>
            <input type="checkbox" checked={tpsl} onChange={(e) => setTpsl(e.target.checked)} />
            <Term tip="체결가가 지정 가격에 닿으면 전량 종료">TP/SL</Term>
          </label>
          <label>
            <input type="checkbox" checked={reduce} onChange={(e) => setReduce(e.target.checked)} />
            <Term tip="기존 포지션을 줄이기만 하는 주문">감소 전용</Term>
          </label>
          {!compact && <span className="muted op-tif">최소 {MIN_NOTIONAL} USDT</span>}
        </div>
        {tpsl && (
          <div className="tpsl-grid">
            <div className="input-box sm">
              <label>
                <span className={tp ? '' : 'ph'}>익절가</span>
                <input inputMode="decimal" value={tp} onChange={(e) => setTp(e.target.value)} />
              </label>
            </div>
            <div className="input-box sm">
              <label>
                <span className={sl ? '' : 'ph'}>손절가</span>
                <input inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value)} />
              </label>
            </div>
          </div>
        )}
        {compact ? (
          // 모바일: 매수/매도 탭 없이 두 버튼을 위아래로 (시장가로 바로 체결)
          <div className="op-stack">
            <button className="btn-long" disabled={!last || sending} onClick={() => submit('long')}>
              매수 / 롱
            </button>
            {info('long')}
            <button className="btn-short" disabled={!last || sending} onClick={() => submit('short')}>
              매도 / 숏
            </button>
            {info('short')}
          </div>
        ) : (
          <>
            <div className="op-buttons">
              <button className="btn-long" disabled={!last || sending} onClick={() => submit('long')}>
                매수 / 롱
              </button>
              <button className="btn-short" disabled={!last || sending} onClick={() => submit('short')}>
                매도 / 숏
              </button>
            </div>
            <div className="op-info-2">
              {info('long')}
              {info('short')}
            </div>
          </>
        )}
      </div>
      {levOpen && <LeverageModal symbol={symbol} current={lev} onClose={() => setLevOpen(false)} />}
    </div>
  );
}

export function AccountPanel() {
  const acc = useAccount();
  const now = useNow(5000);
  const attend = useGame((g) => canAttend(g, now));
  return (
    <div className="account-panel panel">
      <div className="ap-actions">
        <button className={'pill sm' + (attend ? ' cream' : '')} disabled={!attend} onClick={() => send('claimAttendance', undefined, { local: claimAttendance })}>
          출석 +{DAILY_REWARD.toLocaleString()}
        </button>
        <button className="pill sm" onClick={() => go('wallet')}>
          보상
        </button>
        <button className="pill sm" onClick={() => go('casino')}>
          카지노
        </button>
      </div>
      <div className="ap-title">계정 자산가치</div>
      <div className="kv">
        <Term tip="잔고 + 증거금 + 미실현 손익">총 자산가치</Term>
        <span>{fmtUsd(acc.equity)} USDT</span>
      </div>
      <div className="kv">
        <Term tip="새 주문에 쓸 수 있는 잔고">사용 가능</Term>
        <span>{fmtUsd(acc.available)}</span>
      </div>
      <div className="kv">
        <Term tip="열린 포지션의 미실현 손익 (마크 가격 기준)">미실현 PnL</Term>
        <span className={pnlClass(acc.upnl)}>{fmtSigned(acc.upnl)}</span>
      </div>
      <div className="kv">
        <Term tip="포지션과 대기 주문에 묶인 증거금">마진</Term>
        <span>{fmtUsd(acc.posMargin + acc.orderMargin)}</span>
      </div>
    </div>
  );
}

const LEV_MARKS = [1, 25, 50, 75, 100, 125];

function LeverageModal({ symbol, current, onClose }: { symbol: string; current: number; onClose: () => void }) {
  const [v, setV] = useState(current);
  const cap = maxMarginFor(v);
  const pct = ((v - 1) / (MAX_LEVERAGE - 1)) * 100;
  return (
    <Modal title="레버리지 조정" onClose={onClose}>
      <div className="muted small">{symbol} 무기한</div>
      <div className="lev-input">
        <button onClick={() => setV(Math.max(1, v - 1))} aria-label="감소">
          −
        </button>
        <span>{v}x</span>
        <button onClick={() => setV(Math.min(MAX_LEVERAGE, v + 1))} aria-label="증가">
          +
        </button>
      </div>
      <div className="dots-slider lev" style={{ ['--p' as string]: pct + '%' }}>
        <input type="range" min={1} max={MAX_LEVERAGE} value={v} onChange={(e) => setV(+e.target.value)} aria-label="레버리지" />
        <div className="ds-track">
          <i className="ds-fill" />
          {LEV_MARKS.map((m) => {
            const left = ((m - 1) / (MAX_LEVERAGE - 1)) * 100;
            return <button key={m} className={'ds-dot' + (v >= m ? ' on' : '')} style={{ left: left + '%' }} onClick={() => setV(m)} aria-label={m + 'x'} />;
          })}
        </div>
        <div className="ds-marks">
          {LEV_MARKS.map((m) => (
            <span key={m} style={{ left: ((m - 1) / (MAX_LEVERAGE - 1)) * 100 + '%' }}>
              {m}x
            </span>
          ))}
        </div>
      </div>
      <div className="kv">
        <span className="muted">현재 레버리지 최대 증거금</span>
        <span>{cap === Infinity ? '제한 없음' : fmtUsd(cap, 0) + ' USDT'}</span>
      </div>
      <details className="fold">
        <summary>레버리지 구간</summary>
        <table className="table compact-table">
          <thead>
            <tr>
              <th>레버리지</th>
              <th className="right">최대 증거금 (USDT)</th>
            </tr>
          </thead>
          <tbody>
            {LEVERAGE_BRACKETS.map((b, i) => {
              const lo = i === 0 ? 1 : LEVERAGE_BRACKETS[i - 1].maxLev + 1;
              return (
                <tr key={b.maxLev} className={v >= lo && v <= b.maxLev ? 'on' : ''}>
                  <td>
                    {lo} – {b.maxLev}x
                  </td>
                  <td className="right">{b.maxMargin === Infinity ? '제한 없음' : b.maxMargin.toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
      {v > 50 && <p className="note gold">레버리지가 높을수록 작은 가격 변동에도 청산될 수 있습니다.</p>}
      <button
        className="btn-cream"
        onClick={() => {
          send('setLeverage', { symbol, leverage: v }, { local: (s) => setLeverage(s, symbol, v) }).then((ok) => ok && onClose());
        }}
      >
        확인
      </button>
    </Modal>
  );
}
