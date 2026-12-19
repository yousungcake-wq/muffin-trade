/**
 * 미디어 저장 (사진 · 영상 · 계정 전체)
 *  - 사진 주소(…/plain/{did}/{cid}@jpeg)와 영상 재생 주소(…/watch/{did}/{cid}/…)에서 작성자 DID 와 원본 CID 를 꺼내
 *    작성자 PDS 의 com.atproto.sync.getBlob 으로 올린 그대로의 파일을 받는다.
 *  - 앱: 시스템 다운로드 관리자 → 다운로드/MuffinX(/계정) 폴더 (알림 표시). 모든 파일 접근 권한을 먼저 묻는다.
 *  - 웹: 받아서 브라우저 다운로드
 *  - 저장한 글은 학습(+2)하고, 사용 기록에는 주소(링크)만 남긴다.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { AppBskyEmbedImages, AppBskyEmbedRecordWithMedia, AppBskyEmbedVideo } from '@atproto/api';
import { createStore } from '../lib/store';
import { toast } from '../engine/store';
import { logAct } from '../records/activity';
import { isAdult, tagsOf, type PostView } from './algo';
import { adultSignal, learn } from './memory';
import { bsky } from './auth';
import { postInfo, wordsOfPost } from './feed';

const native = Capacitor.isNativePlatform();
const Files = registerPlugin<{
  hasAllFiles(): Promise<{ granted: boolean }>;
  requestAllFiles(): Promise<void>;
  download(o: { url: string; name: string; mime: string; folder?: string }): Promise<{ id: number }>;
}>('WebPanel');

/** 권한 안내 창: enter = 피드 처음 열 때, download = 받기 직전 */
export const filesAsk = createStore<null | { why: 'enter' | 'download'; then?: () => void }>(null);
const ASKED = 'mx-bsky:files-asked';

export async function hasAllFiles() {
  if (!native) return true;
  try {
    return (await Files.hasAllFiles()).granted;
  } catch {
    return true; // 예전 APK: 묻지 않는다
  }
}

/** 피드를 처음 열 때 한 번 묻는다 (거절해도 다시 조르지 않음) */
export async function askFilesOnEnter() {
  if (!native || localStorage.getItem(ASKED)) return;
  if (await hasAllFiles()) return;
  localStorage.setItem(ASKED, '1');
  filesAsk.set({ why: 'enter' });
}

export function requestAllFiles() {
  Files.requestAllFiles().catch(() => {});
}

/** 앱에서 권한이 없으면 안내를 띄우고(설정 열기 · 권한 없이 받기) 고른 뒤에 run */
async function withPermission(run: () => void) {
  if (native && !(await hasAllFiles())) return filesAsk.set({ why: 'download', then: run });
  run();
}

/** 재생 주소 → { did, cid } */
export function videoSource(playlist: string): { did: string; cid: string } | null {
  const m = playlist.match(/\/watch\/([^/]+)\/([^/]+)\//);
  if (!m) return null;
  return { did: decodeURIComponent(m[1]), cid: decodeURIComponent(m[2]) };
}
/** 사진 주소 → { did, cid } */
export function imageSource(url: string): { did: string; cid: string } | null {
  const m = url.match(/\/plain\/([^/]+)\/([^@/?]+)/);
  if (!m) return null;
  return { did: decodeURIComponent(m[1]), cid: decodeURIComponent(m[2]) };
}

const pdsCache = new Map<string, Promise<string>>();
export function pdsOf(did: string): Promise<string> {
  let p = pdsCache.get(did);
  if (!p) {
    p = (async () => {
      const url = did.startsWith('did:web:') ? `https://${did.slice(8)}/.well-known/did.json` : `https://plc.directory/${did}`;
      const doc = (await (await fetch(url)).json()) as { service?: { id: string; type: string; serviceEndpoint: string }[] };
      const svc = doc.service?.find((s) => s.id === '#atproto_pds' || s.type === 'AtprotoPersonalDataServer');
      if (!svc) throw new Error('no pds');
      return svc.serviceEndpoint;
    })();
    p.catch(() => pdsCache.delete(did));
    pdsCache.set(did, p);
  }
  return p;
}

export function blobUrl(pds: string, did: string, cid: string) {
  return `${pds.replace(/\/$/, '')}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`;
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };

export interface Media {
  did: string;
  cid: string;
  mime: string;
  name: string;
  /** 기록용 글 주소 */
  post: string;
}

/** 글 하나의 사진 · 영상 (원본 형식은 글 기록에서) */
export function mediaOfPost(p: PostView): Media[] {
  const out: Media[] = [];
  const rec = p.record as { embed?: { images?: { image?: { mimeType?: string } }[]; media?: { images?: { image?: { mimeType?: string } }[]; video?: { mimeType?: string } }; video?: { mimeType?: string } } };
  const recImages = rec.embed?.images ?? rec.embed?.media?.images ?? [];
  const recVideo = rec.embed?.video ?? rec.embed?.media?.video;
  const rkey = p.uri.split('/').pop() ?? '';
  const base = `${p.author.handle}-${rkey}`;
  const link = postInfo(p).url;
  let e = p.embed as PostView['embed'] | AppBskyEmbedRecordWithMedia.View['media'];
  if (AppBskyEmbedRecordWithMedia.isView(e)) e = (e as AppBskyEmbedRecordWithMedia.View).media;
  if (AppBskyEmbedImages.isView(e))
    (e as AppBskyEmbedImages.View).images.forEach((im, i) => {
      const src = imageSource(im.fullsize);
      if (!src) return;
      const mime = recImages[i]?.image?.mimeType ?? 'image/jpeg';
      out.push({ ...src, mime, name: `${base}-${i + 1}.${EXT[mime] ?? 'jpg'}`, post: link });
    });
  if (AppBskyEmbedVideo.isView(e)) {
    const src = videoSource((e as AppBskyEmbedVideo.View).playlist);
    const mime = recVideo?.mimeType ?? 'video/mp4';
    if (src) out.push({ ...src, mime, name: `${base}.${EXT[mime] ?? 'mp4'}`, post: link });
  }
  return out;
}

async function saveOne(m: Media, folder?: string) {
  const url = blobUrl(await pdsOf(m.did), m.did, m.cid);
  logAct('bsky-save', { post: m.post, file: url, name: m.name });
  if (native) {
    await Files.download({ url, name: m.name, mime: m.mime, folder });
    return;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error('http ' + r.status);
  const blob = await r.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = m.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

const where = () => (native ? ' · 다운로드/MuffinX 폴더' : '');

/** 글 하나의 미디어 저장 (+ 학습) */
export function downloadPost(p: PostView, only?: number) {
  void withPermission(async () => {
    let list = mediaOfPost(p);
    if (only !== undefined) list = list.slice(only, only + 1);
    if (!list.length) return toast({ kind: 'warn', text: '저장할 미디어가 없어요' });
    learn(p.author.did, tagsOf(p), 2, wordsOfPost(p));
    if (isAdult(p)) adultSignal('save');
    try {
      for (const m of list) await saveOne(m);
      toast({ kind: 'success', text: (native ? '다운로드를 시작했어요' : '저장했어요') + where() });
    } catch (e) {
      console.warn('[bsky] download', e);
      toast({ kind: 'danger', text: '미디어를 받지 못했어요' });
    }
  });
}

/** 글 없이 영상만 (인용 안 영상 등) */
export function downloadVideo(playlist: string, name: string) {
  const src = videoSource(playlist);
  if (!src) return;
  void withPermission(() =>
    saveOne({ ...src, mime: 'video/mp4', name, post: playlist }).then(
      () => toast({ kind: 'success', text: (native ? '다운로드를 시작했어요' : '저장했어요') + where() }),
      () => toast({ kind: 'danger', text: '영상을 받지 못했어요' }),
    ),
  );
}

/** 글 없이 사진만 */
export function downloadImage(fullsize: string) {
  const src = imageSource(fullsize);
  if (!src) return;
  void withPermission(() =>
    saveOne({ ...src, mime: 'image/jpeg', name: `bsky-${src.cid.slice(-12)}.jpg`, post: fullsize }).then(
      () => toast({ kind: 'success', text: (native ? '다운로드를 시작했어요' : '저장했어요') + where() }),
      () => toast({ kind: 'danger', text: '사진을 받지 못했어요' }),
    ),
  );
}

// ---------------------------------------------------------------- 계정 전체 미디어

export interface Bulk {
  handle: string;
  phase: 'scan' | 'save' | 'done' | 'error';
  posts: number;
  total: number;
  saved: number;
  failed: number;
}
export const bulk = createStore<Bulk | null>(null);
let cancelBulk = false;
export function stopBulk() {
  cancelBulk = true;
}
export const closeBulk = () => bulk.set(null);

/** 그 계정이 직접 올린 글의 사진 · 영상을 전부 (리포스트 제외) */
export function downloadAccount(did: string, handle: string) {
  void withPermission(async () => {
    cancelBulk = false;
    const set = (p: Partial<Bulk>) => bulk.set((b) => (b ? { ...b, ...p } : b));
    bulk.set({ handle, phase: 'scan', posts: 0, total: 0, saved: 0, failed: 0 });
    logAct('bsky-save-all', { handle, did });
    const list: Media[] = [];
    try {
      let cursor: string | undefined;
      let posts = 0;
      do {
        const r = await bsky().getAuthorFeed({ actor: did, limit: 100, cursor, filter: 'posts_with_media' });
        for (const it of r.data.feed) {
          if (it.reason || it.post.author.did !== did) continue;
          posts++;
          list.push(...mediaOfPost(it.post));
        }
        cursor = r.data.cursor;
        set({ posts, total: list.length });
      } while (cursor && !cancelBulk && posts < 5000);
      set({ phase: 'save' });
      const folder = handle.replace(/[^A-Za-z0-9._-]/g, '_');
      let saved = 0;
      let failed = 0;
      for (const m of list) {
        if (cancelBulk) break;
        try {
          await saveOne(m, folder);
          saved++;
        } catch {
          failed++;
        }
        set({ saved, failed });
        // 웹은 브라우저가 연속 다운로드를 막지 않게 조금씩
        if (!native) await new Promise((r) => setTimeout(r, 350));
      }
      set({ phase: 'done' });
    } catch (e) {
      console.warn('[bsky] bulk', e);
      set({ phase: 'error' });
    }
  });
}
