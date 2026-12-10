/**
 * 화면 설정(localStorage 의 muffin-trade:* 키)을 계정에 함께 저장한다.
 * 각 화면 코드는 지금처럼 localStorage 를 쓰고, 여기서 바뀐 키만 모아 서버로 보낸다.
 * (차트 높이 · 즐겨찾기 · 게임별 베팅 금액/옵션 · 사운드 설정 등 빠짐없이)
 */
import { isPrefKey } from './protocol';
import { bindPrefs, call } from './client';

let applying = false;
let dirty: Record<string, string | null> = {};
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const batch = dirty;
  dirty = {};
  if (!Object.keys(batch).length) return;
  call('prefs', batch).catch(() => {
    // 실패하면 다음에 다시
    dirty = { ...batch, ...dirty };
    if (!timer) timer = setTimeout(flush, 5000);
  });
}

function queue(key: string, value: string | null) {
  if (applying || !isPrefKey(key)) return;
  dirty[key] = value;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, 1200);
}

let started = false;
export function startPrefsSync() {
  if (started) return;
  started = true;
  const proto = Storage.prototype;
  const set = proto.setItem;
  const remove = proto.removeItem;
  proto.setItem = function (k: string, v: string) {
    const prev = this.getItem(k);
    set.call(this, k, v);
    if (this === localStorage && prev !== String(v)) queue(k, String(v));
  };
  proto.removeItem = function (k: string) {
    const had = this.getItem(k) !== null;
    remove.call(this, k);
    if (this === localStorage && had) queue(k, null);
  };
  window.addEventListener('pagehide', flush);

  // 서버 설정 → 이 기기 (다음에 화면을 열 때 반영)
  bindPrefs((prefs) => {
    applying = true;
    try {
      for (const [k, v] of Object.entries(prefs)) if (isPrefKey(k) && !(k in dirty) && localStorage.getItem(k) !== v) localStorage.setItem(k, v);
    } finally {
      applying = false;
    }
    window.dispatchEvent(new Event('muffin-prefs'));
  });
}
