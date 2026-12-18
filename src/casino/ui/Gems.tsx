/**
 * Gems: 보석 5개가 하나씩 떨어지고, 같은 색끼리 묶여 족보가 된다.
 * 결과는 서버가 정하고, 화면은 떨어지는 연출이 끝난 뒤에 잔고 · 결과를 공개한다.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BetPanel, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playGems } from '../play';
import { hold } from '../reveal';
import { GEM_COUNT, GEM_HAND_LABEL, GEM_HANDS, GEM_NAME, GEM_PAY, gemMatched, type GemHand } from '../trio';
import { GemArt, GEM_HEX } from './trioArt';
import { sfx, tone } from '../../fx/sound';
import { popText, sparks, vibrate } from '../../fx/fx';

const FAST_KEY = 'muffin-trade:gems:fast';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 족보 예시 (색 순번 패턴) */
const SAMPLE: Record<GemHand, number[]> = {
  five: [4, 4, 4, 4, 4],
  four: [0, 0, 0, 0, 3],
  full: [5, 5, 5, 2, 2],
  three: [3, 3, 3, 1, 6],
  twopair: [1, 1, 6, 6, 4],
  pair: [2, 2, 0, 5, 3],
  none: [0, 1, 2, 3, 4],
};

/** 보석이 닿는 소리: 색마다 다른 높이 */
const clink = (c: number, i: number) => {
  tone(880 * Math.pow(2, (c * 2 + i) / 12), 0.12, { type: 'triangle', vol: 0.14 });
  tone(1760 * Math.pow(2, (c * 2) / 12), 0.08, { type: 'sine', vol: 0.05, delay: 0.02 });
};

export function GemsGame() {
  const [amount, amountText, setAmount] = useBetAmount('gems');
  const [fast, setFast] = useState(() => localStorage.getItem(FAST_KEY) === '1');
  const [gems, setGems] = useState<(number | null)[]>(() => new Array(GEM_COUNT).fill(null));
  const [res, setRes] = useState<{ hand: GemHand; mult: number; matched: boolean[] } | null>(null);
  const [round, setRound] = useState(0);
  const gen = useRef(0);
  const slots = useRef<(HTMLDivElement | null)[]>([]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => localStorage.setItem(FAST_KEY, fast ? '1' : '0'), [fast]);

  const onBet = async (amt: number) => {
    const r = await playGems(amt);
    if (!r) return undefined;
    const release = hold(r.rec.payout, undefined, r.rec);
    const my = ++gen.current;
    setRes(null);
    setRound((n) => n + 1);
    setGems(new Array(GEM_COUNT).fill(null));
    const gap = fast ? 55 : 130;
    for (let i = 0; i < GEM_COUNT; i++) {
      await wait(i === 0 ? 30 : gap);
      if (my !== gen.current || !alive.current) return (release(), r.rec);
      setGems((g) => g.map((x, k) => (k === i ? r.gems[i] : x)));
      // 떨어져 닿는 순간 소리 (낙하 애니메이션 길이에 맞춤)
      setTimeout(() => alive.current && my === gen.current && clink(r.gems[i], i), fast ? 120 : 230);
    }
    await wait(fast ? 160 : 360);
    if (my !== gen.current || !alive.current) return (release(), r.rec);
    const matched = gemMatched(r.gems);
    const mult = GEM_PAY[r.hand];
    setRes({ hand: r.hand, mult, matched });
    release();
    // 맞은 보석마다 불꽃
    matched.forEach((m, i) => m && sparks(slots.current[i], r.hand === 'five' ? 22 : 10, [GEM_HEX[r.gems[i]], '#fff'], 70));
    if (mult > 1) {
      vibrate(r.hand === 'five' ? [30, 40, 60] : 25);
      const mid = slots.current[2];
      popText(mid, `${GEM_HAND_LABEL[r.hand]} ${mult}×`, r.hand === 'five' ? 'gold' : '');
    }
    return r.rec;
  };

  const show = res?.hand;
  return (
    <GameLayout
      game="gems"
      rtp={98.3}
      panel={
        <BetPanel game="gems" amount={amount} amountText={amountText} setAmount={setAmount} onBet={onBet} onPress={sfx.tap} autoGap={fast ? 180 : 420}>
          <label className={'yt-tg gm-fast' + (fast ? ' on' : '')}>
            <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />
            빠르게
          </label>
        </BetPanel>
      }
      stage={
        <div className={'stage gm-stage' + (fast ? ' fast' : '')}>
          <RecentStrip game="gems" />
          <div className={'gm-tray' + (show ? ' done ' + show : '')}>
            <div className="gm-row">
              {gems.map((g, i) => (
                <div
                  key={i}
                  ref={(el) => (slots.current[i] = el)}
                  className={'gm-slot' + (res ? (res.matched[i] ? ' hit' : ' miss') : '')}
                  style={{ '--gc': g !== null ? GEM_HEX[g] : 'transparent' } as CSSProperties}
                >
                  <span className="gm-socket" />
                  {g !== null && (
                    <svg key={round + '-' + i} viewBox="-50 -50 100 100" className="gm-gem" aria-label={GEM_NAME[g]}>
                      <GemArt color={g} />
                    </svg>
                  )}
                </div>
              ))}
            </div>
            <div className={'gm-hand' + (res ? (res.mult > 1 ? ' win' : res.mult > 0 ? ' part' : ' lose') : '')} key={res ? 'r' + round : 'idle'}>
              {res ? (
                <>
                  <b>{GEM_HAND_LABEL[res.hand]}</b>
                  <span>{res.mult > 0 ? `${res.mult}×` : '배당 없음'}</span>
                </>
              ) : (
                <span className="muted">같은 색 보석을 모아 보세요</span>
              )}
            </div>
          </div>
          <div className="gm-pay">
            {GEM_HANDS.filter((h) => h !== 'none').map((h) => (
              <div key={h} className={'gm-pay-row' + (show === h ? ' on' : '')}>
                <span className="gm-pay-gems">
                  {SAMPLE[h].map((c, i) => {
                    const lit = gemMatched(SAMPLE[h])[i];
                    return (
                      <svg key={i} viewBox="-50 -50 100 100">
                        <GemArt color={c} dim={!lit} />
                      </svg>
                    );
                  })}
                </span>
                <span className="gm-pay-name">{GEM_HAND_LABEL[h]}</span>
                <b>{GEM_PAY[h]}×</b>
              </div>
            ))}
          </div>
        </div>
      }
      info={
        <p className="muted">
          보석 7종(루비 · 토파즈 · 시트린 · 에메랄드 · 사파이어 · 자수정 · 다이아)이 각각 같은 확률로 5개 나와요. 같은 보석끼리의 묶음으로 족보가 정해져요.
          보석마다 모양이 달라 색을 구분하기 어려워도 모양으로 알아볼 수 있어요. RTP 98.3%.
        </p>
      }
    />
  );
}
