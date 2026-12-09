import { useEffect, useRef, useState } from 'react';
import { BetPanel, ProfitField, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { cashoutViper, rollViper, startViper } from '../play';
import { VIPER, VIPER_LEVELS, VIPER_TILES, viperBoard, viperMultiplier, type ViperLevel } from '../games';
import { hold } from '../reveal';
import { game } from '../../engine/store';
import { useGame } from '../../ui';
import { fmtUsd } from '../../lib/format';
import { sfx } from '../../fx/sound';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtX = (m: number) => (m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + '×';
const LV_KEY = 'muffin-trade:viper:lv';
const T_KEY = 'muffin-trade:viper:t';

/** 4×4 테두리 12칸: 왼쪽 위에서 시계 방향 */
const CELLS: [number, number][] = [
  [0, 0], [0, 1], [0, 2], [0, 3],
  [1, 3], [2, 3], [3, 3],
  [3, 2], [3, 1], [3, 0],
  [2, 0], [1, 0],
];

interface Ended {
  level: ViperLevel;
  dead: boolean;
  payout: number;
  mult: number;
  rolls: number;
}

export function ViperGame() {
  const [amount, amountText, setAmount] = useBetAmount('viper');
  const [level, setLevelRaw] = useState<ViperLevel>(() => (localStorage.getItem(LV_KEY) as ViperLevel) || 'medium');
  const active = useGame((g) => g.active.viper);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [pending, setPending] = useState(false);
  const [rolling, setRolling] = useState(false);
  // 화면에 보이는 말 위치 · 주사위 · 누적 배율 (애니메이션용, 엔진 상태와 분리)
  const [pos, setPos] = useState(0);
  const [dice, setDice] = useState<[number, number]>([3, 4]);
  // 주사위가 멈춘 뒤 합계 표시 (말이 다 움직일 때까지)
  const [sum, setSum] = useState<number | null>(null);
  const [tumbling, setTumbling] = useState(false);
  const [diceKey, setDiceKey] = useState(0);
  const [prod, setProd] = useState(1);
  const [bite, setBite] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ tile: number; key: number } | null>(null);
  const [trail, setTrail] = useState<number[]>([]);
  const [target, setTarget] = useState(() => Number(localStorage.getItem(T_KEY)) || 3);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const lv = active?.level ?? ended?.level ?? level;
  const board = viperBoard(lv);

  // 새로고침 뒤 진행 중 게임 복원
  useEffect(() => {
    if (active && !rolling) {
      setPos(active.pos);
      setProd(active.prod);
    }
  }, [active, rolling]);

  const reset = () => {
    setEnded(null);
    setPos(0);
    setProd(1);
    setBite(null);
    setTrail([]);
  };
  const setLevel = (l: ViperLevel) => {
    setLevelRaw(l);
    reset();
    localStorage.setItem(LV_KEY, l);
  };

  const start = async (amt: number) => {
    reset();
    setPending(true);
    const g = await startViper({ amount: amt, level });
    setPending(false);
    return !!g;
  };

  const roll = async () => {
    const g = game.get().active.viper;
    if (!g || rolling) return;
    const from = g.pos;
    setRolling(true);
    setBite(null);
    setDiceKey((k) => k + 1);
    sfx.drop();
    let release = () => {};
    const res = rollViper().then((r) => {
      if (r) release = hold(r.rec?.payout ?? 0, undefined, r.rec);
      return r;
    });
    // 주사위가 구르는 동안 무작위 눈을 보여 준다
    const spin = setInterval(() => setDice([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]), 60);
    setSum(null);
    setTumbling(true);
    const [r] = await Promise.all([res, sleep(650)]);
    setTumbling(false);
    clearInterval(spin);
    if (!r) {
      setTumbling(false);
      setRolling(false);
      return;
    }
    setDice(r.dice);
    sfx.thud();
    setSum(r.dice[0] + r.dice[1]);
    // 결과를 먼저 충분히 보여 준 뒤 말이 움직인다
    await sleep(650);
    // 말이 한 칸씩 이동
    const steps = r.dice[0] + r.dice[1];
    const path: number[] = [];
    for (let i = 1; i <= steps; i++) {
      const p = (from + i) % VIPER_TILES;
      path.push(p);
      if (!alive.current) break;
      setPos(p);
      setTrail(path.slice(-4));
      sfx.tick(i % 6);
      await sleep(i === steps ? 160 : 130);
    }
    setTrail([]);
    if (r.dead) {
      setBite(r.pos);
      sfx.boom();
    } else {
      setProd(r.prod);
      setFlash({ tile: r.pos, key: Date.now() });
      sfx.step(Math.min(12, Math.round(Math.log2(Math.max(1, r.prod)) * 2)));
    }
    release();
    if (!alive.current) return r;
    setRolling(false);
    if (r.rec) setEnded({ level: g.level, dead: r.dead, payout: r.rec.payout, mult: r.rec.multiplier, rolls: g.rolls + 1 });
    return r;
  };

  const cashout = async () => {
    const g = game.get().active.viper;
    if (!g || rolling) return;
    const r = await cashoutViper();
    if (r) setEnded({ level: g.level, dead: false, payout: r.rec.payout, mult: r.rec.multiplier, rolls: g.rolls });
    return r?.rec;
  };

  const onAutoBet = async (amt: number) => {
    localStorage.setItem(T_KEY, String(target));
    if (!(await start(amt))) return undefined;
    for (let i = 0; i < target; i++) {
      await sleep(80);
      const r = await roll();
      if (!r) return undefined;
      if (r.rec) return r.rec;
    }
    return cashout();
  };

  const shownProd = active || rolling ? prod : ended ? (ended.dead ? 0 : prod) : 1;
  // 굴리는 동안은 말이 도착할 때까지 이전 배율을 보여 준다 (서버 결과가 먼저 보이지 않게)
  const curMult = viperMultiplier(rolling ? prod : active ? active.prod : 1);
  const canCash = !!active && active.rolls > 0 && !rolling;
  // 뱀을 밟으면 서버 상태에선 게임이 바로 끝나지만, 말이 도착할 때까지는 진행 중 화면을 유지한다
  const lastActive = useRef(active);
  if (active) lastActive.current = active;
  const view = active ?? (rolling ? lastActive.current : undefined);
  const snakes = board.filter((x) => x === 0).length;
  const targets = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: `${i + 1}번 굴린 뒤 캐시아웃` }));

  const levelSeg = (
    <div className="field">
      <span className="field-label">난이도</span>
      <div className="mini-seg full">
        {VIPER_LEVELS.map((l) => (
          <button key={l} className={l === level ? 'on' : ''} disabled={!!view} onClick={() => setLevel(l)}>
            {VIPER[l].label}
          </button>
        ))}
      </div>
    </div>
  );

  const rollBtn = (
    <button className="btn-bet" disabled={rolling} onClick={roll}>
      굴리기
      <small>뱀 {snakes}/12칸</small>
    </button>
  );
  const cashBtn = view && (
    <button className="btn-cash" disabled={!canCash} onClick={cashout}>
      캐시아웃
      <small>{view.rolls > 0 ? `${fmtUsd(view.amount * curMult)} USDT` : '한 번 이상 굴리세요'}</small>
    </button>
  );

  const action = view ? (
    <>
      <ProfitField amount={view.amount} multiplier={curMult} />
      <div className="chicken-btns">
        {rollBtn}
        {cashBtn}
      </div>
    </>
  ) : (
    <button className="btn-bet" disabled={pending} onClick={() => start(amount)}>
      베팅
    </button>
  );
  const bar = view ? (
    <div className="chicken-btns row">
      {cashBtn}
      {rollBtn}
    </div>
  ) : undefined;

  return (
    <GameLayout
      game="viper"
      panel={
        <BetPanel game="viper" amount={amount} amountText={amountText} setAmount={setAmount} locked={!!view} action={action} bar={bar} onBet={onAutoBet} autoGap={500}>
          {levelSeg}
          {!view && <SelectField label="자동 베팅" value={target} options={targets} onChange={setTarget} />}
        </BetPanel>
      }
      stage={
        <div className="stage viper-stage">
          <RecentStrip game="viper" />
          <div className={'vp-board' + (bite !== null ? ' bitten' : '')}>
            {board.map((f, i) => {
              const [r, c] = CELLS[i];
              const snake = f === 0;
              const here = pos === i;
              return (
                <div
                  key={i}
                  className={
                    'vp-tile' +
                    (i === 0 ? ' start' : snake ? ' snake' : f > 1 ? ' up' : ' flat') +
                    (here ? ' here' : '') +
                    (trail.includes(i) ? ' trail' : '') +
                    (bite === i ? ' bite' : '')
                  }
                  style={{ gridRow: r + 1, gridColumn: c + 1, ['--heat' as string]: Math.min(1, (f - 1) / 4) }}
                >
                  {i === 0 ? <span className="vp-lab">START</span> : snake ? <SnakeArt bite={bite === i} /> : <span className="vp-lab">{fmtX(f)}</span>}
                  {flash?.tile === i && (
                    <span key={flash.key} className="vp-pop">
                      ×{f}
                    </span>
                  )}
                </div>
              );
            })}
            <div className="vp-center">
              <div className="vp-dice">
                <Die key={'a' + diceKey} n={dice[0]} roll={tumbling} />
                <Die key={'b' + diceKey} n={dice[1]} roll={tumbling} delay />
              </div>
              <div key={'s' + diceKey} className={'vp-sum' + (sum !== null ? ' on' : '')}>
                {sum !== null ? `${sum}칸 이동` : tumbling ? '굴리는 중…' : '\u00a0'}
              </div>
              <div className={'vp-mult' + (shownProd === 0 ? ' dead' : shownProd > 1 ? ' hot' : '')}>{shownProd === 0 ? '물렸다!' : fmtX(viperMultiplier(shownProd) || 0.99)}</div>
              <div className="vp-sub muted">{active ? `${active.rolls}번 굴림` : VIPER[lv].label}</div>
            </div>
            <Token pos={pos} dead={bite !== null} />
          </div>
          {ended && (
            <div className={'result-pop ' + (ended.payout > 0 ? 'win' : 'lose')} onClick={reset}>
              <b>{ended.payout > 0 ? ended.mult.toFixed(2) + '×' : '물렸어요!'}</b>
              <span>{ended.payout > 0 ? '+' + fmtUsd(ended.payout) + ' USDT' : `${ended.rolls}번째 굴림`}</span>
            </div>
          )}
          <div className="stage-note muted">주사위 두 개의 합만큼 시계 방향으로 이동 · 칸의 배율이 곱해져요 · 뱀 칸에 서면 끝</div>
        </div>
      }
      info={
        <p className="muted">
          12칸 보드는 6칸 무늬가 두 번 반복돼요. 주사위 두 개 합을 6으로 나눈 나머지는 모두 같은 확률(1/6)이라, 어느 칸에서 굴려도 다음 칸 배율의 평균은 1이에요. 그래서
          언제 캐시아웃해도 RTP 는 99%. 쉬움 1.2·1.1·1.3·1.4 / 보통 1.5·1.3·2.2 / 어려움 2·3 / 극한 5. 최대 100번까지 굴릴 수 있어요.
        </p>
      }
    />
  );
}

/** 말: 보드 칸 위치를 퍼센트로 계산해 부드럽게 이동 */
function Token({ pos, dead }: { pos: number; dead: boolean }) {
  const [r, c] = CELLS[pos];
  return (
    <div className={'vp-token' + (dead ? ' dead' : '')} style={{ left: `${c * 25 + 12.5}%`, top: `${r * 25 + 12.5}%` }}>
      <svg key={pos} viewBox="-20 -20 40 40">
        <ellipse cx="0" cy="14" rx="11" ry="3.5" fill="rgba(0,0,0,.35)" />
        <path d="M-9 10c0-9 4-17 9-17s9 8 9 17z" fill="#ffd257" stroke="#9a5b0d" strokeWidth="1.5" />
        <circle cy="-10" r="7" fill="#ffd257" stroke="#9a5b0d" strokeWidth="1.5" />
        <circle cx="-2.5" cy="-11" r="1.4" fill="#3a2410" />
        <circle cx="2.5" cy="-11" r="1.4" fill="#3a2410" />
      </svg>
    </div>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[25, 25], [50, 50], [75, 75]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

function Die({ n, roll, delay }: { n: number; roll: boolean; delay?: boolean }) {
  return (
    <div className={'vp-die' + (roll ? ' rolling' : ' landed') + (delay ? ' d2' : '')}>
      {PIPS[n].map(([x, y], i) => (
        <i key={i} style={{ left: x + '%', top: y + '%' }} />
      ))}
    </div>
  );
}

function SnakeArt({ bite }: { bite?: boolean }) {
  return (
    <svg viewBox="-24 -24 48 48" className={'vp-snake' + (bite ? ' bite' : '')}>
      <path d="M-16 14c0-8 10-6 12-12s-8-8-4-14c3-4 10-4 12 1" stroke="#2fd18b" strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M-16 14c0-8 10-6 12-12s-8-8-4-14c3-4 10-4 12 1" stroke="#0d5b4a" strokeWidth="2" fill="none" strokeLinecap="round" strokeDasharray="1 5" />
      <ellipse cx="6" cy="-11" rx="7" ry="5.5" fill="#2fd18b" />
      <circle cx="8" cy="-13" r="1.6" fill="#0b1b14" />
      <path d="M13-10l5 1-3 2 3 2-5-1" fill="#ff4d6d" />
    </svg>
  );
}
