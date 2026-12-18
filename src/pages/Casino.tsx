import { useUi, type CasinoGame } from '../ui';
import { DiceGame } from '../casino/ui/Dice';
import { LimboGame } from '../casino/ui/Limbo';
import { BoosterGame } from '../casino/ui/Booster';
import { GemsGame } from '../casino/ui/Gems';
import { DigGame } from '../casino/ui/Dig';
import { MinesGame } from '../casino/ui/Mines';
import { HiloGame } from '../casino/ui/Hilo';
import { PlinkoGame } from '../casino/ui/Plinko';
import { KenoGame } from '../casino/ui/Keno';
import { CrashGame } from '../casino/ui/Crash';
import { ChickenGame } from '../casino/ui/Chicken';
import { MolesGame } from '../casino/ui/Moles';
import { FlipGame } from '../casino/ui/Flip';
import { ViperGame } from '../casino/ui/Viper';
import { BalloonGame } from '../casino/ui/Balloon';
import { SlotGame } from '../casino/ui/Slot';
import { DeadlockGame } from '../casino/ui/Deadlock';
import { BlackjackGame } from '../casino/ui/Blackjack';
import { YachtGame } from '../casino/ui/Yacht';
import { MyBets } from '../components/Bets';

const GAMES: Record<CasinoGame, () => JSX.Element> = {
  dice: DiceGame,
  limbo: LimboGame,
  mines: MinesGame,
  hilo: HiloGame,
  plinko: PlinkoGame,
  keno: KenoGame,
  crash: CrashGame,
  chicken: ChickenGame,
  moles: MolesGame,
  flip: FlipGame,
  viper: ViperGame,
  balloon: BalloonGame,
  slot: SlotGame,
  deadlock: DeadlockGame,
  blackjack: BlackjackGame,
  yacht: YachtGame,
  booster: BoosterGame,
  gems: GemsGame,
  dig: DigGame,
};

export function CasinoPage() {
  const game = useUi((u) => u.game) ?? 'dice';
  const Game = GAMES[game];
  return (
    <div className="page-wide">
      <Game key={game} />
      <MyBets game={game} />
    </div>
  );
}
