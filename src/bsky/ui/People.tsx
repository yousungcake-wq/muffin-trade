import type { AppBskyActorDefs } from '@atproto/api';
import { useStore } from '../../lib/store';
import { myDid } from '../auth';
import { follows, toggleFollow } from '../feed';
import { push } from '../nav';
import { Avatar, Spinner } from './common';
import { useEffect, useState } from 'react';
import { bsky } from '../auth';
import { Scroller } from './FeedList';
import { ScreenHead } from './Thread';

type P = AppBskyActorDefs.ProfileView | AppBskyActorDefs.ProfileViewBasic;

/** 사람 한 줄 (검색 결과 · 추천 · 새 대화) */
export function PersonRow({ p, onPick, follow = true }: { p: P; onPick?: (p: P) => void; follow?: boolean }) {
  const over = useStore(follows, (m) => m[p.did]);
  const cur = over !== undefined ? over : p.viewer?.following;
  const desc = (p as AppBskyActorDefs.ProfileView).description;
  return (
    <div className="fd-person" onClick={() => (onPick ? onPick(p) : push({ k: 'profile', actor: p.did }))}>
      <Avatar src={p.avatar} name={p.displayName || p.handle} size={44} />
      <div className="fd-person-b">
        <b>{p.displayName || p.handle}</b>
        <span>
          {p.viewer?.followedBy && <em className="fd-chip">나를 팔로우함</em>}@{p.handle}
        </span>
        {desc && <p>{desc}</p>}
      </div>
      {follow && p.did !== myDid() && (
        <button
          className={'fd-btn sm ' + (cur ? 'ghost' : 'blue')}
          onClick={(e) => {
            e.stopPropagation();
            toggleFollow(p.did, cur || undefined);
          }}
        >
          {cur ? '팔로잉' : '팔로우'}
        </button>
      )}
    </div>
  );
}

/** 글 안의 팔로우 / 팔로잉 버튼 (누르면 바로 바뀜) */
export function FollowChip({ author }: { author: { did: string; viewer?: { following?: string } } }) {
  const over = useStore(follows, (m) => m[author.did]);
  const cur = over !== undefined ? over : author.viewer?.following;
  if (author.did === myDid()) return null;
  return (
    <button
      className={'fd-btn sm ' + (cur ? 'ghost' : 'blue')}
      onClick={(e) => {
        e.stopPropagation();
        toggleFollow(author.did, cur || undefined);
      }}
    >
      {cur ? '팔로잉' : '팔로우'}
    </button>
  );
}

/** 팔로워 · 팔로잉 목록 */
export function FollowsScreen({ actor, which, name, active }: { actor: string; which: 'followers' | 'follows'; name: string; active: boolean }) {
  const [list, setList] = useState<P[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = async (more: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const a = bsky();
      const r =
        which === 'followers'
          ? await a.getFollowers({ actor, limit: 60, cursor: more ? cursor : undefined }).then((x) => ({ items: x.data.followers, cursor: x.data.cursor }))
          : await a.getFollows({ actor, limit: 60, cursor: more ? cursor : undefined }).then((x) => ({ items: x.data.follows, cursor: x.data.cursor }));
      setList((l) => (more && l ? [...l, ...r.items.filter((x) => !l.some((y) => y.did === x.did))] : r.items));
      setCursor(r.cursor);
    } catch {
      setErr('목록을 불러오지 못했어요.');
    }
    setBusy(false);
  };
  useEffect(() => {
    load(false);
  }, [actor, which]);
  return (
    <div className="fd-screen-in">
      <ScreenHead title={`${name} · ${which === 'followers' ? '팔로워' : '팔로잉'}`} />
      <Scroller active={active}>
        {err && <div className="fd-empty">{err}</div>}
        {!list && !err && (
          <div className="fd-sentinel">
            <Spinner />
          </div>
        )}
        {list && !list.length && <div className="fd-empty">아직 아무도 없어요.</div>}
        {list?.map((p) => <PersonRow key={p.did} p={p} />)}
        {cursor && list && (
          <button className="fd-morereplies" onClick={() => load(true)} disabled={busy}>
            {busy ? '불러오는 중…' : '더 보기'}
          </button>
        )}
        <div className="fd-endnote" />
      </Scroller>
    </div>
  );
}
