import { useEffect, useRef, useState } from 'react';
import { RichText as RT } from '@atproto/api';
import { useStore } from '../../lib/store';
import { auth, bsky } from '../auth';
import { nav, openCompose, openLightbox } from '../nav';
import { Avatar, Spinner } from './common';
import { BI } from './icons';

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

/** 사진 크게 보기: 좌우로 넘기기 · 탭하면 닫기 */
export function Lightbox() {
  const lb = useStore(nav, (n) => n.lightbox);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [dx, setDx] = useState(0);
  useEffect(() => {
    if (!lb) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openLightbox(null);
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (!lb) return null;
  const n = lb.images.length;
  const step = (d: number) => openLightbox({ ...lb, index: Math.min(n - 1, Math.max(0, lb.index + d)) });
  const im = lb.images[lb.index];
  return (
    <div
      className="fd-lightbox"
      onClick={() => openLightbox(null)}
      onTouchStart={(e) => (start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchMove={(e) => start.current && setDx(e.touches[0].clientX - start.current.x)}
      onTouchEnd={() => {
        if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1);
        start.current = null;
        setDx(0);
      }}
    >
      <img src={im.fullsize} alt={im.alt} style={{ transform: `translateX(${dx}px)` }} onClick={(e) => e.stopPropagation()} />
      <button className="fd-lb-close" onClick={() => openLightbox(null)} aria-label="닫기">
        <BI.Close size={22} />
      </button>
      {n > 1 && (
        <>
          {lb.index > 0 && (
            <button className="fd-lb-nav l" onClick={(e) => (e.stopPropagation(), step(-1))} aria-label="이전">
              <BI.Back size={22} />
            </button>
          )}
          {lb.index < n - 1 && (
            <button className="fd-lb-nav r" onClick={(e) => (e.stopPropagation(), step(1))} aria-label="다음">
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
      {im.alt && (
        <div className="fd-lb-alt" onClick={(e) => e.stopPropagation()}>
          {im.alt}
        </div>
      )}
    </div>
  );
}
