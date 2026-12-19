import { useEffect, useRef, useState } from 'react';
import { RichText as RT } from '@atproto/api';
import { useStore } from '../../lib/store';
import { auth, bsky } from '../auth';
import { nav, openCompose, openLightbox, openPlayer } from '../nav';
import { Avatar, Spinner } from './common';
import { BI } from './icons';
import { downloadImage, downloadPost, downloadVideo, videoSource } from '../download';
import { prefetch, useHls } from './media';

const MAX = 300;

/** 글쓰기 · 답글 (사진 첨부는 다음 단계) */
export function Composer() {
  const c = useStore(nav, (n) => n.compose);
  const me = useStore(auth, (a) => a.me);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!c) return;
    setText('');
    setErr('');
    setTimeout(() => ta.current?.focus(), 60);
  }, [c]);
  if (!c) return null;
  const rt = new RT({ text });
  const len = rt.graphemeLength;
  const over = len > MAX;
  const parent = c.reply;
  const prec = parent?.record as { text?: string; reply?: { root: { uri: string; cid: string } } } | undefined;

  const submit = async () => {
    if (!text.trim() || over || busy) return;
    setBusy(true);
    setErr('');
    try {
      const a = bsky();
      const r = new RT({ text: text.trim() });
      await r.detectFacets(a);
      await a.post({
        text: r.text,
        facets: r.facets,
        langs: [navigator.language.split('-')[0] || 'ko'],
        ...(parent ? { reply: { root: prec?.reply?.root ?? { uri: parent.uri, cid: parent.cid }, parent: { uri: parent.uri, cid: parent.cid } } } : {}),
      });
      openCompose(null);
    } catch {
      setErr('게시하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
    setBusy(false);
  };

  return (
    <div className="fd-modal" onClick={() => !busy && openCompose(null)}>
      <div className="fd-compose" onClick={(e) => e.stopPropagation()}>
        <div className="fd-cp-bar">
          <button className="fd-link" onClick={() => openCompose(null)} disabled={busy}>
            취소
          </button>
          <button className="fd-btn blue" disabled={!text.trim() || over || busy} onClick={submit}>
            {busy ? <Spinner size={16} /> : parent ? '답글' : '게시'}
          </button>
        </div>
        {parent && (
          <div className="fd-cp-parent">
            <Avatar src={parent.author.avatar} name={parent.author.displayName || parent.author.handle} size={30} />
            <div>
              <b>{parent.author.displayName || parent.author.handle}</b>
              <p>{prec?.text}</p>
            </div>
          </div>
        )}
        <div className="fd-cp-main">
          <Avatar src={me?.avatar} name={me?.displayName || me?.handle || '?'} size={42} />
          <textarea
            ref={ta}
            value={text}
            placeholder={parent ? '답글을 작성하세요' : '무슨 일이 일어나고 있나요?'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
            }}
          />
        </div>
        {err && <div className="fd-err">{err}</div>}
        <div className="fd-cp-foot">
          <span className={'fd-count' + (over ? ' over' : len > MAX - 20 ? ' near' : '')}>{MAX - len}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * 사진 크게 보기
 *  - 두 손가락으로 확대 · 두 번 탭하면 2.5배/원래대로 · 확대한 채 끌어서 이동 · 데스크톱은 휠
 *  - 원래 크기에서: 좌우로 밀면 다음/이전, 아래로 밀면 닫기, 한 번 탭하면 버튼 숨기기/보이기
 *  - 저장(원본) · 앞뒤 사진 미리 받기
 */
export function Lightbox() {
  const lb = useStore(nav, (n) => n.lightbox);
  if (!lb) return null;
  return <LightboxBody key={lb.images[lb.index]?.fullsize} />;
}

function LightboxBody() {
  const lb = useStore(nav, (n) => n.lightbox)!;
  const n = lb.images.length;
  const im = lb.images[lb.index];
  const [t, setT] = useState({ s: 1, x: 0, y: 0 });
  const [drag, setDrag] = useState({ dx: 0, dy: 0 });
  const [chrome, setChrome] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef<{ d0: number; s0: number; x0: number; y0: number; mx: number; my: number; px: number; py: number; moved: boolean; start: number } | null>(null);
  const lastTap = useRef(0);
  const step = (d: number) => {
    const i = Math.min(n - 1, Math.max(0, lb.index + d));
    if (i !== lb.index) openLightbox({ ...lb, index: i });
  };

  useEffect(() => {
    prefetch(lb.images[lb.index + 1]?.fullsize);
    prefetch(lb.images[lb.index - 1]?.fullsize);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openLightbox(null);
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [lb.index]);

  const clampT = (s: number, x: number, y: number) => {
    const lim = (v: number, size: number) => Math.max(-((s - 1) * size) / 2, Math.min(((s - 1) * size) / 2, v));
    return s <= 1.001 ? { s: 1, x: 0, y: 0 } : { s, x: lim(x, innerWidth), y: lim(y, innerHeight) };
  };

  const down = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...pts.current.values()];
    if (ps.length === 2) {
      const [a, b] = ps;
      g.current = { d0: Math.hypot(a.x - b.x, a.y - b.y), s0: t.s, x0: t.x, y0: t.y, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, px: 0, py: 0, moved: true, start: Date.now() };
    } else g.current = { d0: 0, s0: t.s, x0: t.x, y0: t.y, mx: 0, my: 0, px: e.clientX, py: e.clientY, moved: false, start: Date.now() };
  };
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId) || !g.current) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...pts.current.values()];
    const G = g.current;
    if (ps.length >= 2 && G.d0) {
      const [a, b] = ps;
      const s = Math.min(5, Math.max(1, (G.s0 * Math.hypot(a.x - b.x, a.y - b.y)) / G.d0));
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      setT(clampT(s, G.x0 + (mx - G.mx), G.y0 + (my - G.my)));
      return;
    }
    const dx = e.clientX - G.px;
    const dy = e.clientY - G.py;
    if (Math.abs(dx) + Math.abs(dy) > 6) G.moved = true;
    if (t.s > 1) setT(clampT(t.s, G.x0 + dx, G.y0 + dy));
    else setDrag(Math.abs(dx) > Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy: Math.max(0, dy) });
  };
  const up = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    const G = g.current;
    if (pts.current.size) {
      // 두 손가락 중 하나만 뗌 → 남은 손가락으로 이어서 이동
      const [r] = [...pts.current.values()];
      g.current = { d0: 0, s0: t.s, x0: t.x, y0: t.y, mx: 0, my: 0, px: r.x, py: r.y, moved: true, start: Date.now() };
      return;
    }
    g.current = null;
    if (!G) return;
    if (t.s === 1 && drag.dy > 110) return openLightbox(null);
    if (t.s === 1 && Math.abs(drag.dx) > 70) step(drag.dx < 0 ? 1 : -1);
    setDrag({ dx: 0, dy: 0 });
    if (!G.moved && Date.now() - G.start < 300) {
      const now = Date.now();
      if (now - lastTap.current < 280) {
        lastTap.current = 0;
        // 두 번 탭: 누른 곳을 중심으로 2.5배 / 원래대로
        if (t.s > 1) setT({ s: 1, x: 0, y: 0 });
        else setT(clampT(2.5, (innerWidth / 2 - e.clientX) * 1.5, (innerHeight / 2 - e.clientY) * 1.5));
      } else {
        lastTap.current = now;
        setTimeout(() => {
          if (lastTap.current === now) setChrome((c) => !c);
        }, 290);
      }
    }
  };

  const save = () => {
    if (lb.post) downloadPost(lb.post, lb.index);
    else downloadImage(im.fullsize);
  };
  const fade = Math.max(0.35, 1 - drag.dy / 400);
  return (
    <div className={'fd-lightbox' + (chrome ? '' : ' bare')} style={{ background: `rgba(0,0,0,${0.96 * fade})` }}>
      <div
        className="fd-lb-stage"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={(e) => setT(clampT(Math.min(5, Math.max(1, t.s * (e.deltaY < 0 ? 1.15 : 0.87))), t.x, t.y))}
      >
        {!loaded && <img className="fd-lb-thumb" src={im.thumb} alt="" style={{ transform: `translate(${drag.dx}px, ${drag.dy}px)` }} />}
        <img
          src={im.fullsize}
          alt={im.alt}
          draggable={false}
          onLoad={() => setLoaded(true)}
          style={{
            opacity: loaded ? 1 : 0,
            transform: `translate(${t.x + drag.dx}px, ${t.y + drag.dy}px) scale(${t.s * (1 - drag.dy / 1600)})`,
            transition: g.current ? 'none' : 'transform 0.2s ease',
          }}
        />
      </div>
      <div className="fd-lb-top">
        <button className="fd-lb-btn" onClick={() => openLightbox(null)} aria-label="닫기">
          <BI.Close size={22} />
        </button>
        {n > 1 && (
          <span className="fd-lb-count">
            {lb.index + 1} / {n}
          </span>
        )}
        <button className="fd-lb-btn" onClick={save} aria-label="저장">
          <BI.Download size={20} />
        </button>
      </div>
      {n > 1 && (
        <>
          {lb.index > 0 && (
            <button className="fd-lb-nav l" onClick={() => step(-1)} aria-label="이전">
              <BI.Back size={22} />
            </button>
          )}
          {lb.index < n - 1 && (
            <button className="fd-lb-nav r" onClick={() => step(1)} aria-label="다음">
              <BI.Back size={22} />
            </button>
          )}
          <div className="fd-lb-dots">
            {lb.images.map((_, i) => (
              <i key={i} className={i === lb.index ? 'on' : ''} />
            ))}
          </div>
        </>
      )}
      {im.alt && <div className="fd-lb-alt">{im.alt}</div>}
    </div>
  );
}

const mmss = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
const SPEEDS = [1, 1.25, 1.5, 2, 0.5];

/**
 * 영상 전용 재생기 (전체 화면)
 *  - 소리 켜고 재생, 목록에서 보던 곳부터 이어서
 *  - 한 번 탭: 버튼 보이기/숨기기 · 왼쪽/오른쪽 두 번 탭: 10초 뒤로/앞으로 · 아래로 밀면 닫기
 *  - 탐색 막대 · 속도 · 가로 전체 화면 · 저장
 */
export function VideoPlayer() {
  const pl = useStore(nav, (n) => n.player);
  if (!pl) return null;
  return <PlayerBody key={pl.playlist} />;
}

function PlayerBody() {
  const pl = useStore(nav, (n) => n.player)!;
  const ref = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(pl.start ?? 0);
  const [dur, setDur] = useState(0);
  const [buf, setBuf] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(0);
  const [chrome, setChrome] = useState(true);
  const [seeking, setSeeking] = useState(false);
  const [jump, setJump] = useState<{ side: 'l' | 'r'; n: number } | null>(null);
  const [dy, setDy] = useState(0);
  const hideT = useRef<ReturnType<typeof setTimeout>>();
  const tap = useRef({ at: 0, x: 0 });
  const touch = useRef<{ y: number } | null>(null);
  useHls(ref, pl.playlist, true, () => setFailed(true), { start: pl.start, buffer: 30 });

  const poke = () => {
    setChrome(true);
    clearTimeout(hideT.current);
    hideT.current = setTimeout(() => !ref.current?.paused && setChrome(false), 2600);
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.play().catch(() => {
      // 소리 있는 자동 재생이 막히면 소리 없이라도
      el.muted = true;
      setMuted(true);
      el.play().catch(() => {});
    });
    poke();
    const key = (e: KeyboardEvent) => {
      if (e.key === ' ') (e.preventDefault(), toggle());
      if (e.key === 'ArrowRight') seekBy(5);
      if (e.key === 'ArrowLeft') seekBy(-5);
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      clearTimeout(hideT.current);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
    poke();
  };
  const seekBy = (s: number) => {
    const el = ref.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min((el.duration || 0) - 0.2, el.currentTime + s));
    poke();
  };
  const onTap = (e: React.MouseEvent) => {
    const now = Date.now();
    const w = (e.currentTarget as HTMLElement).clientWidth;
    const side = e.clientX < w * 0.35 ? 'l' : e.clientX > w * 0.65 ? 'r' : 'c';
    if (now - tap.current.at < 300 && side !== 'c') {
      tap.current.at = 0;
      seekBy(side === 'l' ? -10 : 10);
      setJump((j) => ({ side, n: (j && j.side === side ? j.n : 0) + 10 }));
      setTimeout(() => setJump(null), 700);
      return;
    }
    tap.current = { at: now, x: e.clientX };
    setTimeout(() => {
      if (tap.current.at === now) {
        if (chrome) setChrome(false);
        else poke();
      }
    }, 300);
  };
  const full = async () => {
    const el = box.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await el.requestFullscreen();
        // 가로 영상이면 가로로
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        if (pl.ratio > 1.1) await o.lock?.('landscape').catch(() => {});
      }
    } catch {
      /* 지원 안 함 */
    }
    poke();
  };
  const save = () => {
    if (pl.post) downloadPost(pl.post);
    else {
      const src = videoSource(pl.playlist);
      if (src) downloadVideo(pl.playlist, `bsky-${src.cid.slice(-12)}.mp4`);
    }
  };
  const a = pl.post?.author;
  return (
    <div
      ref={box}
      className={'fd-player' + (chrome || !playing ? '' : ' bare')}
      style={{ background: `rgba(0,0,0,${Math.max(0.3, 1 - dy / 400)})` }}
      onTouchStart={(e) => (touch.current = { y: e.touches[0].clientY })}
      onTouchMove={(e) => touch.current && !seeking && setDy(Math.max(0, e.touches[0].clientY - touch.current.y))}
      onTouchEnd={() => {
        touch.current = null;
        if (dy > 120) openPlayer(null);
        setDy(0);
      }}
    >
      <div className="fd-pl-stage" onClick={onTap} style={{ transform: dy ? `translateY(${dy}px) scale(${1 - dy / 1500})` : undefined }}>
        <video
          ref={ref}
          poster={pl.thumb}
          playsInline
          muted={muted}
          onPlay={() => setPlaying(true)}
          onPause={() => (setPlaying(false), setChrome(true))}
          onTimeUpdate={(e) => !seeking && setTime(e.currentTarget.currentTime)}
          onDurationChange={(e) => setDur(e.currentTarget.duration)}
          onProgress={(e) => {
            const b = e.currentTarget.buffered;
            if (b.length) setBuf(b.end(b.length - 1));
          }}
          onEnded={() => setChrome(true)}
        />
        {jump && <div className={'fd-pl-jump ' + jump.side}>{jump.side === 'l' ? '−' : '+'}{jump.n}초</div>}
        {failed && <div className="fd-vfail">영상을 재생할 수 없어요</div>}
      </div>
      <div className="fd-pl-top">
        <button className="fd-lb-btn" onClick={() => openPlayer(null)} aria-label="닫기">
          <BI.Close size={22} />
        </button>
        {a && (
          <span className="fd-pl-who">
            <Avatar src={a.avatar} name={a.displayName || a.handle} size={26} />
            <b>{a.displayName || a.handle}</b>
          </span>
        )}
        <button className="fd-lb-btn" onClick={save} aria-label="저장">
          <BI.Download size={20} />
        </button>
      </div>
      <button className="fd-pl-big" onClick={toggle} aria-label={playing ? '일시정지' : '재생'}>
        {playing ? <BI.Pause size={30} /> : <BI.Play2 size={30} />}
      </button>
      <div className="fd-pl-bottom" onClick={(e) => e.stopPropagation()}>
        <div className="fd-pl-seek">
          <i style={{ width: dur ? (buf / dur) * 100 + '%' : 0 }} />
          <input
            type="range"
            min={0}
            max={dur || 0}
            step={0.1}
            value={Math.min(time, dur || 0)}
            style={{ ['--p' as string]: dur ? (time / dur) * 100 + '%' : '0%' }}
            onPointerDown={() => setSeeking(true)}
            onPointerUp={() => setSeeking(false)}
            onChange={(e) => {
              const v = Number(e.target.value);
              setTime(v);
              if (ref.current) ref.current.currentTime = v;
              poke();
            }}
          />
        </div>
        <div className="fd-pl-row">
          <button onClick={toggle} aria-label={playing ? '일시정지' : '재생'}>
            {playing ? <BI.Pause size={20} /> : <BI.Play2 size={20} />}
          </button>
          <button onClick={() => (setMuted(!muted), poke())} aria-label={muted ? '소리 켜기' : '소리 끄기'}>
            {muted ? <BI.Mute size={20} /> : <BI.Sound size={20} />}
          </button>
          <span className="fd-pl-time">
            {mmss(time)} / {mmss(dur)}
          </span>
          <button
            className="fd-pl-speed"
            onClick={() => {
              const i = (speed + 1) % SPEEDS.length;
              setSpeed(i);
              if (ref.current) ref.current.playbackRate = SPEEDS[i];
              poke();
            }}
          >
            {SPEEDS[speed]}×
          </button>
          <button onClick={full} aria-label="전체 화면">
            <BI.Expand size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
