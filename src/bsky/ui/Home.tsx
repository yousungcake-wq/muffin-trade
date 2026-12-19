import { useEffect, useState } from 'react';
import { useStore } from '../../lib/store';
import { bsky } from '../auth';
import { loadRaw, mix, moreMix, rawFeed, refreshMix } from '../feed';
import { markDirty, nav, setTab } from '../nav';
import { pinned } from '../prefs';
import { DISCOVER } from '../settings';
import { FeedList } from './FeedList';

export interface Tab {
  id: string;
  label: string;
}

/** 상단 탭: 맞춤 · 팔로잉 · Discover · 내가 고정한 피드 */
export function useTabs(): Tab[] {
  const [extra, setExtra] = useState<Tab[]>([]);
  useEffect(() => {
    const uris = pinned.filter((u) => u !== DISCOVER).slice(0, 8);
    if (!uris.length) return;
    bsky()
      .app.bsky.feed.getFeedGenerators({ feeds: uris })
      .then((r) => setExtra(r.data.feeds.map((g) => ({ id: g.uri, label: g.displayName }))))
      .catch(() => {});
  }, []);
  return [{ id: 'mix', label: '맞춤' }, { id: 'following', label: '팔로잉' }, { id: 'discover', label: 'Discover' }, ...extra];
}

function TabFeed({ id, active }: { id: string; active: boolean }) {
  const isMix = id === 'mix';
  const store = isMix ? mix : rawFeed(id);
  useEffect(() => {
    if (store.get().items.length) return;
    if (isMix) refreshMix();
    else loadRaw(id, true);
  }, [id]);
  return (
    <FeedList
      store={store}
      active={active}
      trackSeen
      refresh={() => (isMix ? refreshMix() : loadRaw(id, true))}
      more={() => (isMix ? moreMix() : loadRaw(id, false))}
      emptyText={isMix ? '보여줄 글이 없어요. 알고리즘 설정에서 소스를 늘리거나 본 글 기록을 지워 보세요.' : '아직 글이 없어요.'}
    />
  );
}

export function Home({ active, tabs }: { active: boolean; tabs: Tab[] }) {
  const tab = useStore(nav, (n) => n.tab);
  const dirty = useStore(nav, (n) => n.dirty);
  const cur = tabs.some((t) => t.id === tab) ? tab : 'mix';
  // 탭은 한 번 연 것만 살려 둔다 (스크롤 위치 유지)
  const [opened, setOpened] = useState<string[]>([cur]);
  useEffect(() => setOpened((o) => (o.includes(cur) ? o : [...o, cur])), [cur]);
  // 알고리즘 설정을 바꾸고 돌아오면 맞춤 피드를 새로
  useEffect(() => {
    if (active && dirty) {
      markDirty(false);
      if (mix.get().items.length || cur === 'mix') refreshMix();
    }
  }, [active, dirty]);
  return (
    <div className="fd-home">
      {opened
        .filter((id) => tabs.some((t) => t.id === id))
        .map((id) => (
          <div key={id} className={'fd-tabpane' + (id === cur ? ' on' : '')}>
            <TabFeed id={id} active={active && id === cur} />
          </div>
        ))}
    </div>
  );
}

export function TabBar({ tabs }: { tabs: Tab[] }) {
  const tab = useStore(nav, (n) => n.tab);
  const cur = tabs.some((t) => t.id === tab) ? tab : 'mix';
  return (
    <div className="fd-tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={t.id === cur}
          className={t.id === cur ? 'on' : ''}
          onClick={() => {
            if (t.id === cur) {
              // 같은 탭을 한 번 더: 새로고침
              if (t.id === 'mix') refreshMix();
              else loadRaw(t.id, true);
            } else setTab(t.id);
          }}
        >
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}
