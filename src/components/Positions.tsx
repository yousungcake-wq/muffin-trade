import { useState } from 'react';
import { act } from '../engine/store';
import { cancelAllOrders, cancelOrder, closeAll, closePosition, liqPrice, pnlOf, setTpSl } from '../engine/game';
import type { Position, TradeAction } from '../engine/types';
import { autoPrec, fmtDateTime, fmtPrice, fmtQty, fmtSigned, fmtUsd, pnlClass } from '../lib/format';
import { getPrices } from '../market/feed';
import { selectSymbol, useGame, useIsMobile, useMarket } from '../ui';
import { Empty, Modal } from './Common';

type Tab = 'positions' | 'orders' | 'history';

const ACTION_LABEL: Record<TradeAction, string> = {
  open: '진입',
  add: '추가 진입',
  close: '청산',
  liquidation: '강제 청산',
  tp: '익절',
  sl: '손절',
  settle: '대출 회수 정리',
};

function usePriceOf() {
  const marks = useMarket((m) => m.marks);
  const tickers = useMarket((m) => m.tickers);
  const symbols = useMarket((m) => m.symbols);
  return {
    mark: (s: string) => marks[s] ?? tickers[s]?.last,
    last: (s: string) => tickers[s]?.last ?? marks[s],
    prec: (s: string, fallback: number) => symbols[s]?.pricePrecision ?? autoPrec(fallback),
  };
}

export function Positions() {
  const [tab, setTab] = useState<Tab>('positions');
  const positions = useGame((g) => g.positions);
  const orders = useGame((g) => g.orders);
  const trades = useGame((g) => g.trades);
  const mobile = useIsMobile();
  const list = Object.values(positions);
  return (
    <div className="positions panel">
      <div className="tabs pos-tabs">
        <button className={tab === 'positions' ? 'active' : ''} onClick={() => setTab('positions')}>
          포지션 ({list.length})
        </button>
        <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>
          대기 주문 ({orders.length})
        </button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          체결 내역
        </button>
        <span className="spacer" />
        {tab === 'positions' && list.length > 1 && (
          <button className="link-btn" onClick={() => act((s, now) => closeAll(s, getPrices(), now))}>
            전체 종료
          </button>
        )}
        {tab === 'orders' && orders.length > 0 && (
          <button className="link-btn" onClick={() => act((s) => cancelAllOrders(s))}>
            전체 취소
          </button>
        )}
      </div>
      <div className="pos-body">
        {tab === 'positions' && (list.length ? (mobile ? <PositionCards list={list} /> : <PositionTable list={list} />) : <Empty>열린 포지션이 없어요</Empty>)}
        {tab === 'orders' && <OrderList />}
        {tab === 'history' && (trades.length ? <History /> : <Empty>아직 거래 기록이 없어요</Empty>)}
      </div>
    </div>
  );
}

function usePosRows(list: Position[]) {
  const p = usePriceOf();
  return list.map((pos) => {
    const mark = p.mark(pos.symbol) ?? pos.entry;
    const pnl = Math.max(-pos.margin, pnlOf(pos, mark));
    return { pos, mark, pnl, roe: (pnl / pos.margin) * 100, liq: liqPrice(pos), prec: p.prec(pos.symbol, pos.entry), last: p.last(pos.symbol) ?? mark };
  });
}

function PositionTable({ list }: { list: Position[] }) {
  const rows = usePosRows(list);
  const [modal, setModal] = useState<{ kind: 'tpsl' | 'close'; symbol: string } | null>(null);
  return (
    <>
      <table className="grid-table">
        <thead>
          <tr>
            <th>심볼</th>
            <th>수량</th>
            <th>진입가</th>
            <th>마크가격</th>
            <th>청산가</th>
            <th>증거금</th>
            <th>미실현 손익 (ROE)</th>
            <th>TP / SL</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ pos, mark, pnl, roe, liq, prec, last }) => (
            <tr key={pos.symbol}>
              <td>
                <span className={'side-bar ' + pos.side} />
                <button className="link-btn fg" onClick={() => selectSymbol(pos.symbol)}>
                  {pos.symbol}
                </button>{' '}
                <span className={'tag ' + (pos.side === 'long' ? 'up' : 'down')}>
                  {pos.side === 'long' ? '롱' : '숏'} {pos.leverage}x
                </span>
              </td>
              <td>{fmtQty(pos.qty)}</td>
              <td>{fmtPrice(pos.entry, prec)}</td>
              <td>{fmtPrice(mark, prec)}</td>
              <td className="gold">{fmtPrice(liq, prec)}</td>
              <td>{fmtUsd(pos.margin)}</td>
              <td className={pnlClass(pnl)}>
                {fmtSigned(pnl)} ({fmtSigned(roe)}%)
              </td>
              <td>
                <button className="link-btn" onClick={() => setModal({ kind: 'tpsl', symbol: pos.symbol })}>
                  {pos.tp ? fmtPrice(pos.tp, prec) : '--'} / {pos.sl ? fmtPrice(pos.sl, prec) : '--'} ✎
                </button>
              </td>
              <td className="right nowrap">
                <button className="btn-ghost sm" onClick={() => setModal({ kind: 'close', symbol: pos.symbol })}>
                  부분 종료
                </button>{' '}
                <button className="btn-ghost sm" onClick={() => act((s, now) => closePosition(s, pos.symbol, 1, last, now))}>
                  시장가 종료
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <PositionModals modal={modal} onClose={() => setModal(null)} />
    </>
  );
}

function PositionCards({ list }: { list: Position[] }) {
  const rows = usePosRows(list);
  const [modal, setModal] = useState<{ kind: 'tpsl' | 'close'; symbol: string } | null>(null);
  return (
    <div className="pos-cards">
      {rows.map(({ pos, mark, pnl, roe, liq, prec, last }) => (
        <div key={pos.symbol} className="pos-card">
          <div className="pc-head">
            <button className="link-btn fg" onClick={() => selectSymbol(pos.symbol)}>
              <b>{pos.symbol}</b>
            </button>
            <span className={'tag ' + (pos.side === 'long' ? 'up' : 'down')}>
              {pos.side === 'long' ? '롱' : '숏'} {pos.leverage}x
            </span>
          </div>
          <div className="pc-pnl">
            <div>
              <span className="muted">미실현 손익</span>
              <b className={pnlClass(pnl)}>{fmtSigned(pnl)}</b>
            </div>
            <div className="right">
              <span className="muted">ROE</span>
              <b className={pnlClass(roe)}>{fmtSigned(roe)}%</b>
            </div>
          </div>
          <div className="pc-grid">
            <div>
              <span className="muted">수량</span>
              {fmtQty(pos.qty)}
            </div>
            <div>
              <span className="muted">증거금</span>
              {fmtUsd(pos.margin)}
            </div>
            <div>
              <span className="muted">진입가</span>
              {fmtPrice(pos.entry, prec)}
            </div>
            <div>
              <span className="muted">마크가격</span>
              {fmtPrice(mark, prec)}
            </div>
            <div>
              <span className="muted">청산가</span>
              <span className="gold">{fmtPrice(liq, prec)}</span>
            </div>
            <div>
              <span className="muted">TP/SL</span>
              {pos.tp ? fmtPrice(pos.tp, prec) : '--'} / {pos.sl ? fmtPrice(pos.sl, prec) : '--'}
            </div>
          </div>
          <div className="pc-actions">
            <button className="btn-ghost sm" onClick={() => setModal({ kind: 'tpsl', symbol: pos.symbol })}>
              TP/SL
            </button>
            <button className="btn-ghost sm" onClick={() => setModal({ kind: 'close', symbol: pos.symbol })}>
              부분 종료
            </button>
            <button className="btn-ghost sm" onClick={() => act((s, now) => closePosition(s, pos.symbol, 1, last, now))}>
              전체 종료
            </button>
          </div>
        </div>
      ))}
      <PositionModals modal={modal} onClose={() => setModal(null)} />
    </div>
  );
}

function PositionModals({ modal, onClose }: { modal: { kind: 'tpsl' | 'close'; symbol: string } | null; onClose: () => void }) {
  const pos = useGame((g) => (modal ? g.positions[modal.symbol] : undefined));
  if (!modal || !pos) return null;
  return modal.kind === 'tpsl' ? <TpSlModal pos={pos} onClose={onClose} /> : <CloseModal pos={pos} onClose={onClose} />;
}

function TpSlModal({ pos, onClose }: { pos: Position; onClose: () => void }) {
  const p = usePriceOf();
  const prec = p.prec(pos.symbol, pos.entry);
  const mark = p.mark(pos.symbol) ?? pos.entry;
  const [tp, setTp] = useState(pos.tp ? String(pos.tp) : '');
  const [sl, setSl] = useState(pos.sl ? String(pos.sl) : '');
  const est = (x: string) => (+x > 0 ? pnlOf(pos, +x) : undefined);
  return (
    <Modal title={`${pos.symbol} TP / SL`} onClose={onClose}>
      <div className="op-row muted">
        <span>진입가 / 마크가격</span>
        <span>
          {fmtPrice(pos.entry, prec)} / {fmtPrice(mark, prec)}
        </span>
      </div>
      <div className="op-row muted">
        <span>청산가</span>
        <span className="gold">{fmtPrice(liqPrice(pos), prec)}</span>
      </div>
      <label className="field">
        <span>익절가</span>
        <input inputMode="decimal" value={tp} onChange={(e) => setTp(e.target.value)} placeholder="비우면 해제" />
      </label>
      {est(tp) !== undefined && <p className={'note ' + pnlClass(est(tp)!)}>예상 손익 {fmtSigned(est(tp)!)} USDT</p>}
      <label className="field">
        <span>손절가</span>
        <input inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value)} placeholder="비우면 해제" />
      </label>
      {est(sl) !== undefined && <p className={'note ' + pnlClass(est(sl)!)}>예상 손익 {fmtSigned(est(sl)!)} USDT</p>}
      <p className="note muted">TP/SL은 최근 체결가 기준으로 발동하며, 지정한 가격에 전량 종료됩니다.</p>
      <button
        className="btn-primary full"
        onClick={() => {
          if (act((s) => (setTpSl(s, pos.symbol, +tp > 0 ? +tp : undefined, +sl > 0 ? +sl : undefined, p.last(pos.symbol) ?? mark), true)))
            onClose();
        }}
      >
        저장
      </button>
    </Modal>
  );
}

function CloseModal({ pos, onClose }: { pos: Position; onClose: () => void }) {
  const p = usePriceOf();
  const [pct, setPct] = useState(50);
  const last = p.last(pos.symbol) ?? pos.entry;
  const pnl = Math.max(-pos.margin, pnlOf(pos, last)) * (pct / 100);
  return (
    <Modal title={`${pos.symbol} 부분 종료`} onClose={onClose}>
      <div className="lev-value">
        <b>{pct}%</b>
      </div>
      <input className="lev-range" type="range" min={1} max={100} value={pct} onChange={(e) => setPct(+e.target.value)} />
      <div className="lev-marks">
        {[10, 25, 50, 75, 100].map((m) => (
          <button key={m} className={pct === m ? 'on' : ''} onClick={() => setPct(m)}>
            {m}%
          </button>
        ))}
      </div>
      <div className="op-row">
        <span className="muted">종료 수량</span>
        <span>{fmtQty((pos.qty * pct) / 100)}</span>
      </div>
      <div className="op-row">
        <span className="muted">예상 실현손익</span>
        <span className={pnlClass(pnl)}>{fmtSigned(pnl)} USDT</span>
      </div>
      <button
        className="btn-primary full"
        onClick={() => {
          if (act((s, now) => closePosition(s, pos.symbol, pct / 100, last, now))) onClose();
        }}
      >
        시장가로 {pct}% 종료
      </button>
    </Modal>
  );
}

function OrderList() {
  const orders = useGame((g) => g.orders);
  const p = usePriceOf();
  if (!orders.length) return <Empty>대기 중인 주문이 없어요</Empty>;
  return (
    <div className="order-list">
      {orders.map((o) => (
        <div key={o.id} className="order-item">
          <div>
            <b>{o.symbol}</b>{' '}
            <span className={'tag ' + (o.side === 'long' ? 'up' : 'down')}>
              지정가 {o.side === 'long' ? '매수' : '매도'} {o.leverage}x
            </span>
            {o.reduceOnly && <span className="tag">Reduce-Only</span>}
            <div className="muted small">{fmtDateTime(o.createdAt)}</div>
          </div>
          <div>
            <span className="muted small">가격</span>
            <div>{fmtPrice(o.price, p.prec(o.symbol, o.price))}</div>
          </div>
          <div>
            <span className="muted small">금액</span>
            <div>{fmtUsd(o.qty * o.price)}</div>
          </div>
          <button className="btn-ghost sm" onClick={() => act((s) => cancelOrder(s, o.id))}>
            취소
          </button>
        </div>
      ))}
    </div>
  );
}

function History() {
  const trades = useGame((g) => g.trades);
  const p = usePriceOf();
  return (
    <div className="history">
      {trades.slice(0, 100).map((t) => (
        <div key={t.id} className="hist-item">
          <div>
            <b>{t.symbol}</b>{' '}
            <span className={'tag ' + (t.side === 'long' ? 'up' : 'down')}>
              {t.side === 'long' ? '롱' : '숏'} {t.leverage}x
            </span>{' '}
            <span className={'tag ' + (t.action === 'liquidation' ? 'down' : '')}>{ACTION_LABEL[t.action]}</span>
            <div className="muted small">{fmtDateTime(t.time)}</div>
          </div>
          <div className="right">
            <div>
              {fmtQty(t.qty)} @ {fmtPrice(t.price, p.prec(t.symbol, t.price))}
            </div>
            {t.action !== 'open' && t.action !== 'add' && (
              <div className={pnlClass(t.pnl)}>
                {fmtSigned(t.pnl)} USDT{t.debtPaid > 0 && <span className="muted small"> (부채 상환 {fmtUsd(t.debtPaid)})</span>}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
