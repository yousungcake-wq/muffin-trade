/**
 * 영상 다운로드
 *  - Bluesky 영상 재생 주소(…/watch/{did}/{cid}/playlist.m3u8)에서 작성자 DID 와 원본 파일 CID 를 꺼내
 *    작성자 PDS 의 com.atproto.sync.getBlob 으로 올린 그대로의 mp4 를 받는다.
 *  - 앱: 시스템 다운로드 관리자 → 다운로드/MuffinX 폴더 (알림 표시). 처음엔 모든 파일 접근 권한을 묻는다.
 *  - 웹: 받아서 브라우저 다운로드
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { createStore } from '../lib/store';
import { toast } from '../engine/store';

const native = Capacitor.isNativePlatform();
const Files = registerPlugin<{
  hasAllFiles(): Promise<{ granted: boolean }>;
  requestAllFiles(): Promise<void>;
  download(o: { url: string; name: string; mime: string }): Promise<{ id: number }>;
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

/** 재생 주소 → { did, cid } */
export function videoSource(playlist: string): { did: string; cid: string } | null {
  const m = playlist.match(/\/watch\/([^/]+)\/([^/]+)\//);
  if (!m) return null;
  return { did: decodeURIComponent(m[1]), cid: decodeURIComponent(m[2]) };
}

const pdsCache = new Map<string, string>();
export async function pdsOf(did: string): Promise<string> {
  const hit = pdsCache.get(did);
  if (hit) return hit;
  const url = did.startsWith('did:web:') ? `https://${did.slice(8)}/.well-known/did.json` : `https://plc.directory/${did}`;
  const doc = (await (await fetch(url)).json()) as { service?: { id: string; type: string; serviceEndpoint: string }[] };
  const svc = doc.service?.find((s) => s.id === '#atproto_pds' || s.type === 'AtprotoPersonalDataServer');
  if (!svc) throw new Error('no pds');
  pdsCache.set(did, svc.serviceEndpoint);
  return svc.serviceEndpoint;
}

export function blobUrl(pds: string, did: string, cid: string) {
  return `${pds.replace(/\/$/, '')}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`;
}

async function save(playlist: string, name: string) {
  const src = videoSource(playlist);
  if (!src) throw new Error('bad playlist');
  const url = blobUrl(await pdsOf(src.did), src.did, src.cid);
  if (native) {
    await Files.download({ url, name, mime: 'video/mp4' });
    toast({ kind: 'success', text: '다운로드를 시작했어요 · 다운로드/MuffinX 폴더' });
    return;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error('http ' + r.status);
  const blob = await r.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  toast({ kind: 'success', text: '영상을 저장했어요' });
}

/** 영상 받기. 앱에서 권한이 없으면 먼저 안내 (설정으로 가거나 그냥 받기) */
export async function downloadVideo(playlist: string, name: string) {
  const run = () =>
    save(playlist, name).catch((e) => {
      console.warn('[bsky] download', e);
      toast({ kind: 'danger', text: '영상을 받지 못했어요' });
    });
  if (native && !(await hasAllFiles())) {
    filesAsk.set({ why: 'download', then: run });
    return;
  }
  run();
}
