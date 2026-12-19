import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PageHead } from './Games';
import { I } from '../components/Icons';
import { useStore } from '../lib/store';
import { openExternal } from '../native';
import { go, useGame } from '../ui';
import { WATCH_BOX_SEC, WATCH_GAP, WATCH_REWARD, WATCH_STEPS, WATCH_STEP_SEC, watchToday } from '../engine/game';
import { BOX_TABLE } from '../engine/config';
import { send } from '../engine/store';
import { BoxOpen } from '../fx/BoxOpen';
import { hold } from '../casino/reveal';
import {
  blockedCount,
  blockedLog,
  browserAvailable,
  hostOf,
  media,
  nav,
  openUrl,
  panel,
  recent,
  setOption,
  settings,
  toggleBookmark,
  view,
  type Blocked,
  type BrowserOpts,
  type Link,
  type Sheet,
} from '../browser/panel';

export const RELEASES = 'https://github.com/yousungcake-wq/muffin-trade/releases/latest';

/** 바로가기 (주소만 담은 링크) */
const QUICK: Link[] = [
  { title: 'YouTube', url: 'https://m.youtube.com' },
  { title: '네이버', url: 'https://m.naver.com' },
  { title: 'Google', url: 'https://www.google.com' },
];

export function BrowserPage() {
  if (!browserAvailable) return <WebOnly />;
  return <NativeBrowser />;
}

/** 브라우저 = 피드(Bluesky) · 검색(웹) */
export function BrowserTabs() {
  return (
    <div className="bro-tabs" role="tablist">
      <button role="tab" aria-selected={false} onClick={() => go('feed')}>
        피드
      </button>
      <button role="tab" aria-selected className="on">
        검색
      </button>
    </div>
  );
}

/** 웹에서는 안내만 */
function WebOnly() {
  return (
    <div className="page-wide lobby">
      <PageHead title="브라우저" back={false} />
      <BrowserTabs />
      <section className="card browser-soon">
        <div className="bs-icon">
          <I.Globe size={36} />
        </div>
        <b>안드로이드 앱 전용 기능이에요</b>
        <p className="muted">앱에서 좋아하는 영상 사이트를 열어 두고, 영상은 작은 창으로 띄운 채 게임을 할 수 있어요.</p>
        <div className="bs-reward">
          <I.Gift size={18} />
          <span>
            앱에서 영상을 보면 <b>하루 {WATCH_REWARD * WATCH_STEPS} USDT</b> + <b>1시간 랜덤박스</b>
          </span>
        </div>
        <ul className="bs-list">
          <li>영상 창 확대·축소·이동, 화면 밖으로 밀어 두기</li>
          <li>영상이 끝나면 다음 영상 자동 재생</li>
          <li>광고·팝업·링크 납치 차단</li>
        </ul>
        <button className="btn-accent" onClick={() => openExternal(RELEASES)}>
          앱 내려받기 (APK)
        </button>
      </section>
    </div>
  );
}

function NativeBrowser() {
  const sheet = useStore(view, (v) => v.sheet);
  const url = useStore(panel, (s) => s.url);
  const body = useRef<HTMLDivElement>(null);
  const shown: Sheet = sheet ?? (url ? null : 'home');

  // 본문 자리(웹페이지가 올라갈 곳)를 재서 알려 준다
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      view.set((v) => {
        const rect = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
        const p = v.rect;
        return p && p.x === rect.x && p.y === rect.y && p.w === rect.w && p.h === rect.h ? v : { ...v, rect };
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    // 화면 전환 애니메이션·주소창 키보드 등으로 위치가 늦게 잡히는 경우
    const t = setTimeout(measure, 350);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      clearTimeout(t);
      view.set((v) => ({ ...v, rect: null }));
    };
  }, []);

  return (
    <div className="bro">
      <BrowserTabs />
      <Toolbar />
      <Progress />
      <div className="bro-body" ref={body}>
        {shown === 'home' && <Home />}
        {shown === 'menu' && <Menu />}
        {shown === 'blocked' && <BlockedSheet />}
      </div>
    </div>
  );
}

const setSheet = (s: Sheet) => view.set((v) => ({ ...v, sheet: s }));
const toggleSheet = (s: Sheet) => view.set((v) => ({ ...v, sheet: v.sheet === s ? null : s }));

function Toolbar() {
  const st = useStore(panel, (s) => s);
  const sheet = useStore(view, (v) => v.sheet);
  const blocked = useStore(blockedCount, (n) => n);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) setText(st.url);
  }, [st.url, editing]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    input.current?.blur();
    openUrl(text);
  };
  return (
    <div className="bro-bar">
      <button className="bro-ic" onClick={() => (sheet ? setSheet(null) : nav('back'))} disabled={!sheet && !st.canBack} aria-label="뒤로">
        <I.ChevronLeft size={20} />
      </button>
      <button className="bro-ic" onClick={() => toggleSheet('home')} aria-label="브라우저 홈">
        <I.Home size={18} />
      </button>
      <form className="bro-url" onSubmit={submit}>
        {!editing && st.url.startsWith('https://') && <I.Shield size={13} className="bro-lock" />}
        <input
          ref={input}
          value={editing ? text : st.url ? hostOf(st.url) : ''}
          placeholder="검색하거나 주소 입력"
          inputMode="url"
          enterKeyHint="go"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onFocus={(e) => {
            setEditing(true);
            setText(st.url);
            // 키보드가 올라오는 동안 웹페이지가 입력창을 가리지 않게 홈 시트로
            if (!view.get().sheet && !st.url) setSheet('home');
            requestAnimationFrame(() => e.target.select());
          }}
          onBlur={() => setEditing(false)}
          onChange={(e) => setText(e.target.value)}
        />
        {st.url && !editing && (
          <button type="button" className="bro-reload" onClick={() => nav(st.loading ? 'stop' : 'reload')} aria-label={st.loading ? '멈춤' : '새로고침'}>
            {st.loading ? <I.Close size={15} /> : <I.Refresh size={15} />}
          </button>
        )}
      </form>
      <button className={'bro-ic' + (sheet === 'blocked' ? ' on' : '')} onClick={() => toggleSheet('blocked')} aria-label="차단 기록">
        <I.Shield size={18} />
        {blocked + st.ads > 0 && <span className="bro-badge">{fmtCount(blocked + st.ads)}</span>}
      </button>
      <button className={'bro-ic' + (sheet === 'menu' ? ' on' : '')} onClick={() => toggleSheet('menu')} aria-label="메뉴">
        <I.More size={18} />
      </button>
    </div>
  );
}

const fmtCount = (n: number) => (n > 999 ? '999+' : String(n));

function Progress() {
  const { loading, progress } = useStore(panel, (s) => s);
  const sheet = useStore(view, (v) => v.sheet);
  if (!loading || sheet) return <div className="bro-prog" />;
  return (
    <div className="bro-prog">
      <i style={{ width: Math.max(8, progress) + '%' }} />
    </div>
  );
}

// ---------------------------------------------------------------- 홈

function Home() {
  const url = useStore(panel, (s) => s.url);
  const title = useStore(panel, (s) => s.title);
  const bookmarks = useStore(settings, (s) => s.bookmarks);
  const rec = useStore(recent, (r) => r);
  return (
    <div className="bro-sheet">
      {url && (
        <button className="bro-resume" onClick={() => setSheet(null)}>
          <span className="bro-fav">{hostOf(url).slice(0, 1).toUpperCase()}</span>
          <span className="bro-li-t">
            <b>{title || hostOf(url)}</b>
            <small>보던 페이지로 돌아가기</small>
          </span>
          <I.ChevronRight size={18} />
        </button>
      )}
      <WatchCard />
      <h3>바로가기</h3>
      <div className="bro-quick">
        {QUICK.map((q) => (
          <button key={q.url} onClick={() => openUrl(q.url)}>
            <span className="bro-fav lg">{q.title.slice(0, 1)}</span>
            <small>{q.title}</small>
          </button>
        ))}
      </div>
      {bookmarks.length > 0 && (
        <>
          <h3>북마크</h3>
          <LinkList items={bookmarks} onRemove={(l) => toggleBookmark(l)} />
        </>
      )}
      {rec.length > 0 && (
        <>
          <h3>
            최근 방문
            <button className="bro-clear" onClick={() => recent.set([])}>
              지우기
            </button>
          </h3>
          <LinkList items={rec} />
        </>
      )}
      <Tips />
    </div>
  );
}

/** 오늘 영상 시청 보너스 진행 (10·20·30분에 10 USDT, 1시간에 보너스 상자) */
export function WatchCard({ compact }: { compact?: boolean }) {
  const w = useGame((g) => g.watch);
  const boxes = useGame((g) => g.watchBoxes ?? 0);
  const playing = useStore(panel, (s) => s.playing && s.hasVideo && s.mode !== 'hidden');
  const [, force] = useState(0);
  const [prize, setPrize] = useState<{ amount: number; tier: number; release: () => void; n: number } | null>(null);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [playing]);
  const now = Date.now();
  const t = watchToday({ watch: w } as Parameters<typeof watchToday>[0], now);
  const full = WATCH_BOX_SEC;
  // 서버 기록 + 마지막 신호 뒤 지난 시간 (화면 표시용 추정)
  const live = playing && t.at ? Math.min(WATCH_GAP, (now - t.at) / 1000) : 0;
  const sec = Math.min(full, t.sec + live);
  const done = !!t.box;
  const mm = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  const nextAt = t.paid < WATCH_STEPS ? WATCH_STEP_SEC * (t.paid + 1) : WATCH_BOX_SEC;
  const open = async () => {
    if (opening) return;
    setOpening(true);
    const r = await send<{ amount: number }>('openWatchBox');
    setOpening(false);
    if (!r) return;
    const release = hold(r.amount, 30_000);
    setPrize({ amount: r.amount, tier: Math.max(0, BOX_TABLE.findIndex((b) => b.amount === r.amount)), release, n: Date.now() });
  };
  return (
    <div className={'bro-watch' + (compact ? ' compact' : '') + (playing ? ' on' : '') + (done && !boxes ? ' done' : '')}>
      <div className="bw-top">
        <b>영상 시청 보너스</b>
        <span>
          {done ? '오늘 보너스를 모두 받았어요' : playing ? `시청 중 · 다음 보너스까지 ${mm(Math.max(0, nextAt - sec))}` : '영상을 틀면 시간이 쌓여요'}
        </span>
      </div>
      <div className="bw-bar">
        <i style={{ width: (sec / full) * 100 + '%' }} />
        {Array.from({ length: WATCH_STEPS }, (_, k) => (
          <em key={k} className={t.paid > k ? 'got' : ''} style={{ left: ((WATCH_STEP_SEC * (k + 1)) / full) * 100 + '%' }}>
            +{WATCH_REWARD}
          </em>
        ))}
        <em className={'box' + (done ? ' got' : '')} style={{ left: '100%' }}>
          <I.Gift size={12} /> 상자
        </em>
      </div>
      {boxes > 0 && (
        <button className="btn-accent bw-open" disabled={opening} onClick={open}>
          <I.Gift size={16} /> 보너스 상자 열기{boxes > 1 ? ` (${boxes})` : ''}
        </button>
      )}
      {!compact && (
        <small className="muted">
          오늘 {mm(sec)} 시청 · 어떤 사이트든 영상이 재생되면 10·20·30분에 {WATCH_REWARD} USDT씩, 1시간이면 랜덤박스 하나 (00:00 KST 초기화)
        </small>
      )}
      {prize && (
        <BoxOpen
          key={prize.n}
          prize={prize.amount}
          tier={prize.tier}
          release={prize.release}
          onClose={() => {
            prize.release();
            setPrize(null);
          }}
        />
      )}
    </div>
  );
}

function LinkList({ items, onRemove }: { items: Link[]; onRemove?: (l: Link) => void }) {
  return (
    <div className="bro-list">
      {items.map((l) => (
        <div className="bro-li" key={l.url}>
          <button className="bro-li-main" onClick={() => openUrl(l.url)}>
            <span className="bro-fav">{hostOf(l.url).slice(0, 1).toUpperCase()}</span>
            <span className="bro-li-t">
              <b>{l.title || hostOf(l.url)}</b>
              <small>{hostOf(l.url)}</small>
            </span>
          </button>
          {onRemove && (
            <button className="bro-ic sm" onClick={() => onRemove(l)} aria-label="삭제">
              <I.Close size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function Tips() {
  return (
    <div className="bro-tips muted">
      <b>작은 창으로 보기</b>
      <p>영상을 틀어 둔 채 다른 화면으로 가면 영상만 작은 창으로 계속 재생돼요.</p>
      <p>끌어서 이동 · 두 손가락으로 크기 조절 · 화면 밖으로 밀어 두기 · 한 번 탭하면 조작 버튼 · 두 번 탭하면 크게</p>
    </div>
  );
}

// ---------------------------------------------------------------- 메뉴

const OPTS: { k: keyof BrowserOpts; t: string; d: string }[] = [
  { k: 'adblock', t: '광고 차단', d: '알려진 광고·추적 주소를 막고 광고 자리를 숨겨요' },
  { k: 'popups', t: '팝업 차단', d: '새 창·팝언더를 막아요. 같은 사이트 링크는 지금 창에서 열어요' },
  { k: 'hijack', t: '링크 납치 차단', d: '누르지 않은 다른 사이트로 끌려가는 것, 앱·스토어 실행을 막아요' },
  { k: 'autoNext', t: '다음 영상 자동 재생', d: '영상이 끝나면 페이지의 다음(추천) 영상으로 넘어가요' },
];

function Menu() {
  const st = useStore(panel, (s) => s);
  const s = useStore(settings, (x) => x);
  const marked = s.bookmarks.some((b) => b.url === st.url);
  return (
    <div className="bro-sheet">
      {st.url && (
        <>
          <div className="bro-page">
            <b>{st.title || hostOf(st.url)}</b>
            <small>{st.url}</small>
          </div>
          <div className="bro-actions">
            <Act icon={<I.Star size={18} />} on={marked} label={marked ? '북마크됨' : '북마크'} onClick={() => toggleBookmark({ title: st.title, url: st.url })} />
            <Act icon={<I.ChevronRight size={18} />} label="앞으로" disabled={!st.canForward} onClick={() => (nav('forward'), setSheet(null))} />
            <Act icon={<I.Skip size={18} />} label="다음 영상" disabled={!st.hasVideo} onClick={() => (media('next'), setSheet(null))} />
            <Act icon={<I.External size={18} />} label="외부에서 열기" onClick={() => openExternal(st.url)} />
          </div>
        </>
      )}
      <h3>차단 · 재생</h3>
      <div className="bro-list">
        {OPTS.map((o) => (
          <label className="bro-opt" key={o.k}>
            <span className="bro-li-t">
              <b>{o.t}</b>
              <small>{o.d}</small>
            </span>
            <input type="checkbox" className="switch" checked={s[o.k]} onChange={(e) => setOption(o.k, e.target.checked)} />
          </label>
        ))}
      </div>
      <Tips />
    </div>
  );
}

function Act({ icon, label, onClick, disabled, on }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; on?: boolean }) {
  return (
    <button className={'bro-act' + (on ? ' on' : '')} onClick={onClick} disabled={disabled}>
      {icon}
      <small>{label}</small>
    </button>
  );
}

// ---------------------------------------------------------------- 차단 기록

const KIND: Record<Blocked['kind'], string> = { popup: '팝업', redirect: '링크 납치', app: '앱 실행', ad: '광고 페이지' };

function BlockedSheet() {
  const log = useStore(blockedLog, (l) => l);
  const ads = useStore(panel, (s) => s.ads);
  const n = useStore(blockedCount, (x) => x);
  return (
    <div className="bro-sheet">
      <div className="bro-stats">
        <div>
          <b>{ads.toLocaleString()}</b>
          <small>광고 요청</small>
        </div>
        <div>
          <b>{n.toLocaleString()}</b>
          <small>팝업 · 납치 · 앱 실행</small>
        </div>
      </div>
      <h3>최근 막은 것</h3>
      {log.length === 0 ? (
        <p className="muted bro-empty">아직 막은 게 없어요</p>
      ) : (
        <div className="bro-list">
          {log.map((b, i) => (
            <div className="bro-li" key={b.at + ':' + i}>
              <span className="bro-li-t">
                <b>
                  <span className="bro-kind">{KIND[b.kind]}</span> {hostOf(b.url)}
                </b>
                <small>{b.url}</small>
              </span>
              {b.url.startsWith('http') && (
                <button className="btn-ghost sm" onClick={() => openUrl(b.url)}>
                  열기
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="muted bro-note">잘못 막혔다면 ‘열기’로 직접 열 수 있어요. 자주 막히는 사이트는 메뉴에서 차단을 끌 수 있어요.</p>
    </div>
  );
}
