import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { lastTrade } from '../market/feed';
import { fmtCompact, fmtPrice } from '../lib/format';
import { selectSymbol, ui, useMarket, useUi } from '../ui';
import { Modal } from './Common';

export function usePrec(symbol: string) {
  return useMarket((m) => m.symbols[symbol]?.pricePrecision ?? 2);
}

export function SymbolBar() {
  const symbol = useUi((u) => u.symbol);
  const prec = usePrec(symbol);
  const t = useMarket((m) => m.tickers[symbol]);
  const mark = useMarket((m) => m.marks[symbol]);
  const base = useMarket((m) => m.symbols[symbol]?.base ?? symbol.replace(/USDT$/, ''));
  const lt = useStore(lastTrade, (x) => (x?.symbol === symbol ? x : null));
  const last = lt?.price ?? t?.last;
  const open = useUi((u) => u.pickerOpen);
  return (
    <div className="symbolbar">
      <button className="sym-btn" onClick={() => ui.set((u) => ({ ...u, pickerOpen: true }))}>
        <span className="coin-badge">{base.slice(0, 1)}</span>
        <span className="sym-name">
          {base}USDT <small>Perp</small>
        </span>
        <span className="caret">▾</span>
      </button>
      <div className={'sym-last ' + (lt ? (lt.up ? 'up' : 'down') : t && t.changePct >= 0 ? 'up' : 'down')}>{fmtPrice(last, prec)}</div>
      <div className="sym-stats">
        <div>
          <span className="muted">24h 변동</span>
          <span className={t && t.changePct >= 0 ? 'up' : 'down'}>
            {t ? (t.changePct >= 0 ? '+' : '') + t.changePct.toFixed(2) + '%' : '--'}
          </span>
        </div>
        <div>
          <span className="muted">마크 가격</span>
          <span>{fmtPrice(mark, prec)}</span>
        </div>
        <div className="hide-sm">
          <span className="muted">24h 고가</span>
          <span>{fmtPrice(t?.high, prec)}</span>
        </div>
        <div className="hide-sm">
          <span className="muted">24h 저가</span>
          <span>{fmtPrice(t?.low, prec)}</span>
        </div>
        <div className="hide-sm">
          <span className="muted">24h 거래대금</span>
          <span>{fmtCompact(t?.quoteVolume)}</span>
        </div>
      </div>
      {open && <SymbolPicker onClose={() => ui.set((u) => ({ ...u, pickerOpen: false }))} />}
    </div>
  );
}

const FAV_KEY = 'muffin-trade:favs';

function SymbolPicker({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'all' | 'fav'>('all');
  const [favs, setFavs] = useState<string[]>(() => JSON.parse(localStorage.getItem(FAV_KEY) || '["BTCUSDT","ETHUSDT"]'));
  const list = useMarket((m) => m.list);
  const tickers = useMarket((m) => m.tickers);
  const symbols = useMarket((m) => m.symbols);
  const shown = useMemo(() => {
    const qq = q.trim().toUpperCase();
    return list.filter((s) => (tab === 'fav' ? favs.includes(s) : true) && (!qq || s.includes(qq))).slice(0, 200);
  }, [list, q, tab, favs]);
  const toggle = (s: string) => {
    const next = favs.includes(s) ? favs.filter((x) => x !== s) : [...favs, s];
    setFavs(next);
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
  };
  return (
    <Modal title="마켓 선택" onClose={onClose}>
      <input className="input" autoFocus placeholder="코인 검색 (예: BTC)" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="tabs small">
        <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>
          전체 ({list.length})
        </button>
        <button className={tab === 'fav' ? 'active' : ''} onClick={() => setTab('fav')}>
          ★ 즐겨찾기
        </button>
      </div>
      <div className="picker-list">
        <div className="picker-row head muted">
          <span>심볼</span>
          <span>가격</span>
          <span>24h</span>
        </div>
        {shown.map((s) => {
          const t = tickers[s];
          return (
            <div key={s} className="picker-row" onClick={() => selectSymbol(s)}>
              <span>
                <button
                  className={'star' + (favs.includes(s) ? ' on' : '')}
                  onClick={(e) => (e.stopPropagation(), toggle(s))}
                  aria-label="즐겨찾기"
                >
                  ★
                </button>
                {s.replace(/USDT$/, '')}
                <small className="muted">/USDT</small>
              </span>
              <span>{fmtPrice(t?.last, symbols[s]?.pricePrecision ?? 2)}</span>
              <span className={t && t.changePct >= 0 ? 'up' : 'down'}>{t ? (t.changePct >= 0 ? '+' : '') + t.changePct.toFixed(2) + '%' : '--'}</span>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
