import { floats, floatsAt, sha256 } from './fair';
import { playSlot, SPIN_FLOATS, SPIN_ROUNDS } from './slot';
import * as R from './games';
import { baccaratDeal } from './cards';

export type VerifyGame = 'dice' | 'limbo' | 'crash' | 'mines' | 'plinko' | 'keno' | 'hilo' | 'chicken' | 'moles' | 'flip' | 'viper' | 'balloon' | 'slot' | 'deadlock' | 'baccarat' | 'blackjack';

export interface VerifyOpts {
  mines: number;
  rows: number;
  risk: R.PlinkoRisk;
}

/** 시드로 결과를 다시 계산 (브라우저에서 직접 검증) */
export async function verify(game: VerifyGame, serverSeed: string, clientSeed: string, nonce: number, o: VerifyOpts) {
  const hash = await sha256(serverSeed);
  const fs = await floats(serverSeed, clientSeed, nonce, 24);
  let result: string;
  switch (game) {
    case 'dice':
      result = `롤 ${R.diceRoll(fs[0]).toFixed(2)}`;
      break;
    case 'limbo':
      result = `결과 ${R.limboResult(fs[0]).toFixed(2)}×`;
      break;
    case 'crash':
      result = `폭발 지점 ${R.crashPoint(fs[0]).toFixed(2)}×`;
      break;
    case 'mines':
      result = `지뢰 위치 (0~24, 왼쪽 위부터) ${R.minesLayout(fs, o.mines)
        .sort((a, b) => a - b)
        .join(', ')}`;
      break;
    case 'plinko': {
      const { path, bucket } = R.plinkoPath(fs, o.rows);
      result = `경로 ${path.map((d) => (d ? 'R' : 'L')).join('')} → 칸 ${bucket} (${R.plinkoTable(o.rows, o.risk)[bucket]}×)`;
      break;
    }
    case 'keno':
      result = `추첨 ${R.kenoDraw(fs).join(', ')}`;
      break;
    case 'baccarat': {
      const r = baccaratDeal(fs.slice(0, 6));
      const cs = (l: typeof r.player) => l.map((c) => R.RANK_LABEL[c.rank] + '♠♥♦♣'[c.suit]).join(' ');
      result = `플레이어 ${cs(r.player)} (${r.pt}) · 뱅커 ${cs(r.banker)} (${r.bt}) → ${r.winner === 'tie' ? '타이' : r.winner === 'player' ? '플레이어' : '뱅커'}`;
      break;
    }
    case 'blackjack':
      result = `카드 순서 (나 · 딜러 · 나 · 딜러 히든 · 그다음 받는 순서) ${fs
        .slice(0, 16)
        .map((f) => {
          const c = R.hiloCard(f);
          return R.RANK_LABEL[c.rank] + '♠♥♦♣'[c.suit];
        })
        .join(' ')}`;
      break;
    case 'hilo':
      result = `카드 순서 ${fs
        .slice(0, 12)
        .map((f) => {
          const c = R.hiloCard(f);
          return R.RANK_LABEL[c.rank] + '♠♥♦♣'[c.suit];
        })
        .join(' ')}`;
      break;
    case 'chicken':
      result =
        '사고 차선 ' +
        R.CHICKEN_LEVELS.map((l) => {
          const d = R.chickenDeath(fs, l);
          return `${R.CHICKEN[l].label} ${d >= R.CHICKEN[l].lanes ? '없음' : d + 1 + '번째'}`;
        }).join(' · ');
      break;
    case 'moles':
      result = `두더지 위치 (1~9, 왼쪽 위부터) ${R.molesLayout(fs, Math.min(8, Math.max(1, o.mines)))
        .map((x) => x + 1)
        .sort((a, b) => a - b)
        .join(', ')}`;
      break;
    case 'viper': {
      const all = await floats(serverSeed, clientSeed, nonce, R.VIPER_ROLLS * 2);
      const d = Array.from({ length: 12 }, (_, i) => R.viperDice(all, i));
      result =
        `주사위 ${d.map(([a, b]) => `${a}+${b}`).join(' ')} … · ` +
        R.VIPER_LEVELS.map((l) => {
          const w = R.viperWalk(l, d.flat(), d.length);
          const n = w.dead ? w.path.length : d.length;
          return `${R.VIPER[l].label} ${w.dead ? n + '번째 굴림에 뱀' : n + '번 생존'}`;
        }).join(' · ');
      break;
    }
    case 'deadlock': {
      const all = await floats(serverSeed, clientSeed, nonce, R.DL_ROUNDS * 2);
      result =
        '탄창 (판마다 공포탄 수 · 실탄 위치) ' +
        Array.from({ length: 8 }, (_, r) => {
          const c = R.dlChamber(all, r);
          return `${r + 1}판 ${c.blanks}발 · ${c.live + 1}번째`;
        }).join(' / ') +
        ' …';
      break;
    }
    case 'balloon':
      result =
        '터지는 펌프 ' +
        R.BALLOON_LEVELS.map((l) => {
          const p = R.balloonPop(fs, l);
          return `${R.BALLOON[l].label} ${p >= R.balloonMax(l) ? '없음' : p + 1 + '번째'}`;
        }).join(' · ');
      break;
    case 'slot': {
      const run = (buy: boolean) => playSlot(buy, (j) => floatsAt(serverSeed, clientSeed, nonce, j * SPIN_ROUNDS, SPIN_FLOATS));
      const [a, b] = await Promise.all([run(false), run(true)]);
      const fmt = (r: Awaited<ReturnType<typeof run>>) => `${r.win.toFixed(2)}×${r.free.length ? ` (프리스핀 ${r.free.length}회)` : ''}`;
      result = `일반 스핀 ${fmt(a)} · 보너스 구매였다면 ${fmt(b)} (구매 비용 100× 기준)`;
      break;
    }
    case 'flip':
      result = `동전 순서 ${fs
        .slice(0, R.FLIP_MAX)
        .map((f) => (R.flipCoin(f) ? '뒤' : '앞'))
        .join(' ')}`;
      break;
  }
  return { hash, result, floats: fs.slice(0, 4) };
}
