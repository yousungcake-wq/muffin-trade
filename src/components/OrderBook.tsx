import { useStore } from '../lib/store';
import { book, lastTrade, tape } from '../market/feed';
import { fmtPrice, fmtQty, fmtTime } from '../lib/format';
import { ui, useMarket, useUi } from '../ui';
import { usePrec } from './SymbolBar';

function pick(price: number) {
  ui.set((u) => ({ ...u, pricePick: { price, n: (u.pricePick?.n ?? 0) + 1 } }));
}

export function OrderBook({ rows = 12, compact }: { rows?: number; compact?: boolean }) {
  const symbol = useUi((u) => u.symbol);
  const prec = usePrec(symbol);
  const b = useStore(book, (x) => x);
  const lt = useStore(lastTrade, (x) => (x?.symbol === symbol ? x : null));
  const mark = useMarket((m) => m.marks[symbol]);
  const tick = useMarket((m) => m.tickers[symbol]?.last);
  const ready = b.symbol === symbol;
  const asks = ready ? b.asks.slice(0, rows).reverse() : [];
  const bids = ready ? b.bids.slice(0, rows) : [];
  let cum = 0;
  const askCum = asks
    .slice()
    .reverse()
    .map(([, q]) => (cum += q))
    .reverse();
  cum = 0;
  const bidCum = bids.map(([, q]) => (cum += q));
  const maxCum = Math.max(askCum[0] ?? 0, bidCum[bidCum.length - 1] ?? 0, 1e-12);
  const last = lt?.price ?? tick;
  const rowsEl = (side: 'ask' | 'bid', list: [number, number][], cums: number[]) =>
    list.map(([p, q], i) => (
      <div key={side + i} className={'ob-row ' + side} onClick={() => pick(p)}>
        <i className="ob-bar" style={{ width: `${(cums[i] / maxCum) * 100}%` }} />
        <span className="ob-price">{fmtPrice(p, prec)}</span>
        <span>{fmtQty(q)}</span>
        {!compact && <span className="muted">{fmtQty(cums[i])}</span>}
      </div>
    ));
  return (
    <div className={'orderbook' + (compact ? ' compact' : '')}>
      <div className="ob-row head muted">
        <span>가격</span>
        <span>수량</span>
        {!compact && <span>누적</span>}
      </div>
      <div className="ob-side asks">{rowsEl('ask', asks, askCum)}</div>
      <div className={'ob-mid ' + (lt ? (lt.up ? 'up' : 'down') : '')} onClick={() => last && pick(last)}>
        <b>{fmtPrice(last, prec)}</b>
        {!compact && <span className="muted">마크 {fmtPrice(mark, prec)}</span>}
      </div>
      <div className="ob-side bids">{rowsEl('bid', bids, bidCum)}</div>
    </div>
  );
}

export function TradeTape({ rows = 24 }: { rows?: number }) {
  const symbol = useUi((u) => u.symbol);
  const prec = usePrec(symbol);
  const list = useStore(tape, (t) => t);
  return (
    <div className="tape">
      <div className="ob-row head muted">
        <span>가격</span>
        <span>수량</span>
        <span>시간</span>
      </div>
      {list.slice(0, rows).map((t) => (
        <div key={t.id} className="ob-row" onClick={() => pick(t.price)}>
          <span className={t.buyerMaker ? 'down' : 'up'}>{fmtPrice(t.price, prec)}</span>
          <span>{fmtQty(t.qty)}</span>
          <span className="muted">{fmtTime(t.time)}</span>
        </div>
      ))}
    </div>
  );
}
