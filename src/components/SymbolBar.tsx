import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { lastTrade } from '../market/feed';
import { fmtCompact, fmtPrice } from '../lib/format';
import { MAX_LEVERAGE } from '../engine/config';
import { selectSymbol, ui, useIsMobile, useMarket, useNow, useUi } from '../ui';
import { Modal, Seg, Term } from './Common';
import { I } from './Icons';

export function usePrec(symbol: string) {
  return useMarket((m) => m.symbols[symbol]?.pricePrecision ?? 2);
}

const FAV_KEY = 'muffin-trade:favs';
function readFavs(): string[] {
  try {
    return JSON.parse(localStorage.getItem(FAV_KEY) || '["BTCUSDT","ETHUSDT"]');
  } catch {
    return [];
  }
}

export function CoinIcon({ base, size = 24 }: { base: string; size?: number }) {
  return (
    <span className="coin" style={{ width: size, height: size, fontSize: size * 0.46 }}>
      {base.slice(0, 1)}
    </span>
  );
}

export function SymbolBar() {
  const symbol = useUi((u) => u.symbol);
  const prec = usePrec(symbol);
  const t = useMarket((m) => m.tickers[symbol]);
  const pr = useMarket((m) => m.premium[symbol]);
  const base = useMarket((m) => m.symbols[symbol]?.base ?? symbol.replace(/USDT$/, ''));
  const lt = useStore(lastTrade, (x) => (x?.symbol === symbol ? x : null));
  const open = useUi((u) => u.pickerOpen);
  const mobile = useIsMobile();
  const now = useNow(1000);
  const [favs, setFavs] = useState(readFavs);
  const fav = favs.includes(symbol);
  const toggleFav = () => {
    const next = fav ? favs.filter((x) => x !== symbol) : [...favs, symbol];
    setFavs(next);
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
  };
  const last = lt?.price ?? t?.last;
  const chg = t?.changePct;
  const chgCls = chg === undefined ? '' : chg >= 0 ? 'up' : 'down';
  const openPicker = () => ui.set((u) => ({ ...u, pickerOpen: true }));

  return (
    <div className="symbolbar panel">
      <button className="sym-main" onClick={openPicker}>
        {!mobile && <CoinIcon base={base} size={22} />}
        <span className="sym-col">
          <span className="sym-line">
            <span className="sym-name">{symbol}</span>
            <span className="chip">{MAX_LEVERAGE}x</span>
            <I.Caret className="muted" />
            {mobile && <span className={'sym-chg ' + chgCls}>{fmtPct(chg)}</span>}
          </span>
          {!mobile && (
            <span className="sym-sub">
              <span className={lt ? (lt.up ? 'up' : 'down') : chgCls}>{fmtPrice(last, prec)}</span>
              <span className={chgCls}>{fmtPct(chg)}</span>
            </span>
          )}
        </span>
      </button>
      {!mobile && (
        <div className="sym-stats">
          <div>
            <Term tip="청산과 미실현 손익 계산에 쓰는 가격">마크</Term>
            <span>{fmtPrice(pr?.mark, prec)}</span>
          </div>
          <div>
            <Term tip="여러 현물 거래소 가격의 가중 평균">인덱스</Term>
            <span>{fmtPrice(pr?.index, prec)}</span>
          </div>
          <div>
            <Term tip="실제 시장의 펀딩비입니다. Muffin Trade에서는 부과하지 않습니다.">펀딩비 (8h) / 남은시간</Term>
            <span>
              <span className={pr && pr.funding < 0 ? 'down' : 'gold'}>{pr ? (pr.funding * 100).toFixed(4) + '%' : '--'}</span> /{' '}
              {pr ? fmtClock(pr.nextFunding - now) : '--'}
            </span>
          </div>
          <div>
            <Term tip="최근 24시간 거래대금">24시간 거래량 (USDT)</Term>
            <span>{t ? t.quoteVolume.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '--'}</span>
          </div>
          <div>
            <Term tip="최근 24시간 최고가 / 최저가">24시간 고가 / 저가</Term>
            <span>
              {fmtPrice(t?.high, prec)} / {fmtPrice(t?.low, prec)}
            </span>
          </div>
        </div>
      )}
      <div className="sym-actions">
        <button className={'icon-btn' + (fav ? ' gold' : '')} onClick={toggleFav} aria-label="좋아하는 시장">
          <I.Star size={18} fill={fav ? 'currentColor' : 'none'} />
        </button>
      </div>
      {open && <SymbolPicker favs={favs} onClose={() => ui.set((u) => ({ ...u, pickerOpen: false }))} />}
    </div>
  );
}

function fmtPct(n: number | undefined) {
  return n === undefined ? '--' : (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
}
function fmtClock(ms: number) {
  if (!(ms > 0)) return '00:00:00';
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((x) => String(x).padStart(2, '0')).join(':');
}

function SymbolPicker({ onClose, favs }: { onClose: () => void; favs: string[] }) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'all' | 'fav'>('all');
  const list = useMarket((m) => m.list);
  const tickers = useMarket((m) => m.tickers);
  const symbols = useMarket((m) => m.symbols);
  const shown = useMemo(() => {
    const qq = q.trim().toUpperCase();
    return list.filter((s) => (tab === 'fav' ? favs.includes(s) : true) && (!qq || s.includes(qq))).slice(0, 200);
  }, [list, q, tab, favs]);
  return (
    <Modal title="시장 선택" onClose={onClose} wide>
      <label className="search">
        <I.Search size={16} />
        <input autoFocus placeholder="검색" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <Seg
        className="seg-inline"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'all', label: '전체 시장' },
          { value: 'fav', label: '좋아하는 시장' },
        ]}
      />
      <div className="picker">
        <div className="picker-row head">
          <span>심볼</span>
          <span>마지막 가격</span>
          <span>24시간 변동</span>
          <span className="hide-sm">거래량</span>
        </div>
        {shown.map((s) => {
          const t = tickers[s];
          return (
            <button key={s} className="picker-row" onClick={() => selectSymbol(s)}>
              <span className="pr-sym">
                <CoinIcon base={symbols[s]?.base ?? s} size={20} />
                {s}
              </span>
              <span>{fmtPrice(t?.last, symbols[s]?.pricePrecision ?? 2)}</span>
              <span className={t && t.changePct >= 0 ? 'up' : 'down'}>{fmtPct(t?.changePct)}</span>
              <span className="hide-sm muted">{fmtCompact(t?.quoteVolume)}</span>
            </button>
          );
        })}
        {shown.length === 0 && <div className="muted pad">결과 없음</div>}
      </div>
    </Modal>
  );
}
