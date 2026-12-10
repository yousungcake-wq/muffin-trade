import { useEffect, useRef } from 'react';
import type { CasinoGame } from '../ui';
import { ThumbLink } from './Thumbs';
import { I } from './Icons';

/** 자동으로 넘어가는 간격 */
const EVERY = 3200;
/** 손대면 이만큼 멈춘다 */
const PAUSE = 6000;

/**
 * 홈 카지노 줄: 천천히 한 칸씩 넘어가고 끝없이 돈다. 손가락으로 밀 수 있고, 만지면 잠시 멈춘다.
 * 같은 목록을 세 번 이어 붙이고 가운데 묶음에 머물도록 스크롤 위치를 몰래 옮겨 끝이 없게 보인다.
 */
export function GameCarousel({ games }: { games: CasinoGame[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const pausedUntil = useRef(0);
  const list = [...games, ...games, ...games];

  // 한 묶음 너비 · 한 칸 너비
  const metrics = () => {
    const el = ref.current;
    if (!el || el.children.length < games.length * 2) return null;
    const a = el.children[0] as HTMLElement;
    const b = el.children[games.length] as HTMLElement;
    const step = (el.children[1] as HTMLElement).offsetLeft - a.offsetLeft;
    return { set: b.offsetLeft - a.offsetLeft, step };
  };

  // 가운데 묶음에서 시작
  useEffect(() => {
    const el = ref.current;
    const m = metrics();
    if (el && m) el.scrollLeft = m.set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games.length]);

  // 양 끝 묶음으로 넘어가면 같은 위치의 가운데 묶음으로 순간 이동
  const wrap = () => {
    const el = ref.current;
    const m = metrics();
    if (!el || !m || !m.set) return;
    if (el.scrollLeft >= m.set * 2) el.scrollLeft -= m.set;
    else if (el.scrollLeft < m.set * 0.5) el.scrollLeft += m.set;
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (t) clearTimeout(t);
      t = setTimeout(wrap, 120);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    const id = setInterval(() => {
      if (Date.now() < pausedUntil.current || document.hidden) return;
      const m = metrics();
      if (m) el.scrollBy({ left: m.step, behavior: 'smooth' });
    }, EVERY);
    return () => {
      el.removeEventListener('scroll', onScroll);
      clearInterval(id);
      if (t) clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games.length]);

  const hold = () => (pausedUntil.current = Date.now() + PAUSE);
  const nudge = (dir: 1 | -1) => {
    hold();
    const m = metrics();
    if (m) ref.current?.scrollBy({ left: dir * m.step, behavior: 'smooth' });
  };

  return (
    <div className="carousel" onPointerDown={hold} onTouchStart={hold} onWheel={hold} onMouseEnter={hold} onMouseMove={hold}>
      <button className="car-nav prev" aria-label="이전" onClick={() => nudge(-1)}>
        <I.ChevronLeft size={18} />
      </button>
      <div className="car-track" ref={ref}>
        {list.map((g, i) => (
          <ThumbLink key={i} game={g} />
        ))}
      </div>
      <button className="car-nav next" aria-label="다음" onClick={() => nudge(1)}>
        <I.ChevronRight size={18} />
      </button>
    </div>
  );
}
