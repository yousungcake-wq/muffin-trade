import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BetPanel, SelectField, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playSlot } from '../play';
import { BOMB, FS_RETRIGGER, MAX_WIN, PAYS, SCATTER, SCATTER_PAY, SLOT_COLS, SLOT_ROWS, SLOT_RTP, fallMap, type Cell, type SlotSpin } from '../slot';
import { hold } from '../reveal';
import { fmtUsd } from '../../lib/format';
import { sfx } from '../../fx/sound';
import { SLOT_THEMES, themeIndex } from './slotThemes';

const TURBO_KEY = 'muffin-trade:slot:turbo';

interface Tile {
  id: number;
  c: Cell;
  /** 위에서 몇 칸 떨어져 들어오는지 (새 칸) */
  drop: number;
  /** 등장 지연 (ms) */
  delay: number;
}
interface Banner {
  key: number;
  kind: 'fs' | 'retrigger' | 'mult' | 'total' | 'end';
  big: string;
  small?: string;
}

let nextId = 1;

/** 대기 화면 판: 그림이 고루 섞이고 스캐터 2개 · 배율 폭탄 2개 */
const IDLE: Cell[] = (() => {
  let x = 7;
  const r = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const g: Cell[] = Array.from({ length: SLOT_COLS * SLOT_ROWS }, () => ({ s: Math.floor(r() * 8) }));
  g[7] = { s: SCATTER };
  g[22] = { s: SCATTER };
  g[13] = { s: BOMB, m: 10 };
  g[26] = { s: BOMB, m: 100 };
  return g;
})();
const fmtX = (m: number) => (m >= 1000 ? Math.round(m).toLocaleString() : m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + '×';

function freshTiles(grid: Cell[], stagger: number): Tile[] {
  return grid.map((c, i) => {
    const col = Math.floor(i / SLOT_ROWS);
    const row = i % SLOT_ROWS;
    return { id: nextId++, c, drop: SLOT_ROWS + 1, delay: col * stagger + (SLOT_ROWS - 1 - row) * stagger * 0.15 };
  });
}

export function SlotGame() {
  const [amount, amountText, setAmount] = useBetAmount('slot');
  const [tiles, setTiles] = useState<Tile[]>(() => freshTiles(IDLE, 0));
  const [exploding, setExploding] = useState<Set<number>>(new Set());
  const [glow, setGlow] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [falling, setFalling] = useState(false);
  const [win, setWin] = useState(0);
  const [winKey, setWinKey] = useState(0);
  const [stepText, setStepText] = useState<string | null>(null);
  const [fs, setFs] = useState<{ left: number; total: number; played: number } | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [turbo, setTurboRaw] = useState(() => localStorage.getItem(TURBO_KEY) === '1');
  const [ti, setTi] = useState(() => themeIndex());
  const T = SLOT_THEMES[ti];
  const spd = useRef(1);
  const alive = useRef(true);
  const releaseRef = useRef<() => void>(() => {});
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      releaseRef.current();
    };
  }, []);
  const setTurbo = (v: boolean) => {
    setTurboRaw(v);
    localStorage.setItem(TURBO_KEY, v ? '1' : '0');
  };

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms * spd.current));
  const showBanner = async (b: Omit<Banner, 'key'>, ms: number) => {
    setBanner({ ...b, key: Date.now() });
    await wait(ms);
    if (alive.current) setBanner(null);
  };

  /** 스핀 하나를 화면에 재생. base = 이 스핀 전까지의 누적 당첨 (베팅 배수) */
  const animateSpin = async (s: SlotSpin, amt: number, base: number, mode: 'base' | 'free', totalBefore: number) => {
    const stagger = 55;
    setFalling(true);
    await wait(120);
    setFalling(false);
    setTiles(freshTiles(s.steps[0].grid, stagger));
    sfx.drop();
    await wait(380 + SLOT_COLS * stagger);
    // 스캐터가 떨어지면 째깍
    const sc0 = s.steps[0].grid.filter((c) => c.s === SCATTER).length;
    if (sc0 >= 3) sfx.tick(sc0);
    let acc = 0;
    for (let i = 0; i < s.steps.length; i++) {
      const st = s.steps[i];
      if (!st.wins.length) break;
      if (!alive.current) return;
      const cells = new Set(st.wins.flatMap((w) => w.cells));
      setGlow(cells);
      setStepText(st.wins.map((w) => `${T.names[w.s]} ×${w.n} ${fmtX(w.pay)}`).join(' · '));
      sfx.ping(i * 2 + 3, 0.16);
      await wait(320);
      setGlow(new Set());
      setExploding(cells);
      sfx.crack(Math.min(2, i));
      acc += st.pay;
      setWin(base + acc);
      setWinKey((k) => k + 1);
      await wait(260);
      setExploding(new Set());
      // 텀블: 남은 칸은 아래로, 새 칸은 위에서
      const next = s.steps[i + 1];
      const map = fallMap(st);
      setTiles((prev) => {
        const out: Tile[] = [];
        for (let col = 0; col < SLOT_COLS; col++) {
          const fresh = map.slice(col * SLOT_ROWS, col * SLOT_ROWS + SLOT_ROWS).filter((x) => x < 0).length;
          for (let r = 0; r < SLOT_ROWS; r++) {
            const idx = col * SLOT_ROWS + r;
            const from = map[idx];
            if (from >= 0) out[idx] = { ...prev[from], c: next.grid[idx], drop: 0, delay: 0 };
            else out[idx] = { id: nextId++, c: next.grid[idx], drop: fresh, delay: col * 25 };
          }
        }
        return out;
      });
      sfx.drop();
      await wait(380);
    }
    setStepText(null);
    // 배율 폭탄
    if (s.pay > 0 && s.bombs > 0) {
      const bombCells = new Set(s.steps[s.steps.length - 1].grid.flatMap((c, i) => (c.s === BOMB ? [i] : [])));
      setGlow(bombCells);
      sfx.chaching();
      if (mode === 'base') {
        await showBanner({ kind: 'mult', big: `×${s.bombs}`, small: `${fmtX(s.pay)} → ${fmtX(s.pay * s.bombs)}` }, 900);
      } else {
        await showBanner({ kind: 'total', big: `TOTAL ×${s.total}`, small: totalBefore ? `×${totalBefore} + ${s.bombs}` : `배율 ×${s.bombs} 적립` }, 900);
      }
      setGlow(new Set());
      sfx.win(3, 2);
    }
    if (s.win > 0) {
      setWin(base + s.win);
      setWinKey((k) => k + 1);
      if (s.bombs === 0 || s.pay === 0) sfx.win(s.win >= 5 ? 2 : 1);
    }
    if (s.scatterPay) {
      await wait(150);
    }
    void amt;
  };

  const run = async (amt: number) => {
    if (busy) return undefined;
    setBusy(true);
    setTi(themeIndex());
    spd.current = turbo ? 0.45 : 1;
    setWin(0);
    setFs(null);
    setStepText(null);
    const r = await playSlot({ amount: amt, buy: false });
    if (!r) {
      setBusy(false);
      return undefined;
    }
    // 애니메이션이 끝날 때까지 지급액을 숨겨 둔다
    const release = hold(r.rec.payout, 300_000, r.rec);
    releaseRef.current = release;
    const { res } = r;
    let total = 0;
    if (res.base) {
      await animateSpin(res.base, amt, 0, 'base', 0);
      total = res.base.win;
    }
    if (res.free.length && alive.current) {
      const sc = res.base?.scatters ?? 0;
      if (res.base) {
        const scCells = new Set(res.base.steps[res.base.steps.length - 1].grid.flatMap((c, i) => (c.s === SCATTER ? [i] : [])));
        setGlow(scCells);
        sfx.rise(6);
        await wait(700);
        setGlow(new Set());
      }
      sfx.fanfare(true);
      await showBanner({ kind: 'fs', big: 'FREE SPINS', small: `${T.scatter.name} ${sc}개 · 10회${res.base?.scatterPay ? ` · +${fmtX(res.base.scatterPay)}` : ''}` }, 1700);
      let left = 10;
      let tot = 0;
      setFs({ left, total: 0, played: 0 });
      for (let i = 0; i < res.free.length && alive.current; i++) {
        const s = res.free[i];
        left--;
        setFs({ left, total: tot, played: i + 1 });
        await animateSpin(s, amt, total, 'free', tot);
        tot = s.total ?? tot;
        total += s.win;
        if (s.award) {
          left += s.award;
          sfx.fanfare(false);
          await showBanner({ kind: 'retrigger', big: `+${FS_RETRIGGER} SPINS`, small: `${T.scatter.name} 3개` }, 1200);
        }
        setFs({ left, total: tot, played: i + 1 });
        await wait(s.win > 0 ? 380 : 200);
      }
      if (alive.current) {
        await showBanner({ kind: 'end', big: fmtX(res.win), small: `프리스핀 ${res.free.length}회 · ${fmtUsd(r.rec.payout)} USDT${res.capped ? ' · 최대 당첨' : ''}` }, 1800);
        setFs(null);
      }
    }
    setWin(res.win);
    release();
    releaseRef.current = () => {};
    if (alive.current) setBusy(false);
    return r.rec;
  };

  const cellAt = (i: number) => ({ col: Math.floor(i / SLOT_ROWS), row: i % SLOT_ROWS });

  return (
    <GameLayout
      game="slot"
      rtp={Math.round(SLOT_RTP * 1000) / 10}
      panel={
        <BetPanel
          game="slot"
          amount={amount}
          amountText={amountText}
          setAmount={setAmount}
          locked={busy}
          onBet={(amt) => run(amt)}
          autoGap={turbo ? 150 : 400}
          betLabel="스핀"
        >
          <SelectField
            label="속도"
            value={turbo ? 'turbo' : 'normal'}
            options={[
              { value: 'normal', label: '보통' },
              { value: 'turbo', label: '터보' },
            ]}
            onChange={(v) => setTurbo(v === 'turbo')}
          />
        </BetPanel>
      }
      stage={
        <div
          className={'stage slot-stage' + (fs ? ' free' : '')}
          onClick={() => busy && (spd.current = 0.12)}
          style={
            {
              '--sl-glow': T.glow,
              '--sl-b1': T.board[0],
              '--sl-b2': T.board[1],
              '--sl-title': `linear-gradient(90deg, ${T.titleGrad.join(', ')})`,
              '--orb1': T.orb[0],
              '--orb2': T.orb[1],
              '--orb3': T.orb[2],
            } as CSSProperties
          }
        >
          <RecentStrip game="slot" />
          <div className="sl-head">
            {fs ? (
              <>
                <span className="sl-chip fs">FREE SPINS · 남은 {fs.left}</span>
                <span className={'sl-chip total' + (fs.total ? ' on' : '')}>TOTAL ×{fs.total || 0}</span>
              </>
            ) : (
              <span className="sl-title-wrap">
                <span className="sl-title">{T.title}</span>
                <small>오늘의 테마 · {T.ko}</small>
              </span>
            )}
          </div>
          <div className={'sl-board' + (falling ? ' out' : '')}>
            {tiles.map((t, i) => {
              const { col, row } = cellAt(i);
              const sym = t.c.s;
              return (
                <div
                  key={t.id}
                  className={
                    'sl-cell s' +
                    sym +
                    (sym === SCATTER ? ' scatter' : sym === BOMB ? ' bomb' : '') +
                    (glow.has(i) ? ' glow' : '') +
                    (exploding.has(i) ? ' boom' : '') +
                    (t.drop ? ' drop' : '')
                  }
                  style={{
                    left: (col * 100) / SLOT_COLS + '%',
                    top: (row * 100) / SLOT_ROWS + '%',
                    ['--drop' as string]: t.drop,
                    animationDelay: t.delay + 'ms',
                  }}
                >
                  <div
                    className="sl-tile"
                    style={
                      sym === BOMB
                        ? undefined
                        : sym === SCATTER
                          ? { background: `radial-gradient(circle at 50% 40%, ${T.scatter.bg[0]}, ${T.scatter.bg[1]} 60%, ${T.scatter.bg[2]})` }
                          : { background: `linear-gradient(160deg, ${T.tiles[sym][0]}, ${T.tiles[sym][1]})` }
                    }
                  >
                    {sym === BOMB ? (
                      <span className={'sl-orb' + (t.c.m! >= 50 ? ' gold' : t.c.m! >= 10 ? ' hot' : '')}>×{t.c.m}</span>
                    ) : (
                      <svg viewBox="0 0 64 64" className="sl-svg" aria-label={sym === SCATTER ? T.scatter.name : T.names[sym]}>
                        {sym === SCATTER ? T.scatter.art : T.art[sym]}
                      </svg>
                    )}
                  </div>
                  {exploding.has(i) && (
                    <span className="sl-shards">
                      {[0, 1, 2, 3, 4, 5].map((k) => (
                        <i key={k} style={{ ['--a' as string]: k * 60 + 'deg' }} />
                      ))}
                    </span>
                  )}
                </div>
              );
            })}
            {banner && (
              <div key={banner.key} className={'sl-banner ' + banner.kind}>
                <b>{banner.big}</b>
                {banner.small && <span>{banner.small}</span>}
              </div>
            )}
          </div>
          <div className="sl-foot">
            <div className="sl-step">{stepText ?? (busy ? (spd.current < 0.2 ? '빨리 감기' : '탭하면 빨리 감기') : '같은 그림 8개 이상이면 당첨')}</div>
            <div key={winKey} className={'sl-win' + (win > 0 ? ' on' : '')}>
              <span>WIN</span>
              <b>{fmtUsd(win * amount)}</b>
              <small>{win > 0 ? fmtX(win) : ''}</small>
            </div>
          </div>
        </div>
      }
      info={
        <div className="muted sl-info">
          <p>
            오늘의 테마는 <b>{T.ko}</b> — {T.tag}. 테마는 매일 자정(KST)에 바뀌고, 배당과 확률은 모든 테마가 같아요.
          </p>
          <p>
            6×5 판 어디에든 같은 그림이 8개 이상이면 당첨. 당첨 그림은 터지고 위에서 새 그림이 떨어져 연쇄(텀블)가 이어져요. 배율 폭탄(×2~×500)은 그 스핀에 당첨이 있을 때
            모두 더해 곱해져요. {T.scatter.name} 4개 이상이면 프리스핀 10회 (4개 {SCATTER_PAY[4]}× · 5개 {SCATTER_PAY[5]}× · 6개 이상 {SCATTER_PAY[6]}×). 프리스핀에선 배율 폭탄이
            TOTAL 에 계속 쌓이고, {T.scatter.name} 3개면 +{FS_RETRIGGER}회. 최대 당첨 {MAX_WIN.toLocaleString()}×. RTP 약 {(SLOT_RTP * 100).toFixed(1)}% (시뮬레이션).
          </p>
          <table className="sl-pays">
            <thead>
              <tr>
                <th />
                <th>8–9</th>
                <th>10–11</th>
                <th>12+</th>
              </tr>
            </thead>
            <tbody>
              {PAYS.map((p, s) => (
                <tr key={s}>
                  <td className="sl-pay-sym">
                    <svg viewBox="0 0 64 64" width="22" height="22">
                      {T.art[s]}
                    </svg>
                    <span className="hide-sm">{T.names[s]}</span>
                  </td>
                  {p.map((x, k) => (
                    <td key={k}>{x}×</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      }
    />
  );
}
