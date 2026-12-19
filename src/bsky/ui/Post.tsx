import { memo, useEffect, useRef, useState } from 'react';
import { AppBskyFeedDefs, moderatePost } from '@atproto/api';
import { useStore } from '../../lib/store';
import type { FeedItem, PostView } from '../algo';
import { isAdult, tagsOf } from '../algo';
import { postStates, stateOf, toggleLike, toggleRepost, undoDismiss } from '../feed';
import { adultSignal, dismissed, learn, markSeen, silenced } from '../memory';
import { openCompose, openSheet, push } from '../nav';
import { moderation } from '../prefs';
import { Avatar, RichText, compact, timeAgo } from './common';
import { Embed } from './Embed';
import { BI } from './icons';

type Rec = { text?: string; facets?: never; createdAt?: string; reply?: unknown };

export function openThread(p: PostView) {
  learn(p.author.did, tagsOf(p), 0.3);
  if (isAdult(p)) adultSignal('open');
  push({ k: 'thread', uri: p.uri });
}
export function openProfile(actor: string) {
  push({ k: 'profile', actor });
}

/** 라벨이 남아 가려야 하는 경우(시스템 라벨 · 지역 제한 등)만 */
function blurOf(p: PostView) {
  if (!moderation) return null;
  try {
    const d = moderatePost(p, moderation);
    const media = d.ui('contentMedia');
    const content = d.ui('contentView');
    const cause = (media.blur ? media.blurs[0] : content.blur ? content.blurs[0] : null) as { type: string; labelDef?: { identifier: string } } | null;
    if (!cause) return null;
    return { media: media.blur, content: content.blur, why: cause.labelDef?.identifier ?? cause.type };
  } catch {
    return null;
  }
}

function Actions({ p, big = false }: { p: PostView; big?: boolean }) {
  const st = useStore(postStates, (m) => m[p.uri]);
  const s = st ?? stateOf(p, {});
  const [pop, setPop] = useState(false);
  const size = big ? 22 : 18;
  return (
    <div className={'fd-acts' + (big ? ' big' : '')} onClick={(e) => e.stopPropagation()}>
      <button aria-label="답글" onClick={() => openCompose({ reply: p })}>
        <BI.Reply size={size} />
        {!big && <span>{(p.replyCount ?? 0) > 0 ? compact(p.replyCount!) : ''}</span>}
      </button>
      <button aria-label="리포스트" className={s.repost ? 'rp on' : 'rp'} onClick={() => toggleRepost(p)}>
        <BI.Repost size={size} />
        {!big && <span>{s.reposts > 0 ? compact(s.reposts) : ''}</span>}
      </button>
      <button
        aria-label="좋아요"
        className={(s.like ? 'lk on' : 'lk') + (pop ? ' pop' : '')}
        onClick={() => {
          if (!s.like) {
            setPop(true);
            setTimeout(() => setPop(false), 450);
          }
          toggleLike(p);
        }}
      >
        {s.like ? <BI.HeartFill size={size} /> : <BI.Heart size={size} />}
        {!big && <span>{s.likes > 0 ? compact(s.likes) : ''}</span>}
      </button>
      <button
        aria-label="공유"
        onClick={() => {
          const rkey = p.uri.split('/').pop();
          const url = `https://bsky.app/profile/${p.author.handle}/post/${rkey}`;
          if (navigator.share) navigator.share({ url }).catch(() => {});
          else navigator.clipboard?.writeText(url).catch(() => {});
        }}
      >
        <BI.Share size={size} />
      </button>
    </div>
  );
}
export { Actions as PostActions };

/** 본문 + 미디어 (가림 처리 포함) */
export function PostBody({ p, active, big = false }: { p: PostView; active: boolean; big?: boolean }) {
  const rec = p.record as Rec;
  const blur = blurOf(p);
  const [show, setShow] = useState(false);
  const hideContent = blur?.content && !show;
  const hideMedia = blur && (blur.media || blur.content) && !show;
  return (
    <>
      {hideContent ? null : rec.text ? <RichText text={rec.text} facets={rec.facets} className={big ? 'big' : ''} /> : null}
      {blur && !show ? (
        <button
          className="fd-warn"
          onClick={(e) => {
            e.stopPropagation();
            setShow(true);
          }}
        >
          <span>{hideContent ? '가려진 글' : '민감한 미디어'} · {blur.why}</span>
          <b>보기</b>
        </button>
      ) : null}
      {!hideMedia && p.embed && <Embed embed={p.embed} active={active} post={p} />}
    </>
  );
}

function Head({ p, time }: { p: PostView; time: string }) {
  const name = p.author.displayName || p.author.handle;
  return (
    <div className="fd-ph">
      <button
        className="fd-name"
        onClick={(e) => {
          e.stopPropagation();
          openProfile(p.author.did);
        }}
      >
        <b>{name}</b>
        <span>@{p.author.handle}</span>
      </button>
      <span className="fd-time">· {timeAgo(time)}</span>
      <button
        className="fd-more"
        aria-label="더보기"
        onClick={(e) => {
          e.stopPropagation();
          openSheet(p);
        }}
      >
        <BI.More size={16} />
      </button>
    </div>
  );
}

/** 목록 한 칸. parentLine: 아래 글과 이어지는 스레드 줄 */
export const PostCard = memo(function PostCard({
  item,
  post,
  active = true,
  trackSeen = false,
  parentLine = false,
  childLine = false,
}: {
  item?: FeedItem;
  post?: PostView;
  active?: boolean;
  trackSeen?: boolean;
  parentLine?: boolean;
  childLine?: boolean;
}) {
  const p = (post ?? item!.post) as PostView;
  const rec = p.record as Rec;
  const ref = useRef<HTMLElement>(null);
  const gone = useStore(dismissed, (m) => !!m[p.uri]);
  const quiet = useStore(silenced, (m) => m[p.author.did]);

  // 화면에 0.6초 이상 보이면 '본 글'
  useEffect(() => {
    const el = ref.current;
    if (!trackSeen || !el) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      ([e]) => {
        clearTimeout(t);
        if (e.isIntersecting) t = setTimeout(() => markSeen(p.uri) && isAdult(p) && adultSignal('seen'), 600);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      clearTimeout(t);
      io.disconnect();
    };
  }, [trackSeen, p.uri]);

  const reason = item?.reason;
  const repostBy = AppBskyFeedDefs.isReasonRepost(reason) ? reason.by : null;
  const pinned = AppBskyFeedDefs.isReasonPin(reason);
  const parent = item?.reply?.parent;
  const parentPost = parent && AppBskyFeedDefs.isPostView(parent) ? parent : null;
  const replyTo = !parentPost && rec.reply && parent && 'author' in parent ? (parent as PostView).author : null;

  if (gone || quiet)
    return (
      <div className="fd-gone">
        <span>{quiet ? `${quiet} · ${p.author.handle}` : '관심 없음으로 숨겼어요'}</span>
        {!quiet && (
          <button className="fd-link" onClick={() => undoDismiss(p)}>
            되돌리기
          </button>
        )}
      </div>
    );

  return (
    <>
      {parentPost && !parentLine && <PostCard post={parentPost} active={active} childLine />}
      <article ref={ref} className={'fd-post' + (childLine ? ' has-child' : '') + (parentPost || parentLine ? ' has-parent' : '')} onClick={() => openThread(p)}>
        {(repostBy || pinned) && (
          <div className="fd-reason">
            {repostBy ? (
              <>
                <BI.Repost size={13} />
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    openProfile(repostBy.did);
                  }}
                >
                  {repostBy.displayName || repostBy.handle}
                </button>
                님이 리포스트함
              </>
            ) : (
              <>📌 고정됨</>
            )}
          </div>
        )}
        <div className="fd-row">
          <div className="fd-left">
            {(parentPost || parentLine) && <i className="fd-line up" />}
            <Avatar src={p.author.avatar} name={p.author.displayName || p.author.handle} onClick={() => openProfile(p.author.did)} />
            {childLine && <i className="fd-line down" />}
          </div>
          <div className="fd-main">
            <Head p={p} time={rec.createdAt ?? p.indexedAt} />
            {replyTo && (
              <div className="fd-replyto">
                <BI.Reply size={12} /> {replyTo.displayName || replyTo.handle} 님에게 답글
              </div>
            )}
            <PostBody p={p} active={active} />
            <Actions p={p} />
          </div>
        </div>
      </article>
    </>
  );
});
