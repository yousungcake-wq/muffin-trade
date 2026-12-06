import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { book, lastTrade, tape } from '../market/feed';
import { fmtPrice, fmtTime } from '../lib/format';
import { ui, useMarket, useUi } from '../ui';
import { Seg, Term } from './Common';
import { I } from './Icons';
import { usePrec } from './SymbolBar';

function pick(price: number) {
  ui.set((u) => ({ ...u, pricePick: { price, n: (u.pricePick?.n ?? 0) + 1 } }));
}

/** 702.06 · 136.93K · 1.20M */
export function fmtK(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(2) + 'K';
  return n.toFixed(2);
}

type View = 'both' | 'bids' | 'asks';

function group(levels: [number, number][], step: number, side: 'ask' | 'bid'): [number, number][] {
  if (step <= 0) return levels;
  const m = new Map<number, number>();
  for (const [p, q] of levels) {
    const k = side === 'ask' ? Math.ceil(p / step - 1e-9) * step : Math.floor(p / step + 1e-9) * step;
    m.set(k, (m.get(k) ?? 0) + p * q);
  }
  const out = [...m.entries()].map(([p, usd]) => [p, usd] as [number, number]);
  return out.sort((a, b) => (side === 'ask' ? a[0] - b[0] : b[0] - a[0]));
}

export function OrderBook({ rows = 12, compact }: { rows?: number; compact?: boolean }) {
  const symbol = useUi((u) => u.symbol);
  const prec = usePrec(symbol);
  const tick = useMarket((m) => m.symbols[symbol]?.tickSize ?? 0.01);
  const b = useStore(book, (x) => x);
  const lt = useStore(lastTrade, (x) => (x?.symbol === symbol ? x : null));
  const mark = useMarket((m) => m.marks[symbol]);
  const tLast = useMarket((m) => m.tickers[symbol]?.last);
  const [view, setView] = useState<View>('both');
  const [mult, setMult] = useState(1);
  const steps = [1, 10, 100, 1000];
  const step = tick * mult;
  const stepPrec = Math.max(0, prec - Math.round(Math.log10(mult)));

  const ready = b.symbol === symbol;
  const n = view === 'both' ? rows : rows * 2;
  // 값은 [가격, USDT 크기]
  const asks = useMemo(() => (ready ? group(b.asks, step, 'ask').slice(0, n) : []), [b, ready, step, n]);
  const bids = useMemo(() => (ready ? group(b.bids, step, 'bid').slice(0, n) : []), [b, ready, step, n]);
  let c = 0;
  const askTot = asks.map(([, u]) => (c += u));
  c = 0;
  const bidTot = bids.map(([, u]) => (c += u));
  const maxTot = Math.max(askTot[askTot.length - 1] ?? 0, bidTot[bidTot.length - 1] ?? 0, 1e-9);
  const last = lt?.price ?? tLast;

  const row = (side: 'ask' | 'bid', p: number, usd: number, tot: number, key: string) => (
    <div key={key} className={'ob-row ' + side} onClick={() => pick(p)}>
      <i className="ob-bar" style={{ width: `${(tot / maxTot) * 100}%` }} />
      <span className="ob-price">{fmtPrice(p, stepPrec)}</span>
      <span>{fmtK(usd)}</span>
      {!compact && <span>{fmtK(tot)}</span>}
    </div>
  );
  const pad = (len: number) => Array.from({ length: Math.max(0, n - len) }, (_, i) => <div key={'pad' + i} className="ob-row empty-row" />);

  return (
    <div className={'orderbook' + (compact ? ' compact' : '')}>
      {!compact && (
        <div className="ob-tools">
          <ViewButtons view={view} setView={setView} />
          <span className="spacer" />
          <StepSelect steps={steps} mult={mult} setMult={setMult} tick={tick} />
        </div>
      )}
      <div className="ob-row head">
        <span>가격{compact ? '' : ' (USDT)'}</span>
        <span>크기{compact ? '' : ' (USDT)'}</span>
        {!compact && <span>총액 (USDT)</span>}
      </div>
      {view !== 'bids' && (
        <div className="ob-side">
          {pad(asks.length)}
          {asks
            .map((a, i) => [a, askTot[i]] as const)
            .reverse()
            .map(([[p, u], t], i) => row('ask', p, u, t, 'a' + i))}
        </div>
      )}
      <div className={'ob-mid ' + (lt ? (lt.up ? 'up' : 'down') : '')} onClick={() => last && pick(last)}>
        <span className="ob-last">
          {fmtPrice(last, prec)}
          {lt && (lt.up ? <I.ArrowUp size={14} /> : <I.ArrowDown size={14} />)}
        </span>
        <Term tip="마크 가격">{fmtPrice(mark, prec)}</Term>
      </div>
      {view !== 'asks' && <div className="ob-side">{bids.map(([p, u], i) => row('bid', p, u, bidTot[i], 'b' + i))}{pad(bids.length)}</div>}
      {compact && (
        <div className="ob-tools bottom">
          <button className="icon-btn sm" onClick={() => setView(view === 'both' ? 'bids' : view === 'bids' ? 'asks' : 'both')} aria-label="보기 모드">
            {view === 'both' ? <I.BookBoth size={16} /> : view === 'bids' ? <I.BookBids size={16} /> : <I.BookAsks size={16} />}
          </button>
          <span className="spacer" />
          <StepSelect steps={steps} mult={mult} setMult={setMult} tick={tick} />
        </div>
      )}
    </div>
  );
}

function ViewButtons({ view, setView }: { view: View; setView: (v: View) => void }) {
  return (
    <span className="ob-views">
      <button className={view === 'both' ? 'on' : ''} onClick={() => setView('both')} aria-label="양쪽">
        <I.BookBoth size={16} />
      </button>
      <button className={view === 'bids' ? 'on' : ''} onClick={() => setView('bids')} aria-label="매수만">
        <I.BookBids size={16} />
      </button>
      <button className={view === 'asks' ? 'on' : ''} onClick={() => setView('asks')} aria-label="매도만">
        <I.BookAsks size={16} />
      </button>
    </span>
  );
}

function StepSelect({ steps, mult, setMult, tick }: { steps: number[]; mult: number; setMult: (n: number) => void; tick: number }) {
  return (
    <label className="step-select">
      <select value={mult} onChange={(e) => setMult(+e.target.value)}>
        {steps.map((s) => (
          <option key={s} value={s}>
            {+(tick * s).toPrecision(6)}
          </option>
        ))}
      </select>
      <I.Caret />
    </label>
  );
}

export function TradeTape({ rows = 24 }: { rows?: number }) {
  const symbol = useUi((u) => u.symbol);
  const prec = usePrec(symbol);
  const list = useStore(tape, (t) => t);
  return (
    <div className="tape">
      <div className="ob-row head">
        <span>가격 (USDT)</span>
        <span>크기 (USDT)</span>
        <span>시간</span>
      </div>
      {list.slice(0, rows).map((t) => (
        <div key={t.id} className="ob-row" onClick={() => pick(t.price)}>
          <span className={t.buyerMaker ? 'down' : 'up'}>{fmtPrice(t.price, prec)}</span>
          <span>{fmtK(t.price * t.qty)}</span>
          <span className="muted">{fmtTime(t.time)}</span>
        </div>
      ))}
    </div>
  );
}

/** 데스크톱 우측 패널: 주문서 | 거래 */
export function BookPanel() {
  const [tab, setTab] = useState<'book' | 'trades'>('book');
  return (
    <div className="book-panel panel">
      <Seg
        className="seg-top"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'book', label: '주문서' },
          { value: 'trades', label: '거래' },
        ]}
      />
      {tab === 'book' ? <OrderBook rows={11} /> : <TradeTape rows={28} />}
    </div>
  );
}
