import { useState } from 'react';
import { useStore } from '../lib/store';
import { fast } from '../market/feed';
import { send } from '../engine/store';
import { cancelAllOrders, cancelOrder, liqPrice, pnlOf } from '../engine/game';
import type { Position, TradeAction } from '../engine/types';
import { autoPrec, fmtDateTime, fmtPrice, fmtQty, fmtSigned, fmtUsd, pnlClass } from '../lib/format';
import { selectSymbol, useGame, useIsMobile, useMarket } from '../ui';
import { Empty, Modal, Tabs } from './Common';
import { CoinIcon } from './SymbolBar';
import { PnlShareModal, type PnlShot } from './PnlCard';
import { I } from './Icons';

type Tab = 'positions' | 'orders' | 'history';

const shotOf = (pos: Position, mark: number, pnl: number, roe: number, prec: number): PnlShot => ({
  symbol: pos.symbol,
  side: pos.side,
  leverage: pos.leverage,
  roe,
  pnl,
  entry: pos.entry,
  mark,
  prec,
  time: Date.now(),
});

const ACTION_LABEL: Record<TradeAction, string> = {
  open: '진입',
  add: '추가 진입',
  close: '청산',
  liquidation: '강제 청산',
  tp: '익절',
  sl: '손절',
};

function usePriceOf() {
  const marks = useMarket((m) => m.marks);
  const tickers = useMarket((m) => m.tickers);
  const symbols = useMarket((m) => m.symbols);
  // 최우선 호가 중간값 (초당 수 회). 마크가격은 거래소가 1초에 한 번만 보내서 PnL 이 굼떠 보인다
  const live = useStore(fast, (x) => x);
  return {
    mark: (s: string) => marks[s] ?? tickers[s]?.last,
    last: (s: string) => {
      const f = live[s];
      return f && Date.now() - f.t < 5000 ? f.p : (tickers[s]?.last ?? marks[s]);
    },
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
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'positions', label: `포지션 (${list.length})` },
          { value: 'orders', label: `미체결 (${orders.length})` },
          { value: 'history', label: '거래 내역' },
        ]}
        right={
          <>
            {tab === 'positions' && list.length > 1 && (
              <button className="link-btn" onClick={() => send('closeAll')}>
                모두 종료
              </button>
            )}
            {tab === 'orders' && orders.length > 0 && (
              <button className="link-btn" onClick={() => send('cancelAllOrders', undefined, { local: cancelAllOrders })}>
                모두 취소
              </button>
            )}
          </>
        }
      />
      <div className="pos-body">
        {tab === 'positions' && (list.length ? (mobile ? <PositionCards list={list} /> : <PositionTable list={list} />) : <Empty>포지션 없음</Empty>)}
        {tab === 'orders' && <OrderList />}
        {tab === 'history' && (trades.length ? <History /> : <Empty>거래 내역 없음</Empty>)}
      </div>
    </div>
  );
}

function usePosRows(list: Position[]) {
  const p = usePriceOf();
  return list.map((pos) => {
    const mark = p.mark(pos.symbol) ?? pos.entry;
    const last = p.last(pos.symbol) ?? mark;
    // 화면 PnL 은 실시간 현재가 기준 (청산 판정은 서버가 마크가격으로)
    const pnl = Math.max(-pos.margin, pnlOf(pos, last));
    return { pos, mark, pnl, roe: (pnl / pos.margin) * 100, liq: liqPrice(pos), prec: p.prec(pos.symbol, pos.entry), last };
  });
}

function PositionTable({ list }: { list: Position[] }) {
  const rows = usePosRows(list);
  const [modal, setModal] = useState<{ kind: 'tpsl' | 'close'; symbol: string } | null>(null);
  const [shot, setShot] = useState<PnlShot | null>(null);
  return (
    <>
      <table className="grid-table">
        <thead>
          <tr>
            <th>심볼</th>
            <th>크기</th>
            <th>진입 가격</th>
            <th>마크 가격</th>
            <th>청산 가격</th>
            <th>증거금</th>
            <th>미실현 PnL (ROE)</th>
            <th>TP / SL</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ pos, mark, pnl, roe, liq, prec }) => (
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
                  {pos.tp ? fmtPrice(pos.tp, prec) : '--'} / {pos.sl ? fmtPrice(pos.sl, prec) : '--'}
                </button>
              </td>
              <td className="right nowrap">
                <button className="btn-sm" onClick={() => setShot(shotOf(pos, mark, pnl, roe, prec))} title="수익 공유" aria-label="수익 공유">
                  <I.Share size={14} />
                </button>{' '}
                <button className="btn-sm" onClick={() => setModal({ kind: 'close', symbol: pos.symbol })}>
                  부분 종료
                </button>{' '}
                <button className="btn-sm" onClick={() => send('closePosition', { symbol: pos.symbol, fraction: 1 })}>
                  시장가
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <PositionModals modal={modal} onClose={() => setModal(null)} />
      {shot && <PnlShareModal shot={shot} onClose={() => setShot(null)} />}
    </>
  );
}

function PositionCards({ list }: { list: Position[] }) {
  const rows = usePosRows(list);
  const [modal, setModal] = useState<{ kind: 'tpsl' | 'close'; symbol: string } | null>(null);
  const [shot, setShot] = useState<PnlShot | null>(null);
  return (
    <div className="pos-cards">
      {rows.map(({ pos, mark, pnl, roe, liq, prec }) => (
        <div key={pos.symbol} className="pos-card">
          <div className="pc-head">
            <button className="link-btn fg" onClick={() => selectSymbol(pos.symbol)}>
              <CoinIcon base={pos.symbol.replace(/USDT$/, '')} size={16} /> <b>{pos.symbol}</b>
            </button>
            <span className={'tag ' + (pos.side === 'long' ? 'up' : 'down')}>
              {pos.side === 'long' ? '롱' : '숏'} {pos.leverage}x
            </span>
            <button className="icon-btn sm pc-share" onClick={() => setShot(shotOf(pos, mark, pnl, roe, prec))} aria-label="수익 공유">
              <I.Share size={16} />
            </button>
          </div>
          <div className="pc-pnl">
            <div>
              <span className="muted">미실현 PnL</span>
              <b className={pnlClass(pnl)}>{fmtSigned(pnl)}</b>
            </div>
            <div className="right">
              <span className="muted">ROE</span>
              <b className={pnlClass(roe)}>{fmtSigned(roe)}%</b>
            </div>
          </div>
          <div className="pc-grid">
            <div>
              <span className="muted">크기</span>
              {fmtQty(pos.qty)}
            </div>
            <div>
              <span className="muted">증거금</span>
              {fmtUsd(pos.margin)}
            </div>
            <div>
              <span className="muted">진입 가격</span>
              {fmtPrice(pos.entry, prec)}
            </div>
            <div>
              <span className="muted">마크 가격</span>
              {fmtPrice(mark, prec)}
            </div>
            <div>
              <span className="muted">청산 가격</span>
              <span className="gold">{fmtPrice(liq, prec)}</span>
            </div>
            <div>
              <span className="muted">TP/SL</span>
              {pos.tp ? fmtPrice(pos.tp, prec) : '--'} / {pos.sl ? fmtPrice(pos.sl, prec) : '--'}
            </div>
          </div>
          <div className="pc-actions">
            <button className="btn-sm" onClick={() => setModal({ kind: 'tpsl', symbol: pos.symbol })}>
              TP/SL
            </button>
            <button className="btn-sm" onClick={() => setModal({ kind: 'close', symbol: pos.symbol })}>
              부분 종료
            </button>
            <button className="btn-sm" onClick={() => send('closePosition', { symbol: pos.symbol, fraction: 1 })}>
              전체 종료
            </button>
          </div>
        </div>
      ))}
      <PositionModals modal={modal} onClose={() => setModal(null)} />
      {shot && <PnlShareModal shot={shot} onClose={() => setShot(null)} />}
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
        <span>진입 가격 / 마크 가격</span>
        <span>
          {fmtPrice(pos.entry, prec)} / {fmtPrice(mark, prec)}
        </span>
      </div>
      <div className="op-row muted">
        <span>청산 가격</span>
        <span className="gold">{fmtPrice(liqPrice(pos), prec)}</span>
      </div>
      <label className="lfield">
        <span>익절가</span>
        <input inputMode="decimal" value={tp} onChange={(e) => setTp(e.target.value)} placeholder="비우면 해제" />
      </label>
      {est(tp) !== undefined && <p className={'note ' + pnlClass(est(tp)!)}>예상 손익 {fmtSigned(est(tp)!)} USDT</p>}
      <label className="lfield">
        <span>손절가</span>
        <input inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value)} placeholder="비우면 해제" />
      </label>
      {est(sl) !== undefined && <p className={'note ' + pnlClass(est(sl)!)}>예상 손익 {fmtSigned(est(sl)!)} USDT</p>}
      <p className="note muted">TP/SL은 최근 체결가 기준으로 발동하며, 지정한 가격에 전량 종료됩니다.</p>
      <button
        className="btn-cream"
        onClick={() => {
          send('setTpSl', { symbol: pos.symbol, tp: +tp > 0 ? +tp : undefined, sl: +sl > 0 ? +sl : undefined }).then((ok) => ok && onClose());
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
        className="btn-cream"
        onClick={() => {
          send('closePosition', { symbol: pos.symbol, fraction: pct / 100 }).then((ok) => ok && onClose());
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
  if (!orders.length) return <Empty>미체결 주문 없음</Empty>;
  return (
    <div className="order-list">
      {orders.map((o) => (
        <div key={o.id} className="order-item">
          <div>
            <CoinIcon base={o.symbol.replace(/USDT$/, '')} size={16} /> <b>{o.symbol}</b>{' '}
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
            <span className="muted small">크기 (USDT)</span>
            <div>{fmtUsd(o.qty * o.price)}</div>
          </div>
          <button className="btn-sm" onClick={() => send('cancelOrder', o.id, { local: (s) => cancelOrder(s, o.id) })}>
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
            <CoinIcon base={t.symbol.replace(/USDT$/, '')} size={16} /> <b>{t.symbol}</b>{' '}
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
                {fmtSigned(t.pnl)} USDT
              </div>
            )}
            {t.fee ? <div className="muted small">마진 피 -{t.fee.toFixed(4)}</div> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
