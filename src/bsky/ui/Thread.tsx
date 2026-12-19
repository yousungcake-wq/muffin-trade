import { useEffect, useState } from 'react';
import { AppBskyFeedDefs } from '@atproto/api';
import { useStore } from '../../lib/store';
import { bsky } from '../auth';
import { hidden, postStates, stateOf } from '../feed';
import { nav, openCompose, pop, push } from '../nav';
import type { PostView } from '../algo';
import { Avatar, Spinner, compact, fullDate } from './common';
import { Scroller } from './FeedList';
import { PostActions, PostBody, PostCard } from './Post';
import { BI } from './icons';
import { FollowChip } from './People';

type TV = AppBskyFeedDefs.ThreadViewPost;

export function ScreenHead({ title, children, back = true }: { title: string; children?: React.ReactNode; back?: boolean }) {
  return (
    <div className={'fd-shead' + (back ? '' : ' root')}>
      {back && (
        <button className="fd-ic" onClick={pop} aria-label="뒤로">
          <BI.Back size={20} />
        </button>
      )}
      <b>{title}</b>
      <div className="fd-shead-r">{children}</div>
    </div>
  );
}

async function resolveUri(uri: string) {
  const m = uri.match(/^at:\/\/([^/]+)\/(.+)$/);
  if (!m || m[1].startsWith('did:')) return uri;
  const r = await bsky().resolveHandle({ handle: m[1] });
  return `at://${r.data.did}/${m[2]}`;
}

/** 답글 정렬: 원글 작성자 먼저, 그다음 좋아요 많은 순 */
function sortReplies(list: TV['replies'], op: string): TV[] {
  return ((list ?? []).filter((r) => AppBskyFeedDefs.isThreadViewPost(r) && !hidden((r as TV).post)) as TV[]).sort(
    (a, b) => Number(b.post.author.did === op) - Number(a.post.author.did === op) || (b.post.likeCount ?? 0) - (a.post.likeCount ?? 0),
  );
}

/** 답글 하나 + 그 아래로 이어지는 첫 답글 줄기 (최대 3단) */
function ReplyChain({ node, op, active, depth = 0 }: { node: TV; op: string; active: boolean; depth?: number }) {
  const kids = sortReplies(node.replies, op);
  const next = kids[0];
  const more = kids.length > 1 || (next && depth >= 2);
  return (
    <>
      <PostCard post={node.post} active={active} childLine={!!next && depth < 2} parentLine={depth > 0} />
      {next && depth < 2 && <ReplyChain node={next} op={op} active={active} depth={depth + 1} />}
      {more && (
        <button className="fd-morereplies" onClick={() => push({ k: 'thread', uri: node.post.uri })}>
          답글 더 보기
        </button>
      )}
    </>
  );
}

function MainPost({ p, active }: { p: PostView; active: boolean }) {
  const st = useStore(postStates, (m) => m[p.uri]);
  const s = st ?? stateOf(p, {});
  const rec = p.record as { createdAt?: string };
  return (
    <article className="fd-mainpost">
      <div className="fd-mp-head">
        <Avatar src={p.author.avatar} name={p.author.displayName || p.author.handle} size={46} onClick={() => push({ k: 'profile', actor: p.author.did })} />
        <button className="fd-name col" onClick={() => push({ k: 'profile', actor: p.author.did })}>
          <b>{p.author.displayName || p.author.handle}</b>
          <span>@{p.author.handle}</span>
        </button>
        <FollowChip author={p.author} />
      </div>
      <PostBody p={p} active={active} big />
      <div className="fd-mp-time">{fullDate(rec.createdAt ?? p.indexedAt)}</div>
      {(s.reposts || p.quoteCount || s.likes) > 0 && (
        <div className="fd-mp-stats">
          {s.reposts > 0 && (
            <span>
              <b>{compact(s.reposts)}</b> 리포스트
            </span>
          )}
          {(p.quoteCount ?? 0) > 0 && (
            <span>
              <b>{compact(p.quoteCount!)}</b> 인용
            </span>
          )}
          {s.likes > 0 && (
            <span>
              <b>{compact(s.likes)}</b> 좋아요
            </span>
          )}
        </div>
      )}
      <PostActions p={p} big />
    </article>
  );
}

export function Thread({ uri, active }: { uri: string; active: boolean }) {
  const [data, setData] = useState<TV | null>(null);
  const [err, setErr] = useState('');
  const [gen, setGen] = useState(0);
  // 답글을 쓰고 돌아오면 다시 받는다
  const composing = useStore(nav, (n) => !!n.compose);
  useEffect(() => {
    if (!composing && data) setGen((g) => g + 1);
  }, [composing]);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const r = await bsky().getPostThread({ uri: await resolveUri(uri), depth: 6, parentHeight: 30 });
        if (dead) return;
        const t = r.data.thread;
        if (AppBskyFeedDefs.isThreadViewPost(t)) setData(t);
        else setErr(AppBskyFeedDefs.isBlockedPost(t) ? '차단된 게시물이에요.' : '삭제되었거나 찾을 수 없는 게시물이에요.');
      } catch {
        if (!dead) setErr('게시물을 불러오지 못했어요.');
      }
    })();
    return () => {
      dead = true;
    };
  }, [uri, gen]);

  const parents: PostView[] = [];
  let missingParent = false;
  for (let n = data?.parent; n; ) {
    if (AppBskyFeedDefs.isThreadViewPost(n)) {
      parents.unshift(n.post);
      n = n.parent;
    } else {
      missingParent = true;
      break;
    }
  }

  return (
    <div className="fd-screen-in">
      <ScreenHead title="게시물" />
      <Scroller active={active} onRefresh={() => setGen((g) => g + 1)}>
        {err && <div className="fd-empty">{err}</div>}
        {!data && !err && (
          <div className="fd-sentinel">
            <Spinner />
          </div>
        )}
        {data && (
          <>
            {missingParent && <div className="fd-quote dim pad">이전 글을 볼 수 없어요</div>}
            {parents.map((p, i) => (
              <PostCard key={p.uri} post={p} active={active} childLine parentLine={i > 0} />
            ))}
            <MainPost p={data.post} active={active} />
            <button className="fd-replybox" onClick={() => openCompose({ reply: data.post })}>
              <BI.Reply size={16} /> 답글 쓰기…
            </button>
            {sortReplies(data.replies, data.post.author.did).map((r) => (
              <ReplyChain key={r.post.uri} node={r} op={data.post.author.did} active={active} />
            ))}
            <div className="fd-endnote" />
          </>
        )}
      </Scroller>
    </div>
  );
}
