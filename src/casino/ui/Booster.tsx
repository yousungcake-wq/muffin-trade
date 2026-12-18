/**
 * Booster: 베이커리 카드 팩. 팩을 흔들어 뜯고 → 카드 5장이 펼쳐지고 → 한 장씩 뒤집힌다.
 * 높은 등급 카드는 뒤집기 전에 등급 색으로 빛나며 뜸을 들인다. 합계 배율만큼 받는다.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BetPanel, useBetAmount } from './BetPanel';
import { GameLayout, RecentStrip } from './Layout';
import { playBooster } from '../play';
import { hold } from '../reveal';
import { BOOSTER_CARDS_PER_PACK, BOOSTER_TIERS, boosterRtp, type BoosterCard } from '../trio';
import { BakeryArt, PackArt, TIER_COLOR } from './trioArt';
import { noise, sfx, tone } from '../../fx/sound';
import { flash, popText, shake, sparks, vibrate } from '../../fx/fx';

const FAST_KEY = 'muffin-trade:booster:fast';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 뒤집기 전 뜸 (등급별, ms) */
const SUSPENSE = [0, 0, 260, 620, 1000, 1500];
const fmtX = (m: number) => (m >= 100 ? m.toLocaleString() : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + '×';
const RTP = Math.round(boosterRtp() * 1000) / 10;

type Phase = 'idle' | 'shake' | 'tear' | 'deal' | 'flip' | 'done';

const snd = {
  rustle() {
    noise(0.18, { vol: 0.1, freq: 2600, q: 0.8, type: 'bandpass' });
  },
  tear() {
    noise(0.22, { vol: 0.22, freq: 3200, q: 0.6, type: 'highpass' });
    tone(420, 0.08, { type: 'square', vol: 0.05, slide: 200 });
  },
  deal(i: number) {
    noise(0.05, { vol: 0.08, freq: 1800 + i * 200, type: 'bandpass', delay: 0 });
  },
  flip(tier: number) {
    tone(520 + tier * 90, 0.07, { type: 'triangle', vol: 0.12 });
    if (tier >= 2) sfx.rise(Math.min(4, tier - 1));
  },
};

export function BoosterGame() {
  const [amount, amountText, setAmount] = useBetAmount('booster');
  const [fast, setFast] = useState(() => localStorage.getItem(FAST_KEY) === '1');
  const [phase, setPhase] = useState<Phase>('idle');
  const [cards, setCards] = useState<BoosterCard[]>([]);
  const [open, setOpen] = useState(0);
  const [glow, setGlow] = useState(-1);
  const [total, setTotal] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const gen = useRef(0);
  const alive = useRef(true);
  const cardEls = useRef<(HTMLDivElement | null)[]>([]);
  const packEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => localStorage.setItem(FAST_KEY, fast ? '1' : '0'), [fast]);

  const onBet = async (amt: number) => {
    const r = await playBooster(amt);
    if (!r) return undefined;
    const release = hold(r.rec.payout, undefined, r.rec);
    const my = ++gen.current;
    const ok = () => my === gen.current && alive.current;
    const k = fast ? 0.4 : 1;
    setRound((n) => n + 1);
    setTotal(null);
    setOpen(0);
    setGlow(-1);
    setCards(r.cards);
    // 1. 흔들기
    setPhase('shake');
    snd.rustle();
    await wait(380 * k);
    if (!ok()) return (release(), r.rec);
    // 2. 뜯기
    setPhase('tear');
    snd.tear();
    sparks(packEl.current, 10, ['#ffcf6b', '#fff'], 60);
    await wait(300 * k);
    if (!ok()) return (release(), r.rec);
    // 3. 카드 펼치기
    setPhase('deal');
    for (let i = 0; i < BOOSTER_CARDS_PER_PACK; i++) setTimeout(() => ok() && snd.deal(i), i * 70 * k);
    await wait((420 + 70 * BOOSTER_CARDS_PER_PACK) * k);
    if (!ok()) return (release(), r.rec);
    // 4. 한 장씩 뒤집기
    setPhase('flip');
    let sum = 0;
    for (let i = 0; i < r.cards.length; i++) {
      const c = r.cards[i];
      const sus = SUSPENSE[c.tier] * (fast ? 0.5 : 1);
      if (sus) {
        setGlow(i);
        tone(200 + c.tier * 40, sus / 1000, { type: 'sine', vol: 0.08, slide: 400 + c.tier * 120 });
        if (c.tier >= 4) shake(1);
        await wait(sus);
        if (!ok()) return (release(), r.rec);
      }
      setGlow(-1);
      setOpen(i + 1);
      snd.flip(c.tier);
      sum = Math.round((sum + c.mult) * 100) / 100;
      setTotal(sum);
      const el = cardEls.current[i];
      if (c.tier >= 2) {
        sparks(el, 8 + c.tier * 8, [TIER_COLOR[c.tier], '#fff'], 50 + c.tier * 20);
        popText(el, '+' + fmtX(c.mult), c.tier >= 4 ? 'gold' : '');
      }
      if (c.tier >= 4) {
        flash(TIER_COLOR[c.tier] + '55');
        vibrate([20, 30, 40]);
      }
      await wait((c.tier >= 2 ? 360 : 180) * k);
      if (!ok()) return (release(), r.rec);
    }
    setPhase('done');
    release();
    return r.rec;
  };

  const best = cards.length && phase === 'done' ? Math.max(...cards.map((c) => c.tier)) : -1;
  const packShown = phase === 'idle' || phase === 'shake' || phase === 'tear';
  return (
    <GameLayout
      game="booster"
      rtp={RTP}
      panel={
        <BetPanel
          game="booster"
          amount={amount}
          amountText={amountText}
          setAmount={setAmount}
          onBet={onBet}
          onPress={sfx.tap}
          betLabel="팩 열기"
          autoGap={fast ? 250 : 600}
        >
          <label className={'yt-tg gm-fast' + (fast ? ' on' : '')}>
            <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />
            빠르게
          </label>
        </BetPanel>
      }
      stage={
        <div className={'stage bs-stage' + (fast ? ' fast' : '') + (best >= 0 ? ' best' + best : '')}>
          <RecentStrip game="booster" />
          <div className="bs-table">
            {packShown && (
              <div ref={packEl} className={'bs-pack ' + phase} key={'p' + round}>
                <svg viewBox="-56 -78 112 160">
                  <PackArt torn={phase === 'tear'} />
                </svg>
                {phase === 'tear' && (
                  <svg viewBox="-56 -78 112 160" className="bs-strip">
                    <path d="M-44 -70 h88 v12 l-4 4 l4 4 l-4 4 l4 4 h-88 l4 -4 l-4 -4 l4 -4 l-4 -4z" fill="#7a2210" />
                  </svg>
                )}
              </div>
            )}
            {!packShown && (
              <div className="bs-cards">
                {cards.map((c, i) => {
                  const t = BOOSTER_TIERS[c.tier];
                  const shown = i < open;
                  return (
                    <div
                      key={round + '-' + i}
                      ref={(el) => (cardEls.current[i] = el)}
                      className={'bs-card' + (shown ? ' open' : '') + (glow === i ? ' glow' : '') + ' t' + c.tier}
                      style={{ '--tc': TIER_COLOR[c.tier], '--i': i } as CSSProperties}
                    >
                      <div className="bs-inner">
                        <div className="bs-back">
                          <svg viewBox="-50 -50 100 100">
                            <g transform="scale(0.55)">
                              <BakeryArt tier={3} idx={1} />
                            </g>
                          </svg>
                        </div>
                        <div className="bs-face">
                          <span className="bs-tier">{t.label}</span>
                          <svg viewBox="-50 -50 100 100" className="bs-art">
                            <BakeryArt tier={c.tier} idx={c.idx} />
                          </svg>
                          <span className="bs-name">{t.cards[c.idx].name}</span>
                          <b className="bs-mult">{fmtX(c.mult)}</b>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className={'bs-total' + (phase === 'done' ? (total !== null && total >= 1 ? ' win' : ' lose') : '')}>
            <span className="muted">합계</span>
            <b>{total === null ? '—' : fmtX(total)}</b>
          </div>
          <div className="bs-odds">
            {BOOSTER_TIERS.map((t, i) => (
              <span key={t.key} style={{ '--tc': TIER_COLOR[i] } as CSSProperties} className={best === i ? 'on' : ''}>
                <i />
                {t.label} {fmtX(t.cards[0].mult)}
                {t.cards.length > 1 ? `~${fmtX(t.cards[t.cards.length - 1].mult)}` : ''}
              </span>
            ))}
          </div>
        </div>
      }
      info={
        <>
          <p className="muted">
            팩 하나에 카드 5장. 카드마다 배율이 적혀 있고, 5장 배율의 합만큼 받아요 (예: 0.04 + 0.2 + 0.03 + 1.2 + 0.05 = 1.52×). 카드는 장마다 따로 뽑혀서 같은
            카드가 여러 장 나올 수 있어요. 최대 {fmtX(500 * 5)}.
          </p>
          <p className="muted">
            카드 한 장의 등급 확률:{' '}
            {BOOSTER_TIERS.map((t) => `${t.label} ${((t.ppm * t.cards.length) / 10_000).toLocaleString(undefined, { maximumFractionDigits: 3 })}%`).join(' · ')}
            . RTP {RTP}%.
          </p>
        </>
      }
    />
  );
}
