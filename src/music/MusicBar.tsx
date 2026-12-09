import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { I } from '../components/Icons';
import { Modal } from '../components/Common';
import { vibrate } from '../fx/fx';
import { coverWhile } from '../browser/panel';
import { RELEASES } from '../pages/Browser';
import { openExternal } from '../native';
import { music, musicAvailable, musicCmd, musicLogout, musicPress, musicShow, musicStop } from './music';

const LONG_MS = 480;
const DOUBLE_MS = 280;

/** 누르기 판별: 탭 · 두 번 탭 · 길게 (스크롤로 손가락이 움직이면 취소) */
function usePress(o: { tap: () => void; double?: () => void; long?: () => void }) {
  const st = useRef<{ x: number; y: number; long: number; fired: boolean; tapTimer: number; taps: number }>({ x: 0, y: 0, long: 0, fired: false, tapTimer: 0, taps: 0 });
  const fns = useRef(o);
  fns.current = o;
  useEffect(() => () => {
    clearTimeout(st.current.long);
    clearTimeout(st.current.tapTimer);
  }, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      const s = st.current;
      s.x = e.clientX;
      s.y = e.clientY;
      s.fired = false;
      clearTimeout(s.long);
      if (fns.current.long)
        s.long = window.setTimeout(() => {
          s.fired = true;
          s.taps = 0;
          clearTimeout(s.tapTimer);
          fns.current.long?.();
        }, LONG_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = st.current;
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 12) clearTimeout(s.long);
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = st.current;
      clearTimeout(s.long);
      if (s.fired || Math.hypot(e.clientX - s.x, e.clientY - s.y) > 12) return;
      if (!fns.current.double) return fns.current.tap();
      s.taps++;
      clearTimeout(s.tapTimer);
      if (s.taps >= 2) {
        s.taps = 0;
        fns.current.double();
        return;
      }
      s.tapTimer = window.setTimeout(() => {
        s.taps = 0;
        fns.current.tap();
      }, DOUBLE_MS);
    },
    onPointerCancel: () => clearTimeout(st.current.long),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/** 헤더의 곡 제목: 천천히 흐르는 글자. 탭 = 다음 곡, 두 번 탭 = 이전 곡, 길게 = 처음부터 */
export function MusicTitle() {
  const m = useStore(music, (x) => x);
  const [flash, setFlash] = useState<{ t: string; n: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(0);
  const text = m.title ? (m.artist ? `${m.title} · ${m.artist}` : m.title) : m.starting ? '음악을 불러오는 중…' : m.loggedIn ? '음표를 눌러 재생' : '';

  // 글자가 칸보다 길 때만 흐르게. 속도는 길이와 상관없이 일정하게 (초당 28px)
  useLayoutEffect(() => {
    const b = box.current;
    const i = inner.current;
    if (!b || !i) return;
    const measure = () => setOver(i.scrollWidth > b.clientWidth + 2 ? i.scrollWidth : 0);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    return () => ro.disconnect();
  }, [text]);

  const show = (t: string) => {
    setFlash({ t, n: Date.now() });
    vibrate(12);
  };
  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), 750);
    return () => clearTimeout(id);
  }, [flash]);

  const press = usePress({
    tap: () => {
      if (!m.title) return void musicPress();
      musicCmd('next');
      show('다음 곡');
    },
    double: () => {
      if (!m.title) return;
      musicCmd('prev');
      show('이전 곡');
    },
    long: () => {
      if (!m.title) return;
      musicCmd('restart');
      show('처음부터');
    },
  });

  if (!text) return null;
  const gap = 36;
  return (
    <div className={'mx-title' + (m.playing ? ' on' : '')} ref={box} {...press} role="button" aria-label={`${text}. 탭하면 다음 곡, 두 번 탭하면 이전 곡, 길게 누르면 처음부터`}>
      <div
        className={'mx-track' + (over ? ' run' : '')}
        key={text}
        style={over ? ({ ['--mx-d' as string]: `${(over + gap) / 28}s`, ['--mx-w' as string]: `${over + gap}px` } as React.CSSProperties) : undefined}
      >
        <span ref={inner}>{text}</span>
        {over > 0 && (
          <span aria-hidden style={{ paddingLeft: gap }}>
            {text}
          </span>
        )}
      </div>
      {flash && (
        <div className="mx-flash" key={flash.n}>
          {flash.t}
        </div>
      )}
    </div>
  );
}

/** 음표 버튼: 탭 = 재생/일시정지 (처음이면 로그인 → 재생), 길게 = 메뉴 */
export function MusicButton() {
  const m = useStore(music, (x) => x);
  const [menu, setMenu] = useState(false);
  const [webInfo, setWebInfo] = useState(false);
  useEffect(() => coverWhile(menu), [menu]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menu]);
  const press = usePress({
    tap: () => {
      if (!musicAvailable) return setWebInfo(true);
      if (menu) return setMenu(false);
      void musicPress();
    },
    long: () => {
      if (!musicAvailable) return setWebInfo(true);
      vibrate(15);
      setMenu(true);
    },
  });
  const label = !m.on ? '음악 켜기 (스포티파이)' : m.playing ? '일시정지' : '재생';
  return (
    <div className="fx-btn-wrap mx-btn-wrap">
      <button className={'icon-btn mx-btn' + (m.playing ? ' playing' : '') + (m.on ? ' active' : '') + (m.starting ? ' busy' : '')} {...press} aria-label={label} title={label + ' · 길게 누르면 메뉴'}>
        {m.playing ? (
          <span className="mx-eq" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        ) : m.on && m.title ? (
          <I.Play size={16} />
        ) : (
          <I.Music size={18} />
        )}
      </button>
      {menu && (
        <div className="fx-menu mx-menu" onPointerDown={(e) => e.stopPropagation()}>
          <b className="mx-menu-head">
            <I.Music size={14} /> 스포티파이
          </b>
          {m.loggedIn ? (
            <>
              <button onClick={() => (setMenu(false), void musicShow())}>곡 · 플레이리스트 고르기</button>
              <button onClick={() => (setMenu(false), musicCmd('restart'))}>지금 곡 처음부터</button>
              <button onClick={() => (setMenu(false), musicCmd('prev'))}>이전 곡</button>
              <button onClick={() => (setMenu(false), musicCmd('next'))}>다음 곡</button>
              <button className="danger" onClick={() => (setMenu(false), musicLogout())}>
                로그아웃
              </button>
            </>
          ) : (
            <button onClick={() => (setMenu(false), void musicPress())}>스포티파이 로그인</button>
          )}
          {m.on && (
            <button className="muted" onClick={() => (setMenu(false), musicStop())}>
              음악 끄기
            </button>
          )}
          <p className="mx-menu-tip">곡 제목: 탭 다음 곡 · 두 번 탭 이전 곡 · 길게 처음부터</p>
        </div>
      )}
      {webInfo && (
        <Modal title="음악은 앱에서" onClose={() => setWebInfo(false)}>
          <div className="mx-webinfo">
            <p>
              안드로이드 앱에서 음표 버튼을 누르면 <b>스포티파이 웹</b>에 앱 안에서 로그인하고, 게임을 하는 동안 음악이 계속 흘러요. 앱을 나가거나 화면을 꺼도 이어서 재생되고, 스포티파이 앱으로 넘어가지 않아요.
            </p>
            <button className="btn-accent" onClick={() => openExternal(RELEASES)}>
              앱 받기
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** 헤더에 곡 제목 자리를 만들지 */
export function useMusicBar() {
  return useStore(music, (m) => m.on && m.loggedIn !== false && (!!m.title || m.starting || m.loggedIn === true));
}
