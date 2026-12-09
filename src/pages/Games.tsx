import { go, hrefOf, useCasinoGames, useIsMobile } from '../ui';
import { CryptoCard } from './Lobby';
import { GAME_META } from '../casino/meta';
import { GameThumb } from '../components/Thumbs';
import { MyBets } from '../components/Bets';
import { I } from '../components/Icons';

/** 홈 위로 돌아가는 머리줄 */
export function PageHead({ title, sub, back = true }: { title: string; sub?: string; back?: boolean }) {
  return (
    <div className="page-head">
      {back && (
        <a className="ph-back" href="#/" onClick={(e) => (e.preventDefault(), go('lobby'))} aria-label="홈으로">
          <I.ChevronLeft size={20} />
        </a>
      )}
      <h1>{title}</h1>
      {sub && <span className="muted">{sub}</span>}
    </div>
  );
}

/** 카지노 전체보기 */
export function GamesPage() {
  const games = useCasinoGames();
  // 모바일에서는 하단 '게임' 탭의 첫 화면: 크립토까지 모든 게임을 한 곳에
  const mobile = useIsMobile();
  return (
    <div className="page-wide lobby">
      {mobile ? (
        <>
          <PageHead title="게임" sub="카지노 · 크립토" back={false} />
          <div className="crypto-row">
            <CryptoCard page="futures" symbol="BTCUSDT" title="무기한 선물" desc="최대 125배 · 수수료 없음 · 정확한 청산" />
            <CryptoCard page="binary" symbol="ETHUSDT" title="바이너리" desc="15초~2분 상승/하락 예측 · 배당 1.95" />
          </div>
          <h2 className="games-sub">카지노 · RTP 98–99%</h2>
        </>
      ) : (
        <PageHead title="카지노" sub={`MuffinX Originals ${games.length}종 · RTP 98–99%`} />
      )}
      <div className="games-grid">
        {games.map((g) => (
          <a key={g} className="game-tile" href={hrefOf('casino', g)} onClick={(e) => (e.preventDefault(), go('casino', g))}>
            <div className="thumb">
              <GameThumb game={g} />
            </div>
            <span className="gt-desc muted">{GAME_META[g].desc}</span>
          </a>
        ))}
      </div>
      <MyBets limit={10} />
    </div>
  );
}
