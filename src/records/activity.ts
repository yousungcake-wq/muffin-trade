/**
 * 이 기기의 사용 기록 (화면 이동 · 브라우저 방문 · 영상 시청 · 오류).
 * IndexedDB 에 쌓고 지우지 않는다 — 브라우저 방문 기록을 지워도 여기엔 남는다.
 * '기록' 탭의 삭제(비밀번호 확인)로만 지워진다. 서버에 올리지 않고, '기록 내보내기' 때만 암호화되어 나간다.
 */
import { APP_VERSION, isNative } from '../native';
import { ui } from '../ui';
import { panel } from '../browser/panel';

export interface Act {
  t: number;
  k: string;
  d?: Record<string, unknown>;
}

const DB = 'mx-log';
const STORE = 'a';
const LS_KEY = 'mx-activity'; // IndexedDB 를 못 쓸 때만

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (!dbp)
    dbp = new Promise((res) => {
      try {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE, { autoIncrement: true });
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
      } catch {
        res(null);
      }
    });
  return dbp;
}

const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => ((tx.oncomplete = () => res()), (tx.onerror = () => rej(tx.error))));

let queue: Act[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  if (!queue.length) return;
  const batch = queue;
  queue = [];
  const d = await db();
  if (d) {
    try {
      const tx = d.transaction(STORE, 'readwrite');
      const st = tx.objectStore(STORE);
      for (const a of batch) st.add(a);
      await done(tx);
      return;
    } catch {
      /* 아래로 */
    }
  }
  try {
    const old = JSON.parse(localStorage.getItem(LS_KEY) || '[]') as Act[];
    localStorage.setItem(LS_KEY, JSON.stringify([...old, ...batch]));
  } catch {
    queue = [...batch, ...queue]; // 다음에 다시
  }
}

export function logAct(k: string, d?: Record<string, unknown>) {
  queue.push(d ? { t: Date.now(), k, d } : { t: Date.now(), k });
  if (!timer) timer = setTimeout(() => void flush(), 1000);
}

/** 쌓인 기록 전부 (오래된 것부터) */
export async function activity(): Promise<Act[]> {
  await flush();
  let out: Act[] = [];
  try {
    out = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
  } catch {
    /* ignore */
  }
  const d = await db();
  if (d) {
    const r = d.transaction(STORE).objectStore(STORE).getAll();
    const rows = await new Promise<Act[]>((res) => ((r.onsuccess = () => res(r.result as Act[])), (r.onerror = () => res([]))));
    out = [...out, ...rows];
  }
  return out.sort((a, b) => a.t - b.t);
}

export async function clearActivity() {
  queue = [];
  if (timer) clearTimeout(timer);
  timer = null;
  localStorage.removeItem(LS_KEY);
  const d = await db();
  if (d) {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    await done(tx);
  }
}

const cut = (s: unknown, n = 300) => String(s ?? '').slice(0, n);

export function startActivityLog() {
  logAct('open', { v: APP_VERSION, native: isNative, ua: navigator.userAgent, screen: `${screen.width}x${screen.height}`, lang: navigator.language });

  let page = '';
  const onUi = () => {
    const u = ui.get();
    const p = u.page + (u.game ? '/' + u.game : '');
    if (p !== page) logAct('page', { p: (page = p) });
  };
  ui.subscribe(onUi);
  onUi();

  // 방문: 주소가 바뀔 때마다 하나. 제목은 늦게 오니 다음 이동(또는 3초 뒤)에 확정한다.
  let web: { url: string; title: string; at: number } | null = null;
  let webTimer: ReturnType<typeof setTimeout> | null = null;
  const commitWeb = () => {
    if (webTimer) clearTimeout(webTimer);
    webTimer = null;
    if (!web) return;
    queue.push({ t: web.at, k: 'web', d: { url: cut(web.url, 800), title: cut(web.title) } });
    if (!timer) timer = setTimeout(() => void flush(), 1000);
    web = null;
  };
  let lastUrl = '';
  let video: { url: string; title: string; at: number } | null = null;
  panel.subscribe(() => {
    const p = panel.get();
    if (p.url && p.url !== lastUrl) {
      commitWeb();
      lastUrl = p.url;
      web = { url: p.url, title: p.title, at: Date.now() };
      webTimer = setTimeout(commitWeb, 3000);
    } else if (web && p.title) web.title = p.title;
    const playing = p.playing && p.hasVideo && p.mode !== 'hidden';
    if (playing && !video) {
      video = { url: p.url, title: p.title, at: Date.now() };
      logAct('video', { url: cut(p.url, 800), title: cut(p.title), mode: p.mode });
    } else if (playing && video && p.url !== video.url) {
      // 재생 중에 다음 영상으로 넘어감 (쇼츠 등)
      logAct('video-end', { url: cut(video.url, 800), title: cut(video.title), sec: Math.round((Date.now() - video.at) / 1000) });
      video = { url: p.url, title: p.title, at: Date.now() };
      logAct('video', { url: cut(p.url, 800), title: cut(p.title), mode: p.mode });
    } else if (video && p.title && p.url === video.url) video.title = p.title;
    if (!playing && video) {
      logAct('video-end', { url: cut(video.url, 800), title: cut(video.title), sec: Math.round((Date.now() - video.at) / 1000) });
      video = null;
    }
  });

  addEventListener('error', (e) => logAct('error', { msg: cut(e.message), src: cut(e.filename, 200), line: e.lineno }));
  addEventListener('unhandledrejection', (e) => logAct('error', { msg: cut((e.reason as Error)?.message ?? e.reason) }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) commitWeb();
    logAct(document.hidden ? 'hide' : 'show');
    if (document.hidden) void flush();
  });
}
