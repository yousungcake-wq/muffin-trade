import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppBskyActorDefs, AppBskyFeedDefs, AppBskyUnspeccedDefs } from '@atproto/api';
import { bsky } from '../auth';
import { makePager } from '../feed';
import { push } from '../nav';
import { Spinner } from './common';
import { FeedCard } from './Embed';
import { FeedList, Scroller } from './FeedList';
import { PersonRow } from './People';
import { BI } from './icons';
import { logAct } from '../../records/activity';

type STab = 'top' | 'latest' | 'people' | 'feeds';
const TABS: { id: STab; label: string }[] = [
  { id: 'top', label: '인기' },
  { id: 'latest', label: '최신' },
  { id: 'people', label: '사용자' },
  { id: 'feeds', label: '피드' },
];

/** 검색어가 없을 때: 지금 뜨는 주제 · 추천 사용자 */
function Discover({ onTopic, active }: { onTopic: (q: string) => void; active: boolean }) {
  const [topics, setTopics] = useState<AppBskyUnspeccedDefs.TrendingTopic[]>([]);
  const [people, setPeople] = useState<AppBskyActorDefs.ProfileView[] | null>(null);
  useEffect(() => {
    const a = bsky();
    a.app.bsky.unspecced
      .getTrendingTopics({ limit: 14 })
      .then((r) => setTopics(r.data.topics))
      .catch(() => {});
    a.app.bsky.actor
      .getSuggestions({ limit: 12 })
      .then((r) => setPeople(r.data.actors))
      .catch(() => setPeople([]));
  }, []);
  return (
    <Scroller active={active}>
      {topics.length > 0 && (
        <section className="fd-sec">
          <h3>지금 뜨는 주제</h3>
          <div className="fd-topics">
            {topics.map((t) => (
              <button key={t.topic} onClick={() => onTopic(t.topic)}>
                <BI.Hash size={14} />
                {t.displayName || t.topic}
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="fd-sec">
        <h3>추천 사용자</h3>
        {!people && (
          <div className="fd-sentinel">
            <Spinner />
          </div>
        )}
        {people?.map((p) => <PersonRow key={p.did} p={p} />)}
      </section>
      <div className="fd-endnote" />
    </Scroller>
  );
}

function People({ q, active }: { q: string; active: boolean }) {
  const [list, setList] = useState<AppBskyActorDefs.ProfileView[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const load = async (more: boolean) => {
    const r = await bsky().app.bsky.actor.searchActors({ q, limit: 30, cursor: more ? cursor : undefined });
    setList((l) => (more && l ? [...l, ...r.data.actors] : r.data.actors));
    setCursor(r.data.cursor);
  };
  useEffect(() => {
    setList(null);
    load(false).catch(() => setList([]));
  }, [q]);
  return (
    <Scroller active={active}>
      {!list && (
        <div className="fd-sentinel">
          <Spinner />
        </div>
      )}
      {list && !list.length && <div className="fd-empty">찾는 사용자가 없어요.</div>}
      {list?.map((p) => <PersonRow key={p.did} p={p} />)}
      {cursor && list && list.length > 0 && (
        <button className="fd-morereplies" onClick={() => load(true)}>
          더 보기
        </button>
      )}
      <div className="fd-endnote" />
    </Scroller>
  );
}

function Feeds({ q, active }: { q: string; active: boolean }) {
  const [list, setList] = useState<AppBskyFeedDefs.GeneratorView[] | null>(null);
  useEffect(() => {
    setList(null);
    bsky()
      .app.bsky.unspecced.getPopularFeedGenerators({ query: q, limit: 30 })
      .then((r) => setList(r.data.feeds))
      .catch(() => setList([]));
  }, [q]);
  return (
    <Scroller active={active}>
      <div className="fd-feedlist">
        {!list && (
          <div className="fd-sentinel">
            <Spinner />
          </div>
        )}
        {list && !list.length && <div className="fd-empty">찾는 피드가 없어요.</div>}
        {list?.map((g) => <FeedCard key={g.uri} g={g} />)}
      </div>
      <div className="fd-endnote" />
    </Scroller>
  );
}

function Posts({ q, sort, active }: { q: string; sort: 'top' | 'latest'; active: boolean }) {
  const pager = useMemo(
    () =>
      makePager(async (cursor) => {
        const r = await bsky().app.bsky.feed.searchPosts({ q, sort, limit: 30, cursor });
        return { items: r.data.posts.map((post) => ({ post })), cursor: r.data.cursor };
      }),
    [q, sort],
  );
  useEffect(() => {
    pager.load(true);
  }, [pager]);
  return <FeedList store={pager.store} active={active} refresh={() => pager.load(true)} more={() => pager.load(false)} emptyText="검색 결과가 없어요." />;
}

export function SearchScreen({ active }: { active: boolean }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<STab>('top');
  const [typeahead, setTypeahead] = useState<AppBskyActorDefs.ProfileViewBasic[]>([]);
  const [focus, setFocus] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // 입력하는 동안 사람 미리보기
  useEffect(() => {
    const t = text.trim();
    if (!t || t === q) return setTypeahead([]);
    const id = setTimeout(() => {
      bsky()
        .app.bsky.actor.searchActorsTypeahead({ q: t, limit: 5 })
        .then((r) => setTypeahead(r.data.actors))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(id);
  }, [text, q]);

  /** 검색 실행 (주제 칩 등 입력창 밖에서 온 값) */
  const run = (v: string) => {
    const s = v.trim();
    if (!s) return;
    setText(s);
    setQ(s);
    setTypeahead([]);
    logAct('bsky-search', { q: s });
  };
  /**
   * 입력창에서 검색: 한글 입력기가 글자를 조합하는 중에 값을 바꾸면 안드로이드에서 글자가 두 번 들어간다.
   * 그래서 먼저 입력창을 떠나 조합을 끝내고, 다음 틱에 실제 입력창 값을 읽어 검색한다 (입력창 값은 건드리지 않음).
   */
  const submit = () => {
    input.current?.blur();
    setTimeout(() => {
      const s = (input.current?.value ?? '').trim();
      if (!s) return;
      setQ(s);
      setTypeahead([]);
      logAct('bsky-search', { q: s });
    }, 0);
  };

  return (
    <div className="fd-screen-in">
      <div className="fd-searchbar">
        <form
          className="fd-sb-field"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <BI.Search size={18} />
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onCompositionEnd={(e) => setText(e.currentTarget.value)}
            onFocus={() => setFocus(true)}
            onBlur={() => setTimeout(() => setFocus(false), 150)}
            placeholder="게시물 · 사용자 · 피드 검색"
            enterKeyHint="search"
            autoCapitalize="off"
            autoCorrect="off"
          />
          {text && (
            <button type="button" className="fd-ic sm" onClick={() => (setText(''), setQ(''), input.current?.focus())} aria-label="지우기">
              <BI.Close size={14} />
            </button>
          )}
        </form>
        {focus && typeahead.length > 0 && (
          <div className="fd-typeahead">
            {typeahead.map((p) => (
              <PersonRow key={p.did} p={p} follow={false} onPick={(x) => push({ k: 'profile', actor: x.did })} />
            ))}
            <button className="fd-ta-all" onMouseDown={(e) => e.preventDefault()} onClick={submit}>
              <BI.Search size={16} /> “{text.trim()}” 검색
            </button>
          </div>
        )}
      </div>
      {!q ? (
        <Discover active={active} onTopic={run} />
      ) : (
        <>
          <div className="fd-tabs sub">
            {TABS.map((t) => (
              <button key={t.id} className={t.id === tab ? 'on' : ''} onClick={() => setTab(t.id)}>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
          <div className="fd-search-body">
            {(tab === 'top' || tab === 'latest') && <Posts key={tab + q} q={q} sort={tab} active={active} />}
            {tab === 'people' && <People q={q} active={active} />}
            {tab === 'feeds' && <Feeds q={q} active={active} />}
          </div>
        </>
      )}
    </div>
  );
}
