import { useCasinoGames, go, hrefOf, useFavs, useGame, useMarket, useNow, type Page } from '../ui';
import { CryptoPoster, ThumbLink } from '../components/Thumbs';
import { GameCarousel } from '../components/Carousel';
import { MyBets } from '../components/Bets';
import { I } from '../components/Icons';
import { send } from '../engine/store';
import { canAttend, claimAttendance, canOpenBox, nextAttendAt } from '../engine/game';
import { DAILY_REWARD, INVITE_REWARD, INVITE_REWARD_ATTEND } from '../engine/config';
import { fmtDuration } from '../lib/time';
import { fmtPrice } from '../lib/format';
import { isNative, openExternal } from '../native';
import { RELEASES } from './Browser';
import { openRelicDraw } from '../relic/tab';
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
      <a className="promo promo-relic" href={hrefOf('relic')} onClick={(e) => (e.preventDefault(), openRelicDraw())}>
        <span className="promo-tag">Relic</span>
        <b className="promo-title">
          오늘의 유물
          <br />
          하루 20개 한정
        </b>
        <span className="btn-accent sm">보러 가기</span>
        <div className="promo-art">
          <I.Gem size={92} />
        </div>
      </a>
      <a className="promo promo-futures" href={hrefOf('futures')} onClick={(e) => (e.preventDefault(), go('futures'))}>
        <span className="promo-tag">선물</span>
        <b className="promo-title">
          최대 125배
          <br />
          정확한 청산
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
      <a className="promo promo-invite" href={hrefOf('invite')} onClick={(e) => (e.preventDefault(), go('invite'))}>
        <span className="promo-tag">친구 초대</span>
        <b className="promo-title">
          초대하면 {INVITE_REWARD} USDT
          <br />+ 보상 상자
        </b>
        <span className="promo-sub">친구가 출석 {INVITE_REWARD_ATTEND}번을 채우면 지급</span>
        <div className="promo-art">
          <I.User size={92} />
        </div>
      </a>
      {isNative ? (
        <a className="promo promo-app" href={hrefOf('browser')} onClick={(e) => (e.preventDefault(), go('browser'))}>
          <span className="promo-tag">브라우저</span>
          <b className="promo-title">
            영상 보면 보너스
            <br />
            하루 {WATCH_REWARD * WATCH_STEPS} USDT + 상자
          </b>
          <span className="btn-accent sm">보러 가기</span>
          <div className="promo-art">
            <I.Globe size={92} />
          </div>
        </a>
      ) : (
        <button className="promo promo-app" onClick={() => openExternal(RELEASES)}>
          <span className="promo-tag">앱</span>
          <b className="promo-title">
            앱 설치하면 영상 보상
            <br />
            하루 {WATCH_REWARD * WATCH_STEPS} USDT + 랜덤박스
          </b>
          <span className="btn-accent sm">앱 받기</span>
          <div className="promo-art">
            <I.Globe size={92} />
          </div>
        </button>
      )}
    </section>
  );
}

export function CryptoCard({ page, title, desc, symbol }: { page: 'futures' | 'binary'; title: string; desc: string; symbol: string }) {
  const t = useMarket((m) => m.tickers[symbol]);
  return (
    <a className={'crypto-card cc-' + page} href={hrefOf(page)} onClick={(e) => (e.preventDefault(), go(page))}>
      <CryptoPoster kind={page} />
      <div className="cc-body">
        <span className="cc-kicker">MUFFINX CRYPTO</span>
        <b>{title}</b>
        <span className="cc-desc">{desc}</span>
        <div className="cc-price">
          <span>{symbol.replace('USDT', '/USDT')}</span>
          <b>{t ? fmtPrice(t.last, 1) : '--'}</b>
          {t && (
            <span className={t.changePct >= 0 ? 'up' : 'down'}>
              {t.changePct >= 0 ? '+' : ''}
              {t.changePct.toFixed(2)}%
            </span>
          )}
        </div>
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
  const favs = useFavs();
  return (
    <div className="page-wide lobby">
      <Promos />
      {favs.length > 0 && (
        <section>
          <SecHead icon={<I.Star size={18} />} title="즐겨찾기" sub={`${favs.length}개`} />
          <div className="thumb-row">
            {favs.map((g) => (
              <ThumbLink key={g} game={g} />
            ))}
          </div>
        </section>
      )}
      <section>
        <SecHead icon={<I.Dice size={18} />} title="카지노" sub="RTP 98–99% · 공정성 검증" more="games" />
        <GameCarousel games={games} />
      </section>
      <section>
        <SecHead icon={<I.Candles size={18} />} title="크립토" sub="Aster 실시간 시세" more="markets" />
        <div className="crypto-row">
          <CryptoCard page="futures" symbol="BTCUSDT" title="무기한 선물" desc="최대 125배 · 정확한 청산 · 종료 시 마진 피만" />
          <CryptoCard page="binary" symbol="ETHUSDT" title="바이너리" desc="15초~2분 상승/하락 예측 · 배당 1.95" />
        </div>
      </section>
      <MyBets limit={10} />
    </div>
  );
}
