import { useState } from 'react';
import { go, selectSymbol, useMarket } from '../ui';
import { CryptoCard } from './Lobby';
import { PageHead } from './Games';
import { CoinIcon } from '../components/SymbolBar';
import { fmtCompact, fmtPrice } from '../lib/format';

/** 크립토 전체보기: 상품 2종 + 거래대금 상위 종목 */
export function MarketsPage() {
  const list = useMarket((m) => m.list);
  const tickers = useMarket((m) => m.tickers);
  const symbols = useMarket((m) => m.symbols);
  const [n, setN] = useState(20);
  const open = (s: string, page: 'futures' | 'binary') => {
    selectSymbol(s);
    go(page);
  };
  return (
    <div className="page-wide lobby">
      <PageHead title="크립토" sub="Aster 실시간 시세" />
      <div className="crypto-row">
        <CryptoCard page="futures" symbol="BTCUSDT" title="무기한 선물" desc="최대 125배 · 정확한 청산 · 종료 시 마진 피만" />
        <CryptoCard page="binary" symbol="ETHUSDT" title="바이너리" desc="15초~2분 상승/하락 예측 · 배당 1.95" />
      </div>
      <section className="card mk-card">
        <div className="sec-head">
          <h2>거래대금 상위</h2>
          <span className="muted">눌러서 바로 거래</span>
        </div>
        <div className="mk-list">
          {list.slice(0, n).map((s, i) => {
            const t = tickers[s];
            const prec = symbols[s]?.pricePrecision ?? 2;
            return (
              <div key={s} className="mk-row" onClick={() => open(s, 'futures')}>
                <span className="mk-rank muted">{i + 1}</span>
                <CoinIcon base={symbols[s]?.base ?? s.replace(/USDT$/, '')} size={24} />
                <span className="mk-sym">
                  <b>{symbols[s]?.base ?? s.replace(/USDT$/, '')}</b>
                  <small className="muted">{fmtCompact(t?.quoteVolume)}</small>
                </span>
                <span className="mk-price">
                  <b>{t ? fmtPrice(t.last, prec) : '--'}</b>
                  <small className={t && t.changePct >= 0 ? 'up' : 'down'}>
                    {t ? `${t.changePct >= 0 ? '+' : ''}${t.changePct.toFixed(2)}%` : ''}
                  </small>
                </span>
                <span className="mk-go">
                  <button className="pill sm" onClick={(e) => (e.stopPropagation(), open(s, 'futures'))}>
                    선물
                  </button>
                  <button className="pill sm" onClick={(e) => (e.stopPropagation(), open(s, 'binary'))}>
                    바이너리
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        {n < list.length && (
          <button className="link-btn mk-more" onClick={() => setN((x) => x + 30)}>
            더 보기
          </button>
        )}
      </section>
    </div>
  );
}
