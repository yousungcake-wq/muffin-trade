import { useEffect, useMemo, useState } from 'react';
import { BinaryChart } from '../components/BinaryChart';
import { ChartResizer } from '../components/ChartResizer';
import { useChartSize } from '../components/chartLayout';
import { binaryStatus } from '../components/binaryStatus';
import { I } from '../components/Icons';
import { Empty } from '../components/Common';
import { CoinIcon } from '../components/SymbolBar';
import { BetTable } from '../components/Bets';
import { createPortal } from 'react-dom';
import { AmountField, MiniAmount, useBetAmount } from '../casino/ui/BetPanel';
import { game, send, toast } from '../engine/store';
import { BINARY_DURATIONS, BINARY_PAYOUT, BINARY_SYMBOLS } from '../engine/config';
import { fmtPrice, fmtUsd } from '../lib/format';
import { fmtDuration } from '../lib/time';
import { selectSymbol, useGame, useIsMobile, useMarket, useNow, useUi } from '../ui';
import { fast, getFast, watchSymbol } from '../market/feed';
import { useStore } from '../lib/store';
import type { BinaryPosition } from '../engine/types';
import { sfx } from '../fx/sound';

/** 바이너리 현재가: 최우선 호가 중간값(초당 10회 안팎), 없으면 최종 체결가 */
function usePrice(symbol: string) {
  const f = useStore(fast, (x) => x[symbol]);
  const last = useMarket((m) => m.tickers[symbol]?.last);
  return f && Date.now() - f.t < 5000 ? f : last !== undefined ? { p: last, up: true, t: 0 } : undefined;
}

function OpenRow({ b, prec }: { b: BinaryPosition; prec: number }) {
  const now = useNow(250);
  const q = usePrice(b.symbol);
  const left = Math.max(0, b.expiresAt - now);
  const winning = binaryStatus(b, q?.p);
  const pct = 100 - (left / (b.expiresAt - b.openedAt)) * 100;
  return (
    <div className={'bin-row ' + (winning ?? '')}>
      <div className="br-main">
        <span className={'br-dir ' + b.direction}>{b.direction === 'up' ? <I.ArrowUp size={14} /> : <I.ArrowDown size={14} />}</span>
        <div>
          <b className="coin-name"><CoinIcon base={b.symbol.replace('USDT', '')} size={16} /> {b.symbol.replace('USDT', '')}</b>
          <span className="muted small">
            진입 {fmtPrice(b.strike, prec)} → 현재 {q ? fmtPrice(q.p, prec) : '--'} · {fmtUsd(b.amount)} USDT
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
  const quote = usePrice(symbol);
  const size = useChartSize('binary');
  const [fit, setFit] = useState<{ ms: number } | undefined>();
  const prec = useMarket((m) => m.symbols[symbol]?.pricePrecision ?? 2);
  const [amount, amountText, setAmount] = useBetAmount('binary');
  const [dur, setDur] = useState(() => localStorage.getItem('muffin-trade:binary:dur') || '1m');
  const open = useGame((g) => g.binary);
  const bets = useGame((g) => g.bets);
  const history = useMemo(() => bets.filter((b) => b.game === 'binary').slice(0, 30), [bets]);
  const top = BINARY_SYMBOLS.filter((s) => list.includes(s));
  // 바이너리 종목이 아닌 심볼(선물에서 고른 것)이면 BTC 로
  useEffect(() => {
    if (!BINARY_SYMBOLS.includes(symbol)) selectSymbol('BTCUSDT');
  }, [symbol]);

  // 만기 5초 전부터 째깍
  useEffect(() => {
    let last = -1;
    const id = setInterval(() => {
      const now = Date.now();
      const left = Math.min(...game.get().binary.map((b) => b.expiresAt - now).filter((x) => x > 0), Infinity);
      const sec = Math.ceil(left / 1000);
      if (sec > 5 || sec === last) return;
      last = sec;
      sfx.tick(6 - sec);
    }, 100);
    return () => clearInterval(id);
  }, []);
  const d = BINARY_DURATIONS.find((x) => x.key === dur) ?? BINARY_DURATIONS[0];

  const mobile = useIsMobile();
  const [placing, setPlacing] = useState(false);
  // 행사가는 서버가 주문을 받은 순간의 시세로 정한다
  const place = async (direction: 'up' | 'down') => {
    localStorage.setItem('muffin-trade:binary:dur', dur);
    if (!(getFast(symbol) ?? ticker?.last) || placing) return;
    setPlacing(true);
    const b = await send<BinaryPosition>('openBinary', { symbol, direction, amount, durationMs: d.ms });
    setPlacing(false);
    if (!b) return;
    setFit({ ms: d.ms });
    toast({ kind: 'info', text: `${symbol.replace('USDT', '')} ${direction === 'up' ? '상승' : '하락'} ${fmtUsd(amount)} USDT · ${d.label} 후 정산 · 행사가 ${b.strike}` });
  };

  return (
    <div className="page-wide binary">
      <div className="sym-chips">
        {top.map((s) => (
          <button key={s} className={'sym-chip' + (s === symbol ? ' on' : '')} onClick={() => selectSymbol(s)}>
            <CoinIcon base={s.replace('USDT', '')} size={16} />
            {s.replace('USDT', '')}
          </button>
        ))}
      </div>
      <div className="binary-grid">
        <div className="game-panel bin-panel">
          <div className="bet-panel">
            <div className="bin-price">
              <span className="muted">{symbol.replace('USDT', '/USDT')} 현재가</span>
              <b key={quote?.p} className={'bin-live ' + (quote?.up ? 'tick-up' : 'tick-down')}>
                {quote ? fmtPrice(quote.p, prec) : '--'}
              </b>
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
              <span className="muted">배당</span>
              <span>
                {fmtUsd(amount * BINARY_PAYOUT)} USDT <span className="muted">({BINARY_PAYOUT}×)</span>
              </span>
            </div>
            <div className="bin-btns bp-primary">
              <button className="btn-up" disabled={!ticker || placing} onClick={() => place('up')}>
                <I.ArrowUp size={18} /> 상승
              </button>
              <button className="btn-down" disabled={!ticker || placing} onClick={() => place('down')}>
                <I.ArrowDown size={18} /> 하락
              </button>
            </div>
            <p className="muted small">만기(15초 · 30초 · 1분 · 2분)를 고르고 상승/하락을 누르면 그 순간 시세가 진입가가 돼요. 만기 시점 시세(최우선 매수·매도 호가의 중간값)가 진입가보다 높으면 상승, 낮으면 하락 적중으로 배당 {BINARY_PAYOUT}배 지급. 종목은 BTC · ETH · SOL · XRP · HYPE · DOGE · ZEC · BNB · ASTER. 같으면 원금 환불. 앱이 닫혀 있었다면 만기 직전 체결가로 정산돼요.</p>
          </div>
        </div>
        <div className="bin-chart-col">
          <div className="bin-chart card" style={size.collapsed ? undefined : { height: mobile ? size.mh : size.h }}>
            <BinaryChart symbol={symbol} prec={prec} binaries={open} fit={fit} />
          </div>
          <ChartResizer scope="binary" mobile={mobile} />
        </div>
      </div>
      {mobile &&
        createPortal(
          <div className="m-betbar">
            <div className="mb-row">
              <div className="mb-amt-wrap">
                <MiniAmount value={amountText} onChange={setAmount} />
              </div>
              <div className="mb-main bin-btns">
                <button className="btn-up" disabled={!ticker || placing} onClick={() => place('up')}>
                  <I.ArrowUp size={16} /> 상승
                </button>
                <button className="btn-down" disabled={!ticker || placing} onClick={() => place('down')}>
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
