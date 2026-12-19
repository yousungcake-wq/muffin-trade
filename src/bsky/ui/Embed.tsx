import { useEffect, useRef, useState } from 'react';
import { AppBskyEmbedExternal, AppBskyEmbedImages, AppBskyEmbedRecord, AppBskyEmbedRecordWithMedia, AppBskyEmbedVideo, AppBskyFeedDefs } from '@atproto/api';
import { Avatar, RichText, hostOf, openLink, timeAgo } from './common';
import { BI } from './icons';
import { openLightbox, push } from '../nav';
import { addSource } from '../settings';
import { markDirty } from '../nav';
import { downloadVideo, videoSource } from '../download';

type EmbedView = AppBskyFeedDefs.PostView['embed'];

/** 미디어(사진 · 영상 · 링크)와 인용을 그린다. 인용 안에서는 compact */
export function Embed({ embed, compact = false, active = true }: { embed: EmbedView; compact?: boolean; active?: boolean }) {
  if (!embed) return null;
  if (AppBskyEmbedImages.isView(embed)) return <Images images={embed.images} compact={compact} />;
  if (AppBskyEmbedVideo.isView(embed)) return <Video view={embed} active={active} compact={compact} />;
  if (AppBskyEmbedExternal.isView(embed)) return <External ext={embed.external} compact={compact} />;
  if (AppBskyEmbedRecord.isView(embed)) return compact ? null : <Record rec={embed.record} />;
  if (AppBskyEmbedRecordWithMedia.isView(embed))
    return (
      <>
        <Embed embed={embed.media as EmbedView} compact={compact} active={active} />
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

function Images({ images, compact }: { images: AppBskyEmbedImages.ViewImage[]; compact: boolean }) {
  const open = (i: number) => (e: React.MouseEvent) => {
    e.stopPropagation();
    openLightbox({ images, index: i });
  };
  if (compact)
    return (
      <div className="fd-imgs compact">
        {images.slice(0, 4).map((im, i) => (
          <img key={i} src={im.thumb} alt={im.alt} loading="lazy" onClick={open(i)} />
        ))}
      </div>
    );
  if (images.length === 1) {
    const im = images[0];
    return (
      <div className="fd-img1" style={{ aspectRatio: String(ratioOf(im.aspectRatio)) }} onClick={open(0)}>
        <img src={im.thumb} alt={im.alt} loading="lazy" decoding="async" />
        {im.alt && <span className="fd-alt">ALT</span>}
      </div>
    );
  }
  return (
    <div className={'fd-imgs n' + Math.min(4, images.length)}>
      {images.slice(0, 4).map((im, i) => (
        <div key={i} className="fd-imgc" onClick={open(i)}>
          <img src={im.thumb} alt={im.alt} loading="lazy" decoding="async" />
          {im.alt && <span className="fd-alt">ALT</span>}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- 영상 (HLS)

let hlsMod: Promise<typeof import('hls.js')> | null = null;

function Video({ view, active, compact }: { view: AppBskyEmbedVideo.View; active: boolean; compact: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);

  // 화면 가까이 오면 그때 영상을 붙인다
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setNear(true);
        setVisible(e.intersectionRatio >= 0.6);
      },
      { threshold: [0, 0.6], rootMargin: '300px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!near || !el) return;
    // 크롬·안드로이드 웹뷰는 HLS 를 '될 수도(maybe)'라고 답하고 실제로는 못 튼다 → MSE 가 있으면 항상 hls.js
    const nativeHls = () => {
      el.src = view.playlist;
    };
    if (!('MediaSource' in window) && el.canPlayType('application/vnd.apple.mpegurl')) {
      nativeHls();
      return;
    }
    let hls: { destroy(): void } | null = null;
    let dead = false;
    (hlsMod ??= import('hls.js'))
      .then(({ default: Hls }) => {
        if (dead) return;
        if (!Hls.isSupported()) {
          if (el.canPlayType('application/vnd.apple.mpegurl')) return nativeHls();
          return setFailed(true);
        }
        const h = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 12 });
        h.loadSource(view.playlist);
        h.attachMedia(el);
        h.on(Hls.Events.ERROR, (_e, d) => d.fatal && setFailed(true));
        hls = h;
      })
      .catch(() => setFailed(true));
    return () => {
      dead = true;
      hls?.destroy();
    };
  }, [near, view.playlist]);

  // 보이는 동안만 (소리 없이) 자동 재생
  useEffect(() => {
    const el = ref.current;
    if (!el || !near) return;
    if (visible && active) el.play().catch(() => {});
    else el.pause();
  }, [visible, active, near]);

  const ratio = ratioOf(view.aspectRatio);
  return (
    <div className={'fd-video' + (compact ? ' compact' : '')} style={{ aspectRatio: String(ratio) }} onClick={(e) => e.stopPropagation()}>
      <video
        ref={ref}
        poster={view.thumbnail}
        muted={muted}
        loop
        playsInline
        preload="none"
        controls={!muted}
        aria-label={view.alt || '영상'}
        onClick={() => {
          const el = ref.current;
          if (!el) return;
          if (muted) {
            setMuted(false);
            el.play().catch(() => {});
          }
        }}
      />
      {muted && (
        <button className="fd-vbtn" onClick={() => (setMuted(false), ref.current?.play().catch(() => {}))} aria-label="소리 켜기">
          <BI.Mute size={16} />
        </button>
      )}
      {!compact && videoSource(view.playlist) && (
        <button
          className="fd-vdl"
          aria-label="영상 저장"
          onClick={() => downloadVideo(view.playlist, `bsky-${videoSource(view.playlist)!.cid.slice(-12)}.mp4`)}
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
