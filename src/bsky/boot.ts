/**
 * Bluesky 로그인(OAuth) 돌아오는 길 — 앱에서 가장 먼저 실행된다 (main.tsx 첫 import).
 *
 * 로그인 서버가 돌려보내는 주소
 *  - 웹: https://muffin.tarte.eat/?state=…&iss=…&code=…  (해시 라우터보다 먼저 받아 두고 주소를 #/feed 로 정리)
 *  - 앱: eat.tarte.muffin:/oauth?state=…  (안드로이드가 앱을 깨우면 appUrlOpen 으로 들어온다)
 * 받은 값은 sessionStorage 에 두고, 피드 모듈(지연 로딩)이 꺼내서 마무리한다.
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

export const CB_KEY = 'mx-bsky:cb';
export const CB_EVENT = 'mx-bsky-cb';

function isCallback(q: string) {
  const p = new URLSearchParams(q);
  return p.has('state') && (p.has('code') || p.has('error'));
}

function stash(query: string) {
  sessionStorage.setItem(CB_KEY, query);
  window.dispatchEvent(new Event(CB_EVENT));
}

if (isCallback(location.search)) {
  stash(location.search);
  history.replaceState(null, '', location.pathname + '#/feed');
}

if (Capacitor.isNativePlatform()) {
  const take = (url: string | undefined) => {
    if (!url || !url.startsWith('eat.tarte.muffin:')) return;
    const q = url.slice(url.indexOf('?'));
    if (!isCallback(q)) return;
    stash(q);
    if (location.hash !== '#/feed') location.hash = '#/feed';
  };
  App.addListener('appUrlOpen', (e) => take(e.url));
  App.getLaunchUrl()
    .then((r) => take(r?.url))
    .catch(() => {});
}
