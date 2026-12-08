import { go, hrefOf, useCasinoGames } from '../ui';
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
  return (
    <div className="page-wide lobby">
      <PageHead title="카지노" sub={`MuffinX Originals ${games.length}종 · RTP 98–99%`} />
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
