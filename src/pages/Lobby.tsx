import { useCasinoGames, go, hrefOf, useGame, useMarket, useNow, type Page } from '../ui';
import { GameThumb } from '../components/Thumbs';
import { MyBets } from '../components/Bets';
import { I } from '../components/Icons';
import { send } from '../engine/store';
import { canAttend, claimAttendance, canOpenBox, nextAttendAt } from '../engine/game';
import { DAILY_REWARD } from '../engine/config';
import { fmtDuration } from '../lib/time';
import { fmtPrice } from '../lib/format';
import { isNative, openExternal } from '../native';
import { RELEASES } from './Browser';
import { WATCH_REWARD, WATCH_STEPS } from '../engine/game';

/** 상단 프로모션 배너 3장 */
function Promos() {
  const now = useNow(1000);
  const s = useGame((g) => g);
  const btc = useMarket((m) => m.tickers.BTCUSDT);
  const attend = canAttend(s, now);
  const box = !attend && canOpenBox(s, now);
  return (
    <section className="promos">
      <div className="promo promo-bonus">
        <span className="promo-tag">데일리</span>
        <b className="promo-title">
          {box ? '보너스 박스' : '데일리 보너스'}
          <br />
          {box ? `${s.boxes}개 대기 중` : `${DAILY_REWARD.toLocaleString()} USDT · 물뿌리개 1 · 2G`}
        </b>
        {attend ? (
          <button className="btn-accent sm" onClick={() => send('claimAttendance', undefined, { local: claimAttendance })}>
            <I.Gift size={16} /> 받기
          </button>
        ) : box ? (
          <button className="btn-accent sm" onClick={() => go('wallet')}>
            <I.Gift size={16} /> 열기
          </button>
        ) : (
          <span className="promo-sub">
            <I.Clock size={14} /> {fmtDuration(nextAttendAt(now) - now)}
          </span>
        )}
        <div className="promo-art">
          <I.Gift size={92} />
        </div>
      </div>
      <a className="promo promo-crash" href={hrefOf('casino', 'crash')} onClick={(e) => (e.preventDefault(), go('casino', 'crash'))}>
        <span className="promo-tag">Originals</span>
        <b className="promo-title">
          Crash
          <br />
          터지기 전에 내려요
        </b>
        <span className="btn-accent sm">플레이</span>
        <div className="promo-art">
          <I.Rocket size={92} />
        </div>
      </a>
      <a className="promo promo-futures" href={hrefOf('futures')} onClick={(e) => (e.preventDefault(), go('futures'))}>
        <span className="promo-tag">선물</span>
        <b className="promo-title">
          최대 125배
          <br />
          수수료 0%
        </b>
        <span className="promo-sub">
          BTC {btc ? fmtPrice(btc.last, 1) : '--'}{' '}
          {btc && (
            <span className={btc.changePct >= 0 ? 'up' : 'down'}>
              {btc.changePct >= 0 ? '+' : ''}
              {btc.changePct.toFixed(2)}%
            </span>
          )}
        </span>
        <div className="promo-art">
          <I.Candles size={92} />
        </div>
      </a>
    </section>
  );
}

export function CryptoCard({ page, title, desc, symbol }: { page: 'futures' | 'binary'; title: string; desc: string; symbol: string }) {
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

/** 섹션 머리: 제목 + 오른쪽 '전체보기 ›' */
export function SecHead({ icon, title, sub, more }: { icon: JSX.Element; title: string; sub?: string; more?: Page }) {
  return (
    <div className="sec-head">
      <h2>
        {icon} {title}
        {sub && <span className="muted sec-sub">{sub}</span>}
      </h2>
      {more && (
        <a className="sec-more" href={hrefOf(more)} onClick={(e) => (e.preventDefault(), go(more))}>
          전체보기 <I.ChevronRight size={14} />
        </a>
      )}
    </div>
  );
}

export function LobbyPage() {
  const games = useCasinoGames();
  return (
    <div className="page-wide lobby">
      <Promos />
      <div className={'lobby-strip' + (isNative ? ' one' : '')}>
        <a className="strip-card relic" href={hrefOf('relic')} onClick={(e) => (e.preventDefault(), go('relic'))}>
          <span className="sc-ic">
            <I.Gem size={22} />
          </span>
          <span className="sc-body">
            <b>Relic · 오늘의 유물</b>
            <small>하루 20개 한정 · 도감을 채워 보세요</small>
          </span>
          <I.ChevronRight size={18} />
        </a>
        {!isNative && (
          <button className="strip-card install" onClick={() => openExternal(RELEASES)}>
            <span className="sc-ic">
              <I.Gift size={22} />
            </span>
            <span className="sc-body">
              <b>앱 설치하고 영상 보면 보상</b>
              <small>
                하루 {WATCH_REWARD * WATCH_STEPS} USDT + 1시간 시청 랜덤박스
              </small>
            </span>
            <span className="btn-accent sm">앱 받기</span>
          </button>
        )}
      </div>
      <section>
        <SecHead icon={<I.Dice size={18} />} title="카지노" sub="RTP 98–99% · 공정성 검증" more="games" />
        <div className="thumb-row">
          {games.slice(0, 7).map((g) => (
            <a key={g} className="thumb" href={hrefOf('casino', g)} onClick={(e) => (e.preventDefault(), go('casino', g))}>
              <GameThumb game={g} />
            </a>
          ))}
        </div>
      </section>
      <section>
        <SecHead icon={<I.Candles size={18} />} title="크립토" sub="Aster 실시간 시세" more="markets" />
        <div className="crypto-row">
          <CryptoCard page="futures" symbol="BTCUSDT" title="무기한 선물" desc="최대 125배 · 수수료 없음 · 정확한 청산" />
          <CryptoCard page="binary" symbol="ETHUSDT" title="바이너리" desc="1분~1시간 상승/하락 예측 · 1.97배" />
        </div>
      </section>
      <MyBets limit={10} />
    </div>
  );
}
