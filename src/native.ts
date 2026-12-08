/**
 * 안드로이드 앱(Capacitor)에서만 동작하는 것들
 *  - 뒤로가기 버튼: 앱 안에서 이전 화면, 처음 화면이면 앱을 내림
 *  - 새 버전 확인: GitHub Releases 의 최신 APK 와 비교해 안내
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { createStore } from './lib/store';

export const isNative = Capacitor.isNativePlatform();
export const APP_VERSION: string = __APP_VERSION__;

const REPO = 'yousungcake-wq/muffin-trade';
export const update = createStore<{ version: string; url: string } | null>(null);
/** '나중에'를 눌러 잠시 숨긴 상태. 앱으로 돌아오거나 몇 분 지나면 다시 뜬다 */
export const updateHidden = createStore(false);
const NAG_MS = 5 * 60_000;
let nagTimer: ReturnType<typeof setTimeout> | undefined;
export function snoozeUpdate() {
  updateHidden.set(true);
  clearTimeout(nagTimer);
  nagTimer = setTimeout(() => updateHidden.set(false), NAG_MS);
}

/** "1.2.3" 비교 */
function newer(a: string, b: string) {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

async function checkUpdate() {
  if (!/^\d+\.\d+\.\d+$/.test(APP_VERSION)) return; // 개발 빌드
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json' } });
    if (!r.ok) return;
    const d = await r.json();
    const apk = (d.assets as { name: string; browser_download_url: string }[] | undefined)?.find((a) => a.name.endsWith('.apk'));
    if (apk && newer(d.tag_name, APP_VERSION)) update.set({ version: d.tag_name.replace(/^v/, ''), url: apk.browser_download_url });
  } catch {
    /* 오프라인 */
  }
}

/** 외부 브라우저로 열기 (APK 내려받기) */
export function openExternal(url: string) {
  window.open(url, '_blank');
}

/** 뒤로가기를 먼저 가로챌 것들 (true 면 처리했음) */
export const backHooks: (() => boolean)[] = [];

export function startNative() {
  if (!isNative) return;
  document.documentElement.classList.add('native');
  App.addListener('backButton', () => {
    if (backHooks.some((f) => f())) return;
    const h = location.hash;
    if (h && h !== '#/' && h !== '#' && history.length > 1) history.back();
    else App.minimizeApp();
  });
  checkUpdate();
  // 앱으로 돌아올 때마다: 새 버전을 이미 알면 다시 띄우고, 모르면 30분에 한 번 확인 (GitHub API 한도)
  let last = Date.now();
  App.addListener('resume', () => {
    if (update.get()) {
      clearTimeout(nagTimer);
      updateHidden.set(false);
    } else if (Date.now() - last > 30 * 60_000) {
      last = Date.now();
      checkUpdate();
    }
  });
  // 켜 둔 채로 오래 쓰는 경우
  setInterval(() => {
    if (!update.get()) {
      last = Date.now();
      checkUpdate();
    }
  }, 30 * 60_000);
  // 업데이트 창이 떠 있으면 뒤로가기는 '나중에'
  backHooks.push(() => {
    if (!update.get() || updateHidden.get()) return false;
    snoozeUpdate();
    return true;
  });
}
