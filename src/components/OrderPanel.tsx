import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { lastTrade } from '../market/feed';
import { act } from '../engine/store';
import { liqPrice, maxNotionalFor, placeOrder, setLeverage } from '../engine/game';
import { LEVERAGE_BRACKETS, MAX_LEVERAGE, MIN_NOTIONAL } from '../engine/config';
import type { Side } from '../engine/types';
import { fmtCompact, fmtPrice, fmtSigned, fmtUsd, pnlClass } from '../lib/format';
import { go, useAccount, useGame, useMarket, useSymbolLeverage, useUi } from '../ui';
import { Modal } from './Common';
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
  const pricePick = useUi((u) => u.pricePick);

  const [type, setType] = useState<'market' | 'limit'>('market');
  const [price, setPrice] = useState('');
  const [size, setSize] = useState('');
  const [pct, setPct] = useState(0);
  const [tpsl, setTpsl] = useState(false);
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [reduce, setReduce] = useState(false);
  const [levOpen, setLevOpen] = useState(false);

  useEffect(() => {
    if (pricePick) {
      setType('limit');
      setPrice(String(pricePick.price));
    }
  }, [pricePick]);
  useEffect(() => {
    setPrice('');
    setSize('');
    setPct(0);
    setTp('');
    setSl('');
  }, [symbol]);

  const px = type === 'limit' && +price > 0 ? +price : last ?? 0;
  const sameSideNotional = pos ? pos.qty * pos.entry : 0;
  const cap = maxNotionalFor(lev);
  const maxBuy = Math.max(0, Math.min(acc.available * lev, cap - (pos?.side === 'long' ? sameSideNotional : 0)));
  const maxSell = Math.max(0, Math.min(acc.available * lev, cap - (pos?.side === 'short' ? sameSideNotional : 0)));
  const maxAny = Math.max(maxBuy, maxSell);
  const notional = +size || 0;
  const margin = notional / lev;

  const setByPct = (p: number) => {
    setPct(p);
    setSize(p > 0 ? String(Math.floor(((maxAny * p) / 100) * 100) / 100) : '');
  };

  const submit = (side: Side) => {
    if (!last) return;
    act((s, now) =>
      placeOrder(
        s,
        {
          symbol,
          side,
          type,
          notional,
          price: type === 'limit' ? +price : undefined,
          leverage: lev,
          reduceOnly: reduce,
          tp: tpsl && +tp > 0 ? +tp : undefined,
          sl: tpsl && +sl > 0 ? +sl : undefined,
        },
        last,
        now,
      ),
    ) && (setSize(''), setPct(0));
  };

  const estLiq = (side: Side) => {
    if (!notional || !px) return undefined;
    if (pos && pos.side === side) {
      const q = pos.qty + notional / px;
      return liqPrice({ side, entry: (pos.entry * pos.qty + notional) / q, leverage: pos.leverage });
    }
    return liqPrice({ side, entry: px, leverage: lev });
  };

  return (
    <div className={'order-panel panel' + (compact ? ' compact' : '')}>
      <div className="op-top">
        <span className="badge">격리</span>
        <button className="badge lev" onClick={() => setLevOpen(true)}>
          {lev}x ▾
        </button>
        <span className="muted op-nofee">수수료 0%</span>
      </div>
      <div className="tabs small">
        <button className={type === 'market' ? 'active' : ''} onClick={() => setType('market')}>
          시장가
        </button>
        <button className={type === 'limit' ? 'active' : ''} onClick={() => setType('limit')}>
          지정가
        </button>
      </div>
      <div className="op-row muted">
        <span>사용 가능</span>
        <span>
          <b className="fg">{fmtUsd(acc.available)}</b> USDT
        </span>
      </div>
      {type === 'limit' && (
        <label className="field">
          <span>가격</span>
          <input inputMode="decimal" value={price} placeholder={fmtPrice(last, prec)} onChange={(e) => setPrice(e.target.value)} />
          <button className="field-suffix" onClick={() => last && setPrice(last.toFixed(prec))}>
            최근가
          </button>
        </label>
      )}
      <label className="field">
        <span>수량</span>
        <input
          inputMode="decimal"
          value={size}
          placeholder={`최소 ${MIN_NOTIONAL}`}
          onChange={(e) => {
            setSize(e.target.value);
            setPct(maxAny ? Math.min(100, Math.round(((+e.target.value || 0) / maxAny) * 100)) : 0);
          }}
        />
        <span className="field-suffix static">USDT</span>
      </label>
      <div className="slider">
        <input type="range" min={0} max={100} step={1} value={pct} onChange={(e) => setByPct(+e.target.value)} />
        <div className="slider-marks">
          {[0, 25, 50, 75, 100].map((p) => (
            <button key={p} onClick={() => setByPct(p)} className={pct >= p ? 'on' : ''}>
              {p}%
            </button>
          ))}
        </div>
      </div>
      <div className="op-checks">
        <label>
          <input type="checkbox" checked={tpsl} onChange={(e) => setTpsl(e.target.checked)} /> TP/SL
        </label>
        <label>
          <input type="checkbox" checked={reduce} onChange={(e) => setReduce(e.target.checked)} /> Reduce-Only
        </label>
      </div>
      {tpsl && (
        <div className="tpsl-grid">
          <label className="field">
            <span>익절</span>
            <input inputMode="decimal" value={tp} onChange={(e) => setTp(e.target.value)} placeholder="TP 가격" />
          </label>
          <label className="field">
            <span>손절</span>
            <input inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value)} placeholder="SL 가격" />
          </label>
        </div>
      )}
      <div className="op-buttons">
        <div>
          <button className="btn-long" disabled={!last} onClick={() => submit('long')}>
            매수 / 롱
          </button>
          <div className="op-meta">
            <span>청산가</span>
            <span>{fmtPrice(estLiq('long'), prec)}</span>
          </div>
          <div className="op-meta">
            <span>최대</span>
            <span>{fmtCompact(maxBuy)}</span>
          </div>
        </div>
        <div>
          <button className="btn-short" disabled={!last} onClick={() => submit('short')}>
            매도 / 숏
          </button>
          <div className="op-meta">
            <span>청산가</span>
            <span>{fmtPrice(estLiq('short'), prec)}</span>
          </div>
          <div className="op-meta">
            <span>최대</span>
            <span>{fmtCompact(maxSell)}</span>
          </div>
        </div>
      </div>
      <div className="op-row muted">
        <span>필요 증거금</span>
        <span>{fmtUsd(margin)} USDT</span>
      </div>
      {!compact && <AccountBox />}
      {levOpen && <LeverageModal symbol={symbol} current={lev} onClose={() => setLevOpen(false)} />}
    </div>
  );
}

export function AccountBox() {
  const acc = useAccount();
  return (
    <div className="account-box">
      <div className="ab-title">계정</div>
      <div className="op-row">
        <span className="muted">총자산</span>
        <span>{fmtUsd(acc.equity)}</span>
      </div>
      <div className="op-row">
        <span className="muted">미실현 손익</span>
        <span className={pnlClass(acc.upnl)}>{fmtSigned(acc.upnl)}</span>
      </div>
      <div className="op-row">
        <span className="muted">포지션 증거금</span>
        <span>{fmtUsd(acc.posMargin)}</span>
      </div>
      <div className="op-row">
        <span className="muted">주문 증거금</span>
        <span>{fmtUsd(acc.orderMargin)}</span>
      </div>
      <div className="op-row">
        <span className="muted">부채</span>
        <span className={acc.debt > 0 ? 'down' : ''}>{fmtUsd(acc.debt)}</span>
      </div>
      <button className="btn-ghost full" onClick={() => go('wallet')}>
        지갑 · 보상 받기 →
      </button>
    </div>
  );
}

const LEV_MARKS = [1, 5, 10, 20, 25, 50, 75, 100, 125];

function LeverageModal({ symbol, current, onClose }: { symbol: string; current: number; onClose: () => void }) {
  const [v, setV] = useState(current);
  const cap = maxNotionalFor(v);
  return (
    <Modal title={`${symbol} 레버리지 조정`} onClose={onClose}>
      <div className="lev-value">
        <button onClick={() => setV(Math.max(1, v - 1))}>−</button>
        <b>{v}x</b>
        <button onClick={() => setV(Math.min(MAX_LEVERAGE, v + 1))}>+</button>
      </div>
      <input className="lev-range" type="range" min={1} max={MAX_LEVERAGE} value={v} onChange={(e) => setV(+e.target.value)} />
      <div className="lev-marks">
        {LEV_MARKS.map((m) => (
          <button key={m} className={v === m ? 'on' : ''} onClick={() => setV(m)}>
            {m}x
          </button>
        ))}
      </div>
      <p className="note">
        현재 레버리지에서 최대 포지션: <b>{cap === Infinity ? '무제한' : fmtUsd(cap, 0) + ' USDT'}</b>
      </p>
      <table className="bracket-table">
        <thead>
          <tr>
            <th>레버리지</th>
            <th>최대 포지션 (USDT)</th>
          </tr>
        </thead>
        <tbody>
          {LEVERAGE_BRACKETS.map((b, i) => (
            <tr key={b.maxLev} className={v <= b.maxLev && (i === 0 || v > LEVERAGE_BRACKETS[i - 1].maxLev) ? 'on' : ''}>
              <td>
                {i === 0 ? 1 : LEVERAGE_BRACKETS[i - 1].maxLev + 1}~{b.maxLev}x
              </td>
              <td>{b.maxNotional === Infinity ? '무제한' : b.maxNotional.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {v > 50 && <p className="warn-text">⚠️ 고배율은 아주 작은 가격 변동에도 청산될 수 있어요.</p>}
      <button
        className="btn-primary full"
        onClick={() => {
          if (act((s) => (setLeverage(s, symbol, v), true))) onClose();
        }}
      >
        확인
      </button>
    </Modal>
  );
}
