import { useEffect, useState } from 'react';
import type { AppBskyFeedDefs } from '@atproto/api';
import { useStore } from '../../lib/store';
import { bsky } from '../auth';
import { clearSeen, resetLearning } from '../memory';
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

function Slider({ value, onChange, min = 0, max = 100, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <input
      type="range"
      className="fd-range"
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ ['--p' as string]: ((value - min) / (max - min)) * 100 + '%' }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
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
              <Seg<AdultLevel> value={s.adult} options={([0, 1, 2, 3] as AdultLevel[]).map((v) => ({ v, label: ADULT_LABEL[v] }))} onChange={(v) => set({ adult: v })} />
              <small>성인 라벨이 붙은 글을 빼거나, 같은 조건이면 더 위로 올려요.</small>
            </div>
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
            <div className="fd-row-set">
              <span>좋아요·리포스트로 학습</span>
              <Toggle on={s.learn} onChange={(v) => set({ learn: v })} />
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
        </div>
      </Scroller>
    </div>
  );
}
