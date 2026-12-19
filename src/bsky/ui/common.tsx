import { RichText as RT, type Facet } from '@atproto/api';
import { useMemo } from 'react';
import { browserAvailable, openUrl } from '../../browser/panel';
import { go } from '../../ui';
import { internalScreen, push } from '../nav';

const compactFmt = new Intl.NumberFormat('ko', { notation: 'compact', maximumFractionDigits: 1 });
export const compact = (n: number) => (n < 1000 ? String(n) : compactFmt.format(n));

export function timeAgo(iso: string, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return Math.floor(s / 60) + '분';
  if (s < 86400) return Math.floor(s / 3600) + '시간';
  if (s < 86400 * 7) return Math.floor(s / 86400) + '일';
  const d = new Date(t);
  return d.getFullYear() === new Date(now).getFullYear() ? `${d.getMonth() + 1}월 ${d.getDate()}일` : `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}

export function fullDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** 링크 열기: bsky.app 은 앱 안 화면, 나머지는 MuffinX 브라우저(앱) 또는 새 탭(웹) */
export function openLink(url: string) {
  const s = internalScreen(url);
  if (s) return push(s);
  if (browserAvailable) {
    go('browser');
    openUrl(url);
  } else window.open(url, '_blank', 'noopener');
}

export function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const HUES = [210, 260, 330, 20, 150, 190, 290, 45];
export function Avatar({ src, name, size = 42, onClick }: { src?: string; name: string; size?: number; onClick?: () => void }) {
  const hue = HUES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
  const style = { width: size, height: size };
  const inner = src ? (
    <img src={src} alt="" loading="lazy" decoding="async" />
  ) : (
    <span style={{ background: `hsl(${hue} 60% 42%)`, fontSize: size * 0.42 }}>{[...(name || '?')][0].toUpperCase()}</span>
  );
  return onClick ? (
    <button
      type="button"
      className="fd-av"
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {inner}
    </button>
  ) : (
    <span className="fd-av" style={style}>
      {inner}
    </span>
  );
}

/** 본문: 링크 · 멘션 · 해시태그 (facets 없으면 링크만 찾아서) */
export function RichText({ text, facets, className }: { text: string; facets?: Facet[]; className?: string }) {
  const segs = useMemo(() => {
    const rt = new RT({ text, facets });
    if (!facets?.length) rt.detectFacetsWithoutResolution();
    return [...rt.segments()];
  }, [text, facets]);
  if (!text) return null;
  return (
    <div className={'fd-text' + (className ? ' ' + className : '')}>
      {segs.map((s, i) => {
        const stop = (e: React.MouseEvent) => e.stopPropagation();
        if (s.link)
          return (
            <a
              key={i}
              href={s.link.uri}
              onClick={(e) => {
                stop(e);
                e.preventDefault();
                openLink(s.link!.uri);
              }}
            >
              {s.text}
            </a>
          );
        if (s.mention)
          return (
            <a
              key={i}
              href="#"
              onClick={(e) => {
                stop(e);
                e.preventDefault();
                push({ k: 'profile', actor: s.mention!.did });
              }}
            >
              {s.text}
            </a>
          );
        if (s.tag)
          return (
            <a
              key={i}
              href="#"
              onClick={(e) => {
                stop(e);
                e.preventDefault();
                push({ k: 'tag', tag: s.tag!.tag });
              }}
            >
              {s.text}
            </a>
          );
        return <span key={i}>{s.text}</span>;
      })}
    </div>
  );
}

export function Spinner({ size = 22 }: { size?: number }) {
  return <span className="fd-spin" style={{ width: size, height: size }} />;
}
