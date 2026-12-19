import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore, type Store } from '../../lib/store';
import type { FeedView } from '../feed';
import { setChrome } from '../nav';
import { Spinner } from './common';
import { PostCard } from './Post';
import { prefetchPosts } from './media';

/** 스크롤 영역: 아래로 내리면 위·아래 막대 숨김, 맨 위에서 당기면 새로고침 */
export function Scroller({
  children,
  onRefresh,
  active,
  className = '',
  scrollKey,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  active: boolean;
  className?: string;
  /** 바뀌면 맨 위로 */
  scrollKey?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const pull = useRef<{ y: number; d: number } | null>(null);
  const [pullD, setPullD] = useState(0);

  useEffect(() => {
    if (scrollKey) ref.current?.scrollTo({ top: 0 });
  }, [scrollKey]);

  const onScroll = () => {
    const el = ref.current;
    if (!el || !active) return;
    const y = el.scrollTop;
    if (y < 60) setChrome(false);
    else if (y > last.current + 6) setChrome(true);
    else if (y < last.current - 6) setChrome(false);
    last.current = y;
  };

  const touch = onRefresh
    ? {
        onTouchStart: (e: React.TouchEvent) => {
          if ((ref.current?.scrollTop ?? 1) <= 0) pull.current = { y: e.touches[0].clientY, d: 0 };
        },
        onTouchMove: (e: React.TouchEvent) => {
          const p = pull.current;
          if (!p) return;
          p.d = Math.max(0, Math.min(110, (e.touches[0].clientY - p.y) * 0.5));
          setPullD(p.d);
        },
        onTouchEnd: () => {
          const p = pull.current;
          pull.current = null;
          if (p && p.d > 64) onRefresh();
          setPullD(0);
        },
      }
    : {};

  return (
    <div ref={ref} className={'fd-scroll ' + className} onScroll={onScroll} {...touch}>
      {onRefresh && (
        <div className="fd-pull" style={{ height: pullD, opacity: Math.min(1, pullD / 64) }}>
          <Spinner size={20} />
        </div>
      )}
      {children}
    </div>
  );
}

/** 글 목록 + 끝에 닿으면 더 받기 */
export function FeedList({
  store,
  more,
  refresh,
  active,
  trackSeen = false,
  header,
  emptyText = '아직 글이 없어요.',
}: {
  store: Store<FeedView>;
  more: () => void;
  refresh: () => void;
  active: boolean;
  trackSeen?: boolean;
  header?: ReactNode;
  emptyText?: string;
}) {
  const v = useStore(store, (x) => x);
  const sentinel = useRef<HTMLDivElement>(null);
  const moreRef = useRef(more);
  moreRef.current = more;
  // 새로 받은 글의 사진 · 프로필 사진 · 영상 첫 화면을 미리 받아 둔다
  const prefetched = useRef(0);
  useEffect(() => {
    if (v.items.length < prefetched.current) prefetched.current = 0;
    prefetchPosts(v.items.slice(prefetched.current).map((c) => c.item.post));
    prefetched.current = v.items.length;
  }, [v.items]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && moreRef.current(), { rootMargin: '900px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // 목록이 짧아 끝 표시가 계속 보이면 이어서 받는다
  useEffect(() => {
    const el = sentinel.current;
    if (!el || v.loading || v.end || v.error || !active) return;
    if (el.getBoundingClientRect().top < window.innerHeight + 900) moreRef.current();
  }, [v.items.length, v.loading, v.end, v.error, active]);

  return (
    <Scroller onRefresh={refresh} active={active} scrollKey={v.gen}>
      {header}
      {v.items.map((c) => (
        <PostCard key={c.key + (c.item.reason ? ':' + (c.item.reason as { by?: { did: string } }).by?.did : '')} item={c.item} active={active} trackSeen={trackSeen} />
      ))}
      {v.error && (
        <div className="fd-empty">
          <p>{v.error}</p>
          <button className="fd-btn" onClick={() => (v.items.length ? more() : refresh())}>
            다시 시도
          </button>
        </div>
      )}
      {!v.error && !v.loading && v.end && !v.items.length && <div className="fd-empty">{emptyText}</div>}
      {!v.error && !v.loading && v.end && v.items.length > 0 && <div className="fd-endnote">여기까지예요</div>}
      <div ref={sentinel} className="fd-sentinel">
        {v.loading && <Spinner />}
      </div>
    </Scroller>
  );
}
