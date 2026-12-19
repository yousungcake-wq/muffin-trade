import { useEffect, useMemo, useState } from 'react';
import { bsky } from '../auth';
import { makePager } from '../feed';
import { markDirty } from '../nav';
import { addSource, algo } from '../settings';
import { useStore } from '../../lib/store';
import { FeedList } from './FeedList';
import { ScreenHead } from './Thread';
import { BI } from './icons';

export function TagScreen({ tag, active }: { tag: string; active: boolean }) {
  const [sort, setSort] = useState<'top' | 'latest'>('top');
  const q = '#' + tag;
  const added = useStore(algo, (s) => s.sources.some((x) => x.kind === 'search' && x.q?.toLowerCase() === q.toLowerCase()));
  const pagers = useMemo(
    () => ({
      top: makePager(async (cursor) => {
        const r = await bsky().app.bsky.feed.searchPosts({ q, sort: 'top', limit: 30, cursor });
        return { items: r.data.posts.map((post) => ({ post })), cursor: r.data.cursor };
      }),
      latest: makePager(async (cursor) => {
        const r = await bsky().app.bsky.feed.searchPosts({ q, sort: 'latest', limit: 30, cursor });
        return { items: r.data.posts.map((post) => ({ post })), cursor: r.data.cursor };
      }),
    }),
    [q],
  );
  const pager = pagers[sort];
  useEffect(() => {
    if (!pager.store.get().items.length) pager.load(true);
  }, [pager]);
  return (
    <div className="fd-screen-in">
      <ScreenHead title={q}>
        <button
          className={'fd-pill' + (added ? ' on' : '')}
          disabled={added}
          onClick={() => {
            addSource({ kind: 'search', label: q, q, weight: 2 });
            markDirty(true);
          }}
        >
          {added ? <BI.Check size={14} /> : <BI.Plus size={14} />}
          {added ? '맞춤에 있음' : '맞춤에 추가'}
        </button>
      </ScreenHead>
      <FeedList
        key={sort}
        store={pager.store}
        active={active}
        refresh={() => pager.load(true)}
        more={() => pager.load(false)}
        header={
          <div className="fd-tabs sub">
            <button className={sort === 'top' ? 'on' : ''} onClick={() => setSort('top')}>
              <span>인기</span>
            </button>
            <button className={sort === 'latest' ? 'on' : ''} onClick={() => setSort('latest')}>
              <span>최신</span>
            </button>
          </div>
        }
      />
    </div>
  );
}
