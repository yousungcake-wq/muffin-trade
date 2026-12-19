import { useEffect, useMemo, useState } from 'react';
import type { AppBskyActorDefs } from '@atproto/api';
import { useStore } from '../../lib/store';
import { bsky, myDid } from '../auth';
import { follows, makePager, toggleFollow } from '../feed';
import { learn } from '../memory';
import { openLightbox, push } from '../nav';
import { canMessage, chatError, convoWith } from '../chat';
import { downloadAccount } from '../download';
import { toast } from '../../engine/store';
import { BI } from './icons';
import { Avatar, RichText, Spinner, compact } from './common';
import { FeedList } from './FeedList';
import { ScreenHead } from './Thread';

type PTab = 'posts' | 'replies' | 'media' | 'likes';
const TABS: { id: PTab; label: string }[] = [
  { id: 'posts', label: '게시물' },
  { id: 'replies', label: '답글' },
  { id: 'media', label: '미디어' },
  { id: 'likes', label: '좋아요' },
];

function useProfile(actor: string) {
  const [p, setP] = useState<AppBskyActorDefs.ProfileViewDetailed | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let dead = false;
    setP(null);
    bsky()
      .getProfile({ actor })
      .then((r) => {
        if (dead) return;
        setP(r.data);
        if (r.data.did !== myDid()) learn(r.data.did, [], 0.5);
      })
      .catch(() => !dead && setErr('프로필을 불러오지 못했어요.'));
    return () => {
      dead = true;
    };
  }, [actor]);
  return { p, err };
}

function MessageButton({ did }: { did: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="fd-btn ghost icon"
      aria-label="메시지"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const c = await convoWith(did);
          push({ k: 'convo', convo: c.id });
        } catch (e) {
          toast({ kind: 'warn', text: chatError(e) === 'scope' ? '메시지를 쓰려면 피드에서 다시 로그인해 주세요.' : '이 사람에게는 메시지를 보낼 수 없어요.' });
        }
        setBusy(false);
      }}
    >
      <BI.Chat size={18} />
    </button>
  );
}

function FollowButton({ p }: { p: AppBskyActorDefs.ProfileViewDetailed }) {
  const over = useStore(follows, (m) => m[p.did]);
  const cur = over !== undefined ? over : p.viewer?.following;
  if (p.did === myDid()) return null;
  return (
    <button className={'fd-btn ' + (cur ? 'ghost' : 'blue')} onClick={() => toggleFollow(p.did, cur || undefined)}>
      {cur ? '팔로잉' : p.viewer?.followedBy ? '맞팔로우' : '팔로우'}
    </button>
  );
}

function Header({ p }: { p: AppBskyActorDefs.ProfileViewDetailed }) {
  const over = useStore(follows, (m) => m[p.did]);
  const base = p.viewer?.following ? 1 : 0;
  const now = over !== undefined ? (over ? 1 : 0) : base;
  const followers = (p.followersCount ?? 0) + (now - base);
  return (
    <div className="fd-prof">
      <div className="fd-banner" style={p.banner ? { backgroundImage: `url(${p.banner})` } : undefined} />
      <div className="fd-prof-top">
        <span
          className="fd-prof-av"
          onClick={() => p.avatar && openLightbox({ images: [{ thumb: p.avatar, fullsize: p.avatar, alt: '' }], index: 0 })}
        >
          <Avatar src={p.avatar} name={p.displayName || p.handle} size={86} />
        </span>
        <div className="fd-prof-btns">
          <button className="fd-btn ghost icon" aria-label="미디어 전체 저장" title="미디어 전체 저장" onClick={() => downloadAccount(p.did, p.handle)}>
            <BI.Download size={18} />
          </button>
          {p.did !== myDid() && canMessage(p) && <MessageButton did={p.did} />}
          <FollowButton p={p} />
        </div>
      </div>
      <div className="fd-prof-body">
        <h2>{p.displayName || p.handle}</h2>
        <div className="fd-prof-handle">
          {p.viewer?.followedBy && <span className="fd-chip">나를 팔로우함</span>}@{p.handle}
        </div>
        <div className="fd-prof-counts">
          <button onClick={() => push({ k: 'follows', actor: p.did, which: 'followers', name: p.displayName || p.handle })}>
            <b>{compact(followers)}</b> 팔로워
          </button>
          <button onClick={() => push({ k: 'follows', actor: p.did, which: 'follows', name: p.displayName || p.handle })}>
            <b>{compact(p.followsCount ?? 0)}</b> 팔로잉
          </button>
          <span>
            <b>{compact(p.postsCount ?? 0)}</b> 게시물
          </span>
        </div>
        {p.description && <RichText text={p.description} />}
      </div>
    </div>
  );
}

export function Profile({ actor, active, root = false }: { actor: string; active: boolean; root?: boolean }) {
  const { p, err } = useProfile(actor);
  const [tab, setTab] = useState<PTab>('posts');
  const isMe = !!p && p.did === myDid();
  const pagers = useMemo(() => {
    const a = () => bsky();
    const author = (filter: 'posts_and_author_threads' | 'posts_with_replies' | 'posts_with_media') =>
      makePager(async (cursor) => {
        const r = await a().getAuthorFeed({ actor, limit: 30, cursor, filter, includePins: filter === 'posts_and_author_threads' });
        return { items: r.data.feed, cursor: r.data.cursor };
      });
    return {
      posts: author('posts_and_author_threads'),
      replies: author('posts_with_replies'),
      media: author('posts_with_media'),
      likes: makePager(async (cursor) => {
        const r = await a().app.bsky.feed.getActorLikes({ actor, limit: 30, cursor });
        return { items: r.data.feed, cursor: r.data.cursor };
      }),
    };
  }, [actor]);
  const pager = pagers[tab];
  useEffect(() => {
    if (!pager.store.get().items.length) pager.load(true);
  }, [pager]);

  const title = p ? p.displayName || p.handle : '프로필';
  return (
    <div className="fd-screen-in">
      <ScreenHead title={title} back={!root}>{p && <span className="fd-shead-sub">게시물 {compact(p.postsCount ?? 0)}</span>}</ScreenHead>
      {err ? (
        <div className="fd-empty">{err}</div>
      ) : !p ? (
        <div className="fd-sentinel">
          <Spinner />
        </div>
      ) : (
        <FeedList
          key={tab}
          store={pager.store}
          active={active}
          refresh={() => pager.load(true)}
          more={() => pager.load(false)}
          emptyText={tab === 'likes' && !isMe ? '좋아요는 본인만 볼 수 있어요.' : '아직 글이 없어요.'}
          header={
            <>
              <Header p={p} />
              <div className="fd-tabs sub">
                {TABS.filter((t) => t.id !== 'likes' || isMe).map((t) => (
                  <button key={t.id} className={t.id === tab ? 'on' : ''} onClick={() => setTab(t.id)}>
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </>
          }
        />
      )}
    </div>
  );
}
