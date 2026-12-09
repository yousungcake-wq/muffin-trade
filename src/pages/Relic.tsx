import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHead } from './Games';
import { Empty, Tabs } from '../components/Common';
import { I } from '../components/Icons';
import { RelicArt } from '../relic/RelicArt';
import { Avatar, GradeTag, RelicSheet, RelicTile, sellerName } from '../relic/ui';
import { relicDraw, relicMarket, relicSearch, relicStatus, type MarketPage, type MarketSort, type RelicStatus } from '../relic/api';
import { GRADES, MATERIALS, RELIC_PER_USER, RELIC_PRICE, TYPES, gradeOf, gradePct, type Relic } from '../relic/catalog';
import { fmtUsd } from '../lib/format';
import { fmtDuration } from '../lib/time';
import { goUser, useGame, useNow } from '../ui';
import { sfx } from '../fx/sound';
import { celebrate, flash, shake, vibrate } from '../fx/fx';

type Tab = 'draw' | 'market' | 'find';
const TAB_KEY = 'muffin-trade:relic:tab';

export function RelicPage() {
  const [tab, setTabRaw] = useState<Tab>(() => (localStorage.getItem(TAB_KEY) as Tab) || 'draw');
  const setTab = (t: Tab) => {
    setTabRaw(t);
    localStorage.setItem(TAB_KEY, t);
  };
  return (
    <div className="page-wide relic-page">
      <PageHead title="Relic" sub="하루 20개 · 세상에 하나뿐인 조합" />
      <Tabs
        items={[
          { value: 'draw', label: '오늘의 유물' },
          { value: 'market', label: '거래소' },
          { value: 'find', label: '찾기' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'draw' && <DrawTab />}
      {tab === 'market' && <MarketTab />}
      {tab === 'find' && <FindTab />}
    </div>
  );
}

// ── 뽑기 ─────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function DrawTab() {
  const [st, setSt] = useState<RelicStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [got, setGot] = useState<Relic | null>(null);
  const [view, setView] = useState<Relic | null>(null);
  const balance = useGame((g) => g.balance);
  const now = useNow(1000);
  // 미리보기: 무작위 유물이 계속 바뀐다
  const [peek, setPeek] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPeek((x) => x + 1), 1400);
    return () => clearInterval(t);
  }, []);
  const load = useCallback(async () => setSt((await relicStatus()) ?? null), []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);
  // 자정이 지나면 새로
  useEffect(() => {
    if (st && now >= st.resetAt) void load();
  }, [now, st, load]);

  const draw = async () => {
    if (busy) return;
    setBusy(true);
    setOpening(true);
    sfx.drop();
    const [r] = await Promise.all([relicDraw(), sleep(1500)]);
    setOpening(false);
    setBusy(false);
    void load();
    if (!r) return;
    const gi = gradeOf(r.model);
    setGot(r);
    flash(GRADES[gi].color + '88');
    shake(Math.min(3, 1 + Math.floor(gi / 2)));
    vibrate(gi >= 4 ? [80, 40, 80, 40, 200] : [40, 30, 60]);
    if (gi >= 2) celebrate({ amount: 0, mult: [1, 1, 3, 6, 20, 100][gi], noCombo: true, noBanner: true, tier: (gi >= 4 ? 4 : 3) as 3 | 4 });
    else sfx.win(1, 1);
  };

  const p = {
    type: peek % TYPES.length,
    model: [0, 2, 1, 3, 0, 4, 2, 1, 5, 0, 3, 6, 1, 7][peek % 14],
    bg: (peek * 7) % 20,
    sym: (peek * 5) % 24,
  };
  const soldOut = !!st && st.left <= 0;
  const myOut = !!st && st.mine >= st.perUser;
  const poor = balance < RELIC_PRICE;

  return (
    <div className="rl-draw">
      <section className="rl-hero">
        <div className={'rl-chest' + (opening ? ' opening' : '')}>
          <div className="rl-chest-glow" />
          <div className="rl-peek" key={opening ? 'o' : peek}>
            <RelicArt r={p} size="100%" bare />
          </div>
          <div className="rl-q">?</div>
        </div>
        <div className="rl-hero-info">
          <div className="rl-stock">
            <div className="rl-stock-bar">
              <i style={{ width: `${st ? (st.left / st.total) * 100 : 100}%` }} />
            </div>
            <span>
              오늘 남은 유물 <b>{st ? st.left : '–'}</b> / {st?.total ?? 20}
            </span>
          </div>
          <div className="rl-hero-meta muted">
            내 뽑기 {st?.mine ?? 0} / {st?.perUser ?? RELIC_PER_USER} · 자정(KST)까지 {st ? fmtDuration(st.resetAt - now) : '–'}
          </div>
          <button className="btn-accent rl-draw-btn" disabled={busy || !st || soldOut || myOut || poor} onClick={draw}>
            {soldOut ? '오늘은 모두 나갔어요' : myOut ? '오늘 뽑기를 다 썼어요' : `${RELIC_PRICE} USDT로 뽑기`}
            {poor && !soldOut && !myOut && <small>잔고가 부족해요</small>}
          </button>
          <p className="muted rl-note">
            남은 수량은 자정에 시스템이 뽑아 거래소에 400–1,000 USDT로 올려요. 늦으면 거래소에서만 구할 수 있어요.
          </p>
        </div>
      </section>

      <section className="rl-odds">
        <h3>등급 확률</h3>
        <div className="rl-odds-row">
          {GRADES.map((g, i) => (
            <div key={g.key} className="rl-odd" style={{ ['--gc' as string]: g.color }}>
              <b>{g.name}</b>
              <span>{gradePct(i)}%</span>
              <small className="muted">{g.models.map((m) => MATERIALS[m].name).join(' · ')}</small>
            </div>
          ))}
        </div>
        <p className="muted">종류 14가지는 같은 확률. 배경 20가지 · 문양 24가지는 각자 희귀도가 따로 있어요.</p>
      </section>

      <section className="rl-dex">
        <h3>도감 · 14종</h3>
        <div className="rl-dex-grid">
          {TYPES.map((t, i) => (
            <div key={t.key} className="rl-dex-item">
              <RelicArt r={{ type: i, model: 3, bg: 0, sym: 0 }} size={56} bare still />
              <b>{t.name}</b>
              <small className="muted">{t.lore}</small>
            </div>
          ))}
        </div>
      </section>

      {got && (
        <div className="rl-reveal" onClick={() => setGot(null)}>
          <div className="rl-reveal-card" style={{ ['--gc' as string]: GRADES[gradeOf(got.model)].color }} onClick={(e) => e.stopPropagation()}>
            <div className="rl-rays" />
            <GradeTag model={got.model} />
            <div className="rl-reveal-art">
              <RelicArt r={got} size="100%" />
            </div>
            <b className="rl-reveal-name">
              {MATERIALS[got.model].name} {TYPES[got.type].name} <span>#{got.no}</span>
            </b>
            <div className="rl-row2">
              <button className="btn-ghost" onClick={() => (setView(got), setGot(null))}>
                자세히
              </button>
              <button className="btn-accent" onClick={() => setGot(null)}>
                확인
              </button>
            </div>
          </div>
        </div>
      )}
      {view && <RelicSheet r={view} onClose={() => setView(null)} />}
    </div>
  );
}

// ── 거래소 ───────────────────────────────────────────────────

function MarketTab() {
  const [type, setType] = useState(-1);
  const [sort, setSort] = useState<MarketSort>('new');
  const [seller, setSeller] = useState('');
  const [page, setPage] = useState<MarketPage | null>(null);
  const [more, setMore] = useState<Relic[]>([]);
  const [view, setView] = useState<Relic | null>(null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    const r = await relicMarket({ type: type >= 0 ? type : undefined, sort, seller: seller.trim().toLowerCase() || undefined });
    if (n !== seq.current) return;
    setPage(r ?? null);
    setMore([]);
  }, [type, sort, seller]);
  useEffect(() => {
    const t = setTimeout(load, seller ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, seller]);
  const items = [...(page?.items ?? []), ...more];
  const loadMore = async () => {
    const r = await relicMarket({ type: type >= 0 ? type : undefined, sort, seller: seller.trim().toLowerCase() || undefined, offset: items.length });
    if (r) setMore((m) => [...m, ...r.items]);
  };

  return (
    <div className="rl-market">
      <div className="rl-filters">
        <div className="rl-chips">
          <button className={type < 0 ? 'on' : ''} onClick={() => setType(-1)}>
            전체
          </button>
          {TYPES.map((t, i) => (
            <button key={t.key} className={type === i ? 'on' : ''} onClick={() => setType(i)}>
              {t.name}
            </button>
          ))}
        </div>
        <div className="rl-filter-row">
          <div className="input-wrap rl-seller">
            <I.Search size={14} />
            <input placeholder="판매자 아이디" value={seller} onChange={(e) => setSeller(e.target.value)} />
          </div>
          <select className="rl-sort" value={sort} onChange={(e) => setSort(e.target.value as MarketSort)}>
            <option value="new">최신순</option>
            <option value="low">낮은 가격</option>
            <option value="high">높은 가격</option>
            <option value="rare">희귀한 순</option>
          </select>
        </div>
      </div>
      {page === null ? (
        <Empty>불러오는 중…</Empty>
      ) : items.length === 0 ? (
        <Empty>판매 중인 유물이 없어요</Empty>
      ) : (
        <>
          <div className="rl-grid">
            {items.map((r) => (
              <RelicTile
                key={r.id}
                r={r}
                onClick={() => setView(r)}
                sub={
                  <>
                    <b className="rl-price">{fmtUsd(r.price)} USDT</b>
                    <span className="rl-seller-mini">
                      <Avatar r={page.avatars[r.owner]} name={sellerName(r.owner)} size={16} />
                      {sellerName(r.owner)}
                    </span>
                  </>
                }
              />
            ))}
          </div>
          {items.length < page.total && (
            <button className="btn-ghost rl-more" onClick={loadMore}>
              더 보기 ({page.total - items.length})
            </button>
          )}
        </>
      )}
      {view && <RelicSheet r={view} onClose={() => setView(null)} onChanged={load} />}
    </div>
  );
}

// ── 찾기 ─────────────────────────────────────────────────────

function FindTab() {
  const [q, setQ] = useState('');
  const [list, setList] = useState<string[] | null>(null);
  useEffect(() => {
    const v = q.trim().toLowerCase();
    if (!v) return setList(null);
    const t = setTimeout(async () => setList((await relicSearch(v)) ?? []), 250);
    return () => clearTimeout(t);
  }, [q]);
  const exact = q.trim().toLowerCase();
  return (
    <div className="rl-find">
      <div className="input-wrap">
        <I.Search size={16} />
        <input placeholder="아이디로 계정 찾기" value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="off" autoCorrect="off" />
      </div>
      {list && (
        <div className="rl-users">
          {list.map((u) => (
            <button key={u} onClick={() => goUser(u)}>
              <Avatar name={u} size={28} />
              <span>{u}</span>
              <I.ChevronRight size={16} />
            </button>
          ))}
          {!list.includes(exact) && /^[a-z0-9_]{3,16}$/.test(exact) && (
            <button onClick={() => goUser(exact)}>
              <Avatar name={exact} size={28} />
              <span>{exact} 계정 보기</span>
              <I.ChevronRight size={16} />
            </button>
          )}
          {list.length === 0 && !/^[a-z0-9_]{3,16}$/.test(exact) && <Empty>찾는 계정이 없어요</Empty>}
        </div>
      )}
    </div>
  );
}
