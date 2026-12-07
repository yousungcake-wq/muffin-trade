import { useEffect, useMemo, useState } from 'react';
import { Chart } from '../components/Chart';
import { I } from '../components/Icons';
import { Empty } from '../components/Common';
import { BetTable } from '../components/Bets';
import { createPortal } from 'react-dom';
import { AmountField, MiniAmount, useBetAmount } from '../casino/ui/BetPanel';
import { act } from '../engine/store';
import { openBinary } from '../casino/engine';
import { BINARY_DURATIONS, BINARY_PAYOUT } from '../engine/config';
import { fmtPrice, fmtUsd } from '../lib/format';
import { fmtDuration } from '../lib/time';
import { selectSymbol, useGame, useIsMobile, useMarket, useNow, useUi } from '../ui';
import { watchSymbol } from '../market/feed';
import type { BinaryPosition } from '../engine/types';

function usePrice(symbol: string) {
  return useMarket((m) => m.tickers[symbol]?.last);
}

function OpenRow({ b, prec }: { b: BinaryPosition; prec: number }) {
  const now = useNow(250);
  const price = usePrice(b.symbol);
  const left = Math.max(0, b.expiresAt - now);
  const winning = price === undefined ? null : price === b.strike ? 'tie' : (b.direction === 'up' ? price > b.strike : price < b.strike) ? 'win' : 'lose';
  const pct = 100 - (left / (b.expiresAt - b.openedAt)) * 100;
  return (
    <div className={'bin-row ' + (winning ?? '')}>
      <div className="br-main">
        <span className={'br-dir ' + b.direction}>{b.direction === 'up' ? <I.ArrowUp size={14} /> : <I.ArrowDown size={14} />}</span>
        <div>
          <b>{b.symbol.replace('USDT', '')}</b>
          <span className="muted small">
            진입 {fmtPrice(b.strike, prec)} · {fmtUsd(b.amount)} USDT
          </span>
        </div>
      </div>
      <div className="br-right">
        <span className={winning === 'win' ? 'up' : winning === 'lose' ? 'down' : 'muted'}>
          {winning === 'win' ? `+${fmtUsd(b.payout - b.amount)}` : winning === 'lose' ? `-${fmtUsd(b.amount)}` : '무승부'}
        </span>
        <span className="muted small mono">{left > 0 ? fmtDuration(left) : '정산 중'}</span>
      </div>
      <div className="br-bar">
        <i style={{ width: pct + '%' }} />
      </div>
    </div>
  );
}

export function BinaryPage() {
  const symbol = useUi((u) => u.symbol);
  const interval = useUi((u) => u.interval);
  useEffect(() => watchSymbol(symbol, interval), [symbol, interval]);
  const list = useMarket((m) => m.list);
  const ticker = useMarket((m) => m.tickers[symbol]);
  const prec = useMarket((m) => m.symbols[symbol]?.pricePrecision ?? 2);
  const [amount, amountText, setAmount] = useBetAmount('binary');
  const [dur, setDur] = useState(() => localStorage.getItem('muffin-trade:binary:dur') || '1m');
  const open = useGame((g) => g.binary);
  const bets = useGame((g) => g.bets);
  const history = useMemo(() => bets.filter((b) => b.game === 'binary').slice(0, 30), [bets]);
  const top = list.slice(0, 10);
  const d = BINARY_DURATIONS.find((x) => x.key === dur) ?? BINARY_DURATIONS[0];

  const mobile = useIsMobile();
  const place = (direction: 'up' | 'down') => {
    localStorage.setItem('muffin-trade:binary:dur', dur);
    const strike = ticker?.last ?? 0;
    const b = act((s, now) => openBinary(s, { symbol, direction, amount, durationMs: d.ms }, strike, now));
    if (b) act(() => ({ kind: 'info' as const, text: `${symbol.replace('USDT', '')} ${direction === 'up' ? '상승' : '하락'} ${fmtUsd(amount)} USDT · ${d.label} 후 정산` }));
  };

  return (
    <div className="page-wide binary">
      <div className="sym-chips">
        {top.map((s) => (
          <button key={s} className={'sym-chip' + (s === symbol ? ' on' : '')} onClick={() => selectSymbol(s)}>
            {s.replace('USDT', '')}
          </button>
        ))}
      </div>
      <div className="binary-grid">
        <div className="game-panel bin-panel">
          <div className="bet-panel">
            <div className="bin-price">
              <span className="muted">{symbol.replace('USDT', '/USDT')} 현재가</span>
              <b>{ticker ? fmtPrice(ticker.last, prec) : '--'}</b>
              {ticker && (
                <span className={ticker.changePct >= 0 ? 'up' : 'down'}>
                  {ticker.changePct >= 0 ? '+' : ''}
                  {ticker.changePct.toFixed(2)}%
                </span>
              )}
            </div>
            <div className="bp-amount">
              <AmountField value={amountText} onChange={setAmount} />
            </div>
            <div className="field">
              <span className="field-label">만기</span>
              <div className="mini-seg full">
                {BINARY_DURATIONS.map((x) => (
                  <button key={x.key} className={x.key === dur ? 'on' : ''} onClick={() => setDur(x.key)}>
                    {x.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="kv">
              <span className="muted">적중 시 지급</span>
              <span>
                {fmtUsd(amount * BINARY_PAYOUT)} USDT <span className="muted">({BINARY_PAYOUT}×)</span>
              </span>
            </div>
            <div className="bin-btns bp-primary">
              <button className="btn-up" disabled={!ticker} onClick={() => place('up')}>
                <I.ArrowUp size={18} /> 상승
              </button>
              <button className="btn-down" disabled={!ticker} onClick={() => place('down')}>
                <I.ArrowDown size={18} /> 하락
              </button>
            </div>
            <p className="muted small">만기 시점 체결가가 진입가보다 높으면 상승, 낮으면 하락 적중. 같으면 원금 환불. 앱을 닫아도 만기 체결 기록으로 정산돼요.</p>
          </div>
        </div>
        <div className="bin-chart card">
          <Chart />
        </div>
      </div>
      {mobile &&
        createPortal(
          <div className="m-betbar">
            <div className="mb-row">
              <MiniAmount value={amountText} onChange={setAmount} />
              <div className="mb-main bin-btns">
                <button className="btn-up" disabled={!ticker} onClick={() => place('up')}>
                  <I.ArrowUp size={16} /> 상승
                </button>
                <button className="btn-down" disabled={!ticker} onClick={() => place('down')}>
                  <I.ArrowDown size={16} /> 하락
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      <div className="binary-lists">
        <section className="card">
          <div className="card-head">
            <h2>진행 중 ({open.length})</h2>
          </div>
          {open.length ? (
            <div className="bin-open">
              {[...open]
                .sort((a, b) => a.expiresAt - b.expiresAt)
                .map((b) => (
                  <OpenRow key={b.id} b={b} prec={prec} />
                ))}
            </div>
          ) : (
            <Empty>진행 중인 바이너리가 없어요</Empty>
          )}
        </section>
        <section className="card">
          <div className="card-head">
            <h2>정산 기록</h2>
          </div>
          <BetTable bets={history} showGame={false} />
        </section>
      </div>
    </div>
  );
}
