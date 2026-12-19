import { useEffect, useRef, useState } from 'react';
import type { AppBskyFeedDefs } from '@atproto/api';
import { useStore } from '../../lib/store';
import { bsky } from '../auth';
import { adultColdness, adultInterest, adultTick, clearSeen, forgetWord, learnedWords, lessAuthors, resetAdult, resetLearning } from '../memory';
import { adultCap } from '../algo';
import { unlessOf } from '../feed';
import { START_FEED_KEY } from '../../ui';
import { markDirty } from '../nav';
import { pinned } from '../prefs';
import {
  ADULT_LABEL,
  DISCOVER,
  addSource,
  algo,
  removeSource,
  resetAlgo,
  setAlgo,
  setSource,
  sharesOf,
  type AdultLevel,
  type AlgoSettings,
  type ReplyMode,
  type SourceKind,
  type LangMode,
  addWord,
  setWords,
} from '../settings';
import { Avatar, Spinner, compact } from './common';
import { Scroller } from './FeedList';
import { ScreenHead } from './Thread';
import { BI } from './icons';

const KIND: Record<SourceKind, string> = { follow: '팔로우', discover: 'Bluesky', feed: '피드', search: '검색', liked: '학습' };

const set = (p: Partial<AlgoSettings>) => {
  setAlgo(p);
  markDirty(true);
};

/**
 * 슬라이더: 손잡이를 잡고 끌 때만 움직인다 (막대를 그냥 누르거나 스크롤하다 스쳐도 값이 안 바뀜).
 * 키보드(좌우 화살표)로도 조절할 수 있다.
 */
function Slider({ value, onChange, min = 0, max = 100, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const pct = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;
  const fromX = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (x - r.left) / r.width));
    const v = Math.round((min + f * (max - min)) / step) * step;
    return Math.min(max, Math.max(min, Number(v.toFixed(4))));
  };
  return (
    <div className={'fd-slider' + (drag ? ' drag' : '')} ref={track} style={{ ['--p' as string]: pct + '%' }}>
      <i className="fd-sl-fill" />
      <span
        className="fd-sl-thumb"
        role="slider"
        tabIndex={0}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          setDrag(true);
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          const v = fromX(e.clientX);
          if (v !== value) onChange(v);
        }}
        onPointerUp={() => setDrag(false)}
        onPointerCancel={() => setDrag(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(max, value + step));
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(min, value - step));
        }}
      />
    </div>
  );
}

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="fd-seg">
      {options.map((o) => (
        <button key={String(o.v)} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return <button className={'fd-toggle' + (on ? ' on' : '')} role="switch" aria-checked={on} onClick={() => onChange(!on)} />;
}

/** 피드 찾기 (인기 피드 검색) + 내 고정·저장 피드 */
function FeedFinder() {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<AppBskyFeedDefs.GeneratorView[] | null>(null);
  const [busy, setBusy] = useState(false);
  const sources = useStore(algo, (s) => s.sources);
  const has = (uri: string) => sources.some((x) => x.uri === uri) || (uri === DISCOVER && sources.some((x) => x.kind === 'discover'));

  const search = async (query: string) => {
    setBusy(true);
    try {
      const r = await bsky().app.bsky.unspecced.getPopularFeedGenerators({ query: query || undefined, limit: 20 });
      setRes(r.data.feeds);
    } catch {
      setRes([]);
    }
    setBusy(false);
  };
  // 처음엔 내가 고정한 피드
  useEffect(() => {
    const uris = pinned.filter((u) => u !== DISCOVER);
    if (!uris.length) return;
    bsky()
      .app.bsky.feed.getFeedGenerators({ feeds: uris })
      .then((r) => setRes((cur) => cur ?? r.data.feeds))
      .catch(() => {});
  }, []);

  return (
    <div className="fd-finder">
      <form
        className="fd-search"
        onSubmit={(e) => {
          e.preventDefault();
          search(q.trim());
        }}
      >
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="피드 이름으로 찾기 (예: art, photo, nsfw)" enterKeyHint="search" />
        <button className="fd-btn blue sm" type="submit">
          찾기
        </button>
      </form>
      {busy && (
        <div className="fd-sentinel">
          <Spinner />
        </div>
      )}
      {!busy && res && !res.length && <p className="fd-hint">찾는 피드가 없어요.</p>}
      {!busy &&
        res?.map((g) => (
          <div key={g.uri} className="fd-feedrow">
            <Avatar src={g.avatar} name={g.displayName} size={36} />
            <div className="fd-fr-b">
              <b>{g.displayName}</b>
              <span>
                @{g.creator.handle} · 좋아요 {compact(g.likeCount ?? 0)}
              </span>
              {g.description && <p>{g.description}</p>}
            </div>
            <button
              className={'fd-pill' + (has(g.uri) ? ' on' : '')}
              disabled={has(g.uri)}
              onClick={() => {
                addSource({ kind: 'feed', label: g.displayName, uri: g.uri, weight: 2 });
                markDirty(true);
              }}
            >
              {has(g.uri) ? <BI.Check size={14} /> : <BI.Plus size={14} />}
              {has(g.uri) ? '추가됨' : '추가'}
            </button>
          </div>
        ))}
    </div>
  );
}

function KeywordAdd() {
  const [q, setQ] = useState('');
  return (
    <form
      className="fd-search"
      onSubmit={(e) => {
        e.preventDefault();
        const v = q.trim();
        if (!v) return;
        addSource({ kind: 'search', label: v, q: v, weight: 2 });
        markDirty(true);
        setQ('');
      }}
    >
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="검색어 또는 #해시태그" enterKeyHint="done" />
      <button className="fd-btn blue sm" type="submit">
        추가
      </button>
    </form>
  );
}

const STRENGTH = ['', '약하게', '보통', '강하게', '아주 강하게', '빼기'];

/** 관심 / 덜 보기 키워드 목록 */
function WordList({ kind }: { kind: 'likeWords' | 'lessWords' }) {
  const list = useStore(algo, (s) => s[kind]);
  const [w, setW] = useState('');
  const max = kind === 'likeWords' ? 4 : 5;
  const change = (word: string, n: number) => {
    setWords(kind, list.map((x) => (x.w === word ? { ...x, n } : x)));
    markDirty(true);
  };
  return (
    <div className="fd-words">
      <form
        className="fd-search"
        onSubmit={(e) => {
          e.preventDefault();
          const v = (e.currentTarget.elements.namedItem('w') as HTMLInputElement).value;
          if (!v.trim()) return;
          addWord(kind, v, 2);
          markDirty(true);
          setW('');
        }}
      >
        <input name="w" value={w} onChange={(e) => setW(e.target.value)} placeholder={kind === 'likeWords' ? '좋아하는 단어 · #태그' : '보기 싫은 단어 · #태그'} enterKeyHint="done" />
        <button className="fd-btn blue sm" type="submit">
          추가
        </button>
      </form>
      {list.map((x) => (
        <div key={x.w} className={'fd-word ' + (kind === 'likeWords' ? 'like' : 'less')}>
          <b>{x.w}</b>
          <select value={x.n} onChange={(e) => change(x.w, Number(e.target.value))}>
            {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {STRENGTH[n]}
              </option>
            ))}
          </select>
          <button
            className="fd-ic sm"
            aria-label="빼기"
            onClick={() => {
              setWords(kind, list.filter((y) => y.w !== x.w));
              markDirty(true);
            }}
          >
            <BI.Close size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** 학습된 단어: 좋아한(+) · 싫어한(−) 단어 상위. 고정하면 관심/덜 보기 키워드로 */
function Learned() {
  const [gen, setGen] = useState(0);
  const list = learnedWords(24);
  if (!list.length) return <p className="fd-hint">아직 학습된 단어가 없어요. 좋아요 · 리포스트 · 저장 · 관심 없음을 누르면 쌓여요.</p>;
  return (
    <div className="fd-chips" key={gen}>
      {list.map(({ w, v }) => (
        <span key={w} className={'fd-lchip ' + (v > 0 ? 'pos' : 'neg')}>
          <button
            title="키워드로 고정"
            onClick={() => {
              addWord(v > 0 ? 'likeWords' : 'lessWords', w, 2);
              markDirty(true);
            }}
          >
            {w} <em>{v > 0 ? '+' : ''}{v.toFixed(1)}</em>
          </button>
          <button
            aria-label="잊기"
            onClick={() => {
              forgetWord(w);
              markDirty(true);
              setGen((g) => g + 1);
            }}
          >
            <BI.Close size={11} />
          </button>
        </span>
      ))}
    </div>
  );
}

function LessList() {
  const m = useStore(lessAuthors, (x) => x);
  const ids = Object.keys(m);
  if (!ids.length) return <p className="fd-hint">글 메뉴(…)의 '이 계정 덜 보기'로 고른 계정이 여기에 나와요.</p>;
  return (
    <div className="fd-words">
      {ids.map((did) => (
        <div key={did} className="fd-word less">
          <b>{m[did]}</b>
          <button
            className="fd-btn ghost sm"
            onClick={() => {
              unlessOf(did);
              markDirty(true);
            }}
          >
            풀기
          </button>
        </div>
      ))}
    </div>
  );
}

/** 성인 글: 지금 관심도와 맞춤에 섞이는 최대 비율 */
function AdultInfo({ level }: { level: number }) {
  useStore(adultTick, (n) => n);
  const i = adultInterest();
  const cap = adultCap(level, i, adultColdness());
  return (
    <>
      <small>
        {level === 0 && '성인 라벨이 붙은 글을 맞춤에서 빼요.'}
        {level === 1 && '처음엔 일반 글 사이에 가끔(약 8%)만 섞고, 좋아요 · 저장 · 크게 보기를 하면 늘리고, 그냥 지나치거나 관심 없음을 누르면 줄여요.'}
        {level >= 2 && '성인 글을 자주(최대 90%) 보여주고, 같은 조건이면 더 위로 올려요.'}
      </small>
      {level === 1 && (
        <div className="fd-adult">
          <span>
            관심도 <b>{Math.round(i * 100)}%</b>
          </span>
          <span>
            지금 최대 비율 <b>{Math.round(cap * 100)}%</b>
          </span>
          <button
            className="fd-link"
            onClick={() => {
              resetAdult();
              markDirty(true);
            }}
          >
            처음부터
          </button>
        </div>
      )}
    </>
  );
}

function StartFeed() {
  const [on, setOn] = useState(localStorage.getItem(START_FEED_KEY) === '1');
  return (
    <div className="fd-row-set">
      <span>앱을 켤 때 피드부터 열기</span>
      <Toggle
        on={on}
        onChange={(v) => {
          setOn(v);
          if (v) localStorage.setItem(START_FEED_KEY, '1');
          else localStorage.removeItem(START_FEED_KEY);
        }}
      />
    </div>
  );
}

export function SettingsScreen({ active }: { active: boolean }) {
  const s = useStore(algo, (x) => x);
  const shares = sharesOf(s.sources);
  const [cleared, setCleared] = useState('');
  return (
    <div className="fd-screen-in">
      <ScreenHead title="맞춤 피드 알고리즘" />
      <Scroller active={active}>
        <div className="fd-set">
          <section>
            <h3>소스 비율</h3>
            <p className="fd-hint">어디서 글을 가져와 얼마나 섞을지 정해요. 비중은 서로 상대값이고, 0이면 쓰지 않아요.</p>
            {s.sources.map((src) => (
              <div key={src.id} className="fd-src">
                <div className="fd-src-top">
                  <span className="fd-kind">{KIND[src.kind]}</span>
                  <b>{src.label}</b>
                  <span className="fd-pct">{shares[src.id]}%</span>
                  {src.kind !== 'follow' && src.kind !== 'discover' && (
                    <button
                      className="fd-ic sm"
                      aria-label="빼기"
                      onClick={() => {
                        removeSource(src.id);
                        markDirty(true);
                      }}
                    >
                      <BI.Close size={14} />
                    </button>
                  )}
                </div>
                <Slider
                  value={src.weight}
                  max={10}
                  onChange={(v) => {
                    setSource(src.id, { weight: v });
                    markDirty(true);
                  }}
                />
              </div>
            ))}
            <div className="fd-mixbar">
              {s.sources
                .filter((x) => shares[x.id] > 0)
                .map((x, i) => (
                  <i key={x.id} style={{ width: shares[x.id] + '%', background: `hsl(${(i * 67 + 205) % 360} 80% 58%)` }} title={x.label} />
                ))}
            </div>
          </section>

          <section>
            <h3>피드 추가</h3>
            <p className="fd-hint">다른 사람이 만든 피드를 맞춤에 섞어요. 성인 콘텐츠 피드도 여기서 찾아 넣을 수 있어요.</p>
            <FeedFinder />
          </section>

          <section>
            <h3>검색어 · 해시태그 추가</h3>
            <p className="fd-hint">최근 3일 안의 인기 글을 가져와요.</p>
            <KeywordAdd />
          </section>

          <section>
            <h3>순위</h3>
            <label className="fd-field">
              <span>
                인기 위주 <em>↔</em> 최신 위주
              </span>
              <Slider value={s.freshness} onChange={(v) => set({ freshness: v })} />
            </label>
            <label className="fd-field">
              <span>
                Bluesky 순서 따르기 <em>{s.keepOrder}%</em>
              </span>
              <Slider value={s.keepOrder} onChange={(v) => set({ keepOrder: v })} />
              <small>높을수록 Discover·피드가 준 순서를 그대로 쓰고, 낮을수록 위 인기/최신 점수로 다시 정렬해요.</small>
            </label>
            <label className="fd-field">
              <span>
                팔로우한 사람 가산 <em>+{s.followBoost}%</em>
              </span>
              <Slider value={s.followBoost} max={200} step={5} onChange={(v) => set({ followBoost: v })} />
            </label>
            <div className="fd-field">
              <span>성인 콘텐츠</span>
              <Seg<AdultLevel> value={s.adult === 2 ? 3 : s.adult} options={([0, 1, 3] as AdultLevel[]).map((v) => ({ v, label: ADULT_LABEL[v] }))} onChange={(v) => set({ adult: v })} />
              <AdultInfo level={s.adult} />
            </div>
          </section>

          <section>
            <h3>언어</h3>
            <div className="fd-field">
              <Seg<LangMode>
                value={s.lang}
                options={[
                  { v: 'ko', label: '한국어만' },
                  { v: 'koFirst', label: '한국어 우선' },
                  { v: 'any', label: '상관없음' },
                ]}
                onChange={(v) => set({ lang: v })}
              />
              <small>글에 적힌 언어(없으면 한글이 있는지)로 판단해요.</small>
            </div>
            {s.lang === 'koFirst' && (
              <>
                <label className="fd-field">
                  <span>
                    한국어 글 <em>×{(s.koBoost / 100).toFixed(1)}</em>
                  </span>
                  <Slider value={s.koBoost} min={100} max={500} step={10} onChange={(v) => set({ koBoost: v })} />
                </label>
                <label className="fd-field">
                  <span>
                    외국어 글 <em>×{(s.foreignMult / 100).toFixed(2)}</em>
                  </span>
                  <Slider value={s.foreignMult} min={0} max={100} step={5} onChange={(v) => set({ foreignMult: v })} />
                </label>
              </>
            )}
          </section>

          <section>
            <h3>관심 키워드</h3>
            <p className="fd-hint">어느 소스에서 온 글이든 본문이나 태그에 이 단어가 있으면 위로 올려요. (소스로 가져오려면 위 '검색어 · 해시태그 추가')</p>
            <WordList kind="likeWords" />
          </section>

          <section>
            <h3>덜 보기 키워드</h3>
            <p className="fd-hint">이 단어가 있으면 아래로 내려요. '빼기'는 아예 안 보여줘요.</p>
            <WordList kind="lessWords" />
          </section>

          <section>
            <h3>학습</h3>
            <div className="fd-row-set">
              <span>좋아요 · 리포스트 · 저장 · 관심 없음으로 학습</span>
              <Toggle on={s.learn} onChange={(v) => set({ learn: v })} />
            </div>
            <label className="fd-field">
              <span>
                학습 세기 <em>{s.learnPower}%</em>
              </span>
              <Slider value={s.learnPower} max={200} step={10} onChange={(v) => set({ learnPower: v })} />
            </label>
            <div className="fd-field">
              <span>학습된 단어</span>
              <small>눌러서 키워드로 고정하거나 ×로 잊게 할 수 있어요.</small>
              <Learned />
            </div>
            <div className="fd-field">
              <span>덜 보기 계정</span>
              <LessList />
            </div>
          </section>

          <section>
            <h3>거르기</h3>
            <div className="fd-row-set">
              <span>링크 + 키워드 도배(스팸) 거르기</span>
              <Toggle on={s.spam} onChange={(v) => set({ spam: v })} />
            </div>
            <div className="fd-row-set">
              <span>팔로잉 · 고정 피드 탭에도 적용</span>
              <Toggle on={s.filterRaw} onChange={(v) => set({ filterRaw: v })} />
            </div>
            <label className="fd-field">
              <span>
                같은 사람 다시 보기 전 간격 <em>{s.authorGap}개</em>
              </span>
              <Slider value={s.authorGap} min={0} max={10} onChange={(v) => set({ authorGap: v })} />
            </label>
          </section>

          <section>
            <h3>표시</h3>
            <div className="fd-field">
              <span>답글</span>
              <Seg<ReplyMode>
                value={s.replies}
                options={[
                  { v: 'none', label: '숨기기' },
                  { v: 'follow', label: '팔로우끼리' },
                  { v: 'all', label: '모두' },
                ]}
                onChange={(v) => set({ replies: v })}
              />
            </div>
            <div className="fd-row-set">
              <span>리포스트 보기</span>
              <Toggle on={s.reposts} onChange={(v) => set({ reposts: v })} />
            </div>
            <div className="fd-row-set">
              <span>본 글 다시 보지 않기</span>
              <Toggle on={s.hideSeen} onChange={(v) => set({ hideSeen: v })} />
            </div>
            <div className="fd-btnrow">
              <button
                className="fd-btn ghost sm"
                onClick={() => {
                  clearSeen();
                  markDirty(true);
                  setCleared('본 글 기록을 지웠어요.');
                }}
              >
                본 글 기록 지우기
              </button>
              <button
                className="fd-btn ghost sm"
                onClick={() => {
                  resetLearning();
                  markDirty(true);
                  setCleared('학습을 초기화했어요.');
                }}
              >
                학습 초기화
              </button>
              <button
                className="fd-btn ghost sm"
                onClick={() => {
                  resetAlgo();
                  markDirty(true);
                  setCleared('기본값으로 되돌렸어요.');
                }}
              >
                기본값으로
              </button>
            </div>
            {cleared && <p className="fd-hint ok">{cleared}</p>}
          </section>

          <section>
            <h3>앱</h3>
            <StartFeed />
          </section>
        </div>
      </Scroller>
    </div>
  );
}
