import { floats, sha256 } from './fair';
import * as R from './games';

export type VerifyGame = 'dice' | 'limbo' | 'crash' | 'mines' | 'plinko' | 'keno' | 'hilo';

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
    case 'hilo':
      result = `카드 순서 ${fs
        .slice(0, 12)
        .map((f) => {
          const c = R.hiloCard(f);
          return R.RANK_LABEL[c.rank] + '♠♥♦♣'[c.suit];
        })
        .join(' ')}`;
      break;
  }
  return { hash, result, floats: fs.slice(0, 4) };
}
