/**
 * 영상 연결(HLS) · 미리 받기
 *  - 크롬 · 안드로이드 웹뷰는 HLS 를 '될 수도(maybe)'라고 답하고 실제로는 못 튼다 → MSE 가 있으면 항상 hls.js
 *  - 미리 받기: 새로 받은 글의 사진(썸네일) · 프로필 사진을 낮은 우선순위로 먼저 받아 둔다
 */
import { useEffect, type RefObject } from 'react';
import { AppBskyEmbedImages, AppBskyEmbedRecordWithMedia, AppBskyEmbedVideo } from '@atproto/api';
import type { PostView } from '../algo';

let hlsMod: Promise<typeof import('hls.js')> | null = null;
export const loadHls = () => (hlsMod ??= import('hls.js'));

/** enabled 가 되면 영상 요소에 재생 주소를 붙인다. 끝나면 정리 */
export function useHls(ref: RefObject<HTMLVideoElement>, playlist: string, enabled: boolean, onFail: () => void, opts?: { start?: number; buffer?: number }) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const start = opts?.start ?? 0;
    const nativeHls = () => {
      el.src = playlist;
      if (start) el.currentTime = start;
    };
    if (!('MediaSource' in window) && el.canPlayType('application/vnd.apple.mpegurl')) {
      nativeHls();
      return;
    }
    let hls: { destroy(): void } | null = null;
    let dead = false;
    loadHls()
      .then(({ default: Hls }) => {
        if (dead) return;
        if (!Hls.isSupported()) {
          if (el.canPlayType('application/vnd.apple.mpegurl')) return nativeHls();
          return onFail();
        }
        const h = new Hls({ capLevelToPlayerSize: true, maxBufferLength: opts?.buffer ?? 8, startPosition: start || -1 });
        h.loadSource(playlist);
        h.attachMedia(el);
        h.on(Hls.Events.ERROR, (_e, d) => d.fatal && onFail());
        hls = h;
      })
      .catch(onFail);
    return () => {
      dead = true;
      hls?.destroy();
    };
  }, [enabled, playlist]);
}

const fetched = new Set<string>();
/** 그림 하나 미리 받기 (중복 없이, 낮은 우선순위) */
export function prefetch(url: string | undefined) {
  if (!url || fetched.has(url)) return;
  fetched.add(url);
  if (fetched.size > 3000) fetched.clear();
  const img = new Image();
  (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'low';
  img.decoding = 'async';
  img.src = url;
}

/** 글 묶음의 썸네일 · 프로필 사진 · 영상 첫 화면 미리 받기 */
export function prefetchPosts(posts: PostView[]) {
  for (const p of posts) {
    prefetch(p.author.avatar);
    let e = p.embed as unknown;
    if (AppBskyEmbedRecordWithMedia.isView(e)) e = (e as AppBskyEmbedRecordWithMedia.View).media;
    if (AppBskyEmbedImages.isView(e)) for (const im of (e as AppBskyEmbedImages.View).images.slice(0, 4)) prefetch(im.thumb);
    if (AppBskyEmbedVideo.isView(e)) {
      prefetch((e as AppBskyEmbedVideo.View).thumbnail);
      void loadHls(); // 재생기 코드도 미리
    }
  }
}
