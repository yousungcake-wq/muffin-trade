import { CASINO_GAMES, go, hrefOf, useGame, useMarket, useNow } from '../ui';
import { GameThumb } from '../components/Thumbs';
import { MyBets } from '../components/Bets';
import { I } from '../components/Icons';
import { act } from '../engine/store';
import { canAttend, claimAttendance, isBankrupt } from '../engine/game';
import { DAILY_REWARD } from '../engine/config';
import { fmtDuration, nextDayStart } from '../lib/time';
import { fmtPrice, fmtUsd } from '../lib/format';

function Hero() {
  const now = useNow(1000);
  const s = useGame((g) => g);
  const attend = canAttend(s, now);
  const bankrupt = isBankrupt(s);
  return (
    <section className="hero">
      <div className="hero-text">
        <span className="hero-kicker">가상 USDT · 실제 돈은 오가지 않아요</span>
        <h1>
          카지노와 선물을
          <br />한 지갑으로.
        </h1>
        <p className="muted">RTP 99% 오리지널 게임 7종, 실시간 시세 무기한 선물과 바이너리. 매일 {DAILY_REWARD.toLocaleString()} USDT 출석 보상.</p>
        <div className="hero-cta">
          {attend ? (
            <button className="btn-accent" onClick={() => act((st, t) => claimAttendance(st, t))}>
              <I.Gift size={18} /> 출석 보상 {DAILY_REWARD.toLocaleString()} USDT 받기
            </button>
          ) : bankrupt && s.boxes > 0 ? (
            <button className="btn-accent" onClick={() => go('wallet')}>
              <I.Gift size={18} /> 랜덤박스 열기 ({s.boxes})
            </button>
          ) : (
            <button className="btn-accent" onClick={() => go('casino', 'dice')}>
              <I.Dice size={18} /> 바로 플레이
            </button>
          )}
          {!attend && <span className="muted small">다음 출석까지 {fmtDuration(nextDayStart(now) - now)}</span>}
        </div>
      </div>
      <div className="hero-stats">
        <div>
          <span className="muted">잔고</span>
          <b>{fmtUsd(s.balance)}</b>
        </div>
        <div>
          <span className="muted">총 베팅액</span>
          <b>{fmtUsd(s.stats.wagered, 0)}</b>
        </div>
        <div>
          <span className="muted">최고 배당</span>
          <b>{s.stats.bestMultiplier ? s.stats.bestMultiplier.toFixed(2) + '×' : '--'}</b>
        </div>
      </div>
    </section>
  );
}

function CryptoCard({ page, title, desc, symbol }: { page: 'futures' | 'binary'; title: string; desc: string; symbol: string }) {
  const t = useMarket((m) => m.tickers[symbol]);
  return (
    <a className="crypto-card" href={hrefOf(page)} onClick={(e) => (e.preventDefault(), go(page))}>
      <div className="cc-icon">{page === 'futures' ? <I.Candles size={22} /> : <I.Binary size={22} />}</div>
      <div className="cc-body">
        <b>{title}</b>
        <span className="muted">{desc}</span>
      </div>
      <div className="cc-price">
        <span className="muted">{symbol.replace('USDT', '/USDT')}</span>
        {t ? (
          <>
            <b>{fmtPrice(t.last, 1)}</b>
            <span className={t.changePct >= 0 ? 'up' : 'down'}>
              {t.changePct >= 0 ? '+' : ''}
              {t.changePct.toFixed(2)}%
            </span>
          </>
        ) : (
          <b className="muted">--</b>
        )}
      </div>
    </a>
  );
}

export function LobbyPage() {
  return (
    <div className="page-wide lobby">
      <Hero />
      <section>
        <div className="sec-head">
          <h2>
            <I.Star size={18} /> MuffinX Originals
          </h2>
          <span className="muted">하우스 엣지 1% · 공정성 검증 가능</span>
        </div>
        <div className="thumb-row">
          {CASINO_GAMES.map((g) => (
            <a key={g} className="thumb" href={hrefOf('casino', g)} onClick={(e) => (e.preventDefault(), go('casino', g))}>
              <GameThumb game={g} />
            </a>
          ))}
        </div>
      </section>
      <section>
        <div className="sec-head">
          <h2>
            <I.Chart size={18} /> 크립토
          </h2>
          <span className="muted">Aster 실시간 시세</span>
        </div>
        <div className="crypto-row">
          <CryptoCard page="futures" symbol="BTCUSDT" title="무기한 선물" desc="최대 125배 · 수수료 없음 · 정확한 청산" />
          <CryptoCard page="binary" symbol="ETHUSDT" title="바이너리" desc="1분~1시간 상승/하락 예측 · 1.95배" />
        </div>
      </section>
      <MyBets limit={10} />
    </div>
  );
}
