import { useEffect, useRef, useState } from 'react';
import { AppBskyEmbedExternal, AppBskyEmbedImages, AppBskyEmbedRecord, AppBskyEmbedRecordWithMedia, AppBskyEmbedVideo, AppBskyFeedDefs } from '@atproto/api';
import { Avatar, RichText, hostOf, openLink, timeAgo } from './common';
import { BI } from './icons';
import { nav, openLightbox, openPlayer, push, markDirty } from '../nav';
import { addSource } from '../settings';
import { downloadPost, downloadVideo, videoSource } from '../download';
import { useStore } from '../../lib/store';
import { isAdult, type PostView } from '../algo';
import { adultSignal } from '../memory';
import { prefetch, useHls } from './media';

type EmbedView = AppBskyFeedDefs.PostView['embed'];

/** 미디어(사진 · 영상 · 링크)와 인용을 그린다. 인용 안에서는 compact. post 가 있으면 저장 · 학습에 쓴다 */
export function Embed({ embed, compact = false, active = true, post }: { embed: EmbedView; compact?: boolean; active?: boolean; post?: PostView }) {
  if (!embed) return null;
  if (AppBskyEmbedImages.isView(embed)) return <Images images={embed.images} compact={compact} post={post} />;
  if (AppBskyEmbedVideo.isView(embed)) return <Video view={embed} active={active} compact={compact} post={post} />;
  if (AppBskyEmbedExternal.isView(embed)) return <External ext={embed.external} compact={compact} />;
  if (AppBskyEmbedRecord.isView(embed)) return compact ? null : <Record rec={embed.record} />;
  if (AppBskyEmbedRecordWithMedia.isView(embed))
    return (
      <>
        <Embed embed={embed.media as EmbedView} compact={compact} active={active} post={post} />
        {!compact && <Record rec={embed.record.record} />}
      </>
    );
  return null;
}

// ---------------------------------------------------------------- 사진

function ratioOf(a?: { width: number; height: number }) {
  if (!a || !a.width || !a.height) return 1;
  return Math.min(2.5, Math.max(0.75, a.width / a.height));
}

function Images({ images, compact, post }: { images: AppBskyEmbedImages.ViewImage[]; compact: boolean; post?: PostView }) {
  const open = (i: number) => (e: React.MouseEvent) => {
    e.stopPropagation();
    if (post && isAdult(post)) adultSignal('view');
    openLightbox({ images, index: i, post });
  };
  // 누르는 순간 큰 사진을 받기 시작
  const warm = (i: number) => () => prefetch(images[i]?.fullsize);
  if (compact)
    return (
      <div className="fd-imgs compact">
        {images.slice(0, 4).map((im, i) => (
          <img key={i} src={im.thumb} alt={im.alt} loading="lazy" onPointerDown={warm(i)} onClick={open(i)} />
        ))}
      </div>
    );
  if (images.length === 1) {
    const im = images[0];
    return (
      <div className="fd-img1" style={{ aspectRatio: String(ratioOf(im.aspectRatio)) }} onPointerDown={warm(0)} onClick={open(0)}>
        <img src={im.thumb} alt={im.alt} loading="lazy" decoding="async" />
        {im.alt && <span className="fd-alt">ALT</span>}
      </div>
    );
  }
  return (
    <div className={'fd-imgs n' + Math.min(4, images.length)}>
      {images.slice(0, 4).map((im, i) => (
        <div key={i} className="fd-imgc" onPointerDown={warm(i)} onClick={open(i)}>
          <img src={im.thumb} alt={im.alt} loading="lazy" decoding="async" />
          {im.alt && <span className="fd-alt">ALT</span>}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- 영상 (목록 안: 소리 없이 자동 재생, 누르면 전용 재생기)

function Video({ view, active, compact, post }: { view: AppBskyEmbedVideo.View; active: boolean; compact: boolean; post?: PostView }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const playerOpen = useStore(nav, (n) => !!n.player);

  // 화면 가까이(약 두 화면 앞) 오면 미리 붙여서 첫 부분을 받아 둔다
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setNear(true);
        setVisible(e.intersectionRatio >= 0.6);
      },
      { threshold: [0, 0.6], rootMargin: '1400px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useHls(ref, view.playlist, near, () => setFailed(true), { buffer: 6 });

  // 보이는 동안만 (소리 없이) 자동 재생, 전용 재생기가 열리면 멈춤
  useEffect(() => {
    const el = ref.current;
    if (!el || !near) return;
    if (visible && active && !playerOpen) el.play().catch(() => {});
    else el.pause();
  }, [visible, active, near, playerOpen]);

  const ratio = ratioOf(view.aspectRatio);
  const openFull = () => (post && isAdult(post) && adultSignal('view'), openPlayer({ playlist: view.playlist, thumb: view.thumbnail, ratio: view.aspectRatio ? view.aspectRatio.width / view.aspectRatio.height : 16 / 9, post, start: ref.current?.currentTime ?? 0 }));
  return (
    <div
      className={'fd-video' + (compact ? ' compact' : '')}
      style={{ aspectRatio: String(ratio) }}
      onClick={(e) => {
        e.stopPropagation();
        openFull();
      }}
    >
      <video ref={ref} poster={view.thumbnail} muted loop playsInline preload="none" aria-label={view.alt || '영상'} />
      <span className="fd-vplay">
        <BI.Expand size={15} />
      </span>
      {!compact && (post || videoSource(view.playlist)) && (
        <button
          className="fd-vdl"
          aria-label="영상 저장"
          onClick={(e) => {
            e.stopPropagation();
            if (post) downloadPost(post);
            else downloadVideo(view.playlist, `bsky-${videoSource(view.playlist)!.cid.slice(-12)}.mp4`);
          }}
        >
          <BI.Download size={16} />
        </button>
      )}
      {failed && <div className="fd-vfail">영상을 재생할 수 없어요</div>}
    </div>
  );
}

// ---------------------------------------------------------------- 링크 카드

function External({ ext, compact }: { ext: AppBskyEmbedExternal.ViewExternal; compact: boolean }) {
  const host = hostOf(ext.uri);
  // Tenor GIF 는 그림으로
  if (host === 'media.tenor.com') {
    const u = new URL(ext.uri);
    const w = Number(u.searchParams.get('ww')) || 1;
    const h = Number(u.searchParams.get('hh')) || 1;
    return (
      <div className="fd-img1 gif" style={{ aspectRatio: String(ratioOf({ width: w, height: h })) }} onClick={(e) => e.stopPropagation()}>
        <img src={ext.uri} alt={ext.title} loading="lazy" />
      </div>
    );
  }
  return (
    <a
      className={'fd-ext' + (compact ? ' compact' : '')}
      href={ext.uri}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openLink(ext.uri);
      }}
    >
      {ext.thumb && !compact && <img src={ext.thumb} alt="" loading="lazy" />}
      <div className="fd-ext-b">
        {ext.title && <b>{ext.title}</b>}
        {ext.description && !compact && <p>{ext.description}</p>}
        <span className="fd-ext-h">
          <BI.Globe size={12} />
          {host}
        </span>
      </div>
    </a>
  );
}

// ---------------------------------------------------------------- 인용 · 피드 카드

function Record({ rec }: { rec: AppBskyEmbedRecord.View['record'] }) {
  if (AppBskyEmbedRecord.isViewRecord(rec)) {
    const v = rec.value as { text?: string; facets?: never; createdAt?: string };
    return (
      <div
        className="fd-quote"
        onClick={(e) => {
          e.stopPropagation();
          push({ k: 'thread', uri: rec.uri });
        }}
      >
        <div className="fd-q-head">
          <Avatar src={rec.author.avatar} name={rec.author.displayName || rec.author.handle} size={18} />
          <b>{rec.author.displayName || rec.author.handle}</b>
          <span>@{rec.author.handle}</span>
          <span>· {timeAgo(v.createdAt ?? rec.indexedAt)}</span>
        </div>
        {v.text && <RichText text={v.text} facets={v.facets} className="q" />}
        {rec.embeds?.[0] && <Embed embed={rec.embeds[0] as EmbedView} compact />}
      </div>
    );
  }
  if (AppBskyFeedDefs.isGeneratorView(rec)) return <FeedCard g={rec} />;
  if (AppBskyEmbedRecord.isViewNotFound(rec)) return <div className="fd-quote dim">삭제된 게시물이에요</div>;
  if (AppBskyEmbedRecord.isViewBlocked(rec)) return <div className="fd-quote dim">차단된 게시물이에요</div>;
  if (AppBskyEmbedRecord.isViewDetached(rec)) return <div className="fd-quote dim">작성자가 인용을 해제했어요</div>;
  return null;
}

export function FeedCard({ g }: { g: AppBskyFeedDefs.GeneratorView }) {
  const [added, setAdded] = useState(false);
  return (
    <div className="fd-quote fd-feedcard" onClick={(e) => e.stopPropagation()}>
      <div className="fd-fc-top">
        <Avatar src={g.avatar} name={g.displayName} size={36} />
        <div>
          <b>{g.displayName}</b>
          <span>피드 · @{g.creator.handle}</span>
        </div>
        <button
          className={'fd-pill' + (added ? ' on' : '')}
          onClick={() => {
            addSource({ kind: 'feed', label: g.displayName, uri: g.uri, weight: 2 });
            markDirty(true);
            setAdded(true);
          }}
        >
          {added ? <BI.Check size={14} /> : <BI.Plus size={14} />}
          {added ? '추가됨' : '맞춤에 추가'}
        </button>
      </div>
      {g.description && <p>{g.description}</p>}
    </div>
  );
}
