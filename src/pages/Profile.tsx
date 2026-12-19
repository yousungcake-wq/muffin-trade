import { useCallback, useEffect, useState } from 'react';
import { PageHead } from './Games';
import { Empty } from '../components/Common';
import { I } from '../components/Icons';
import { useStore } from '../lib/store';
import { sfx } from '../fx/sound';
import { net } from '../net/client';
import { go, useUi } from '../ui';
import { RelicArt } from '../relic/RelicArt';
import { Avatar, RelicReveal, RelicSheet, RelicTile, revealFx } from '../relic/ui';
import { avatarOf, loadMine, mine, relicGrind, relicProfile, relicShowcase, type RelicProfile } from '../relic/api';
import { MATERIALS, RELIC_GRIND, SHOWCASE, TIERS, TYPES, collection, moodOf, relicOdds, showcaseSet, type Relic } from '../relic/catalog';

type Sort = 'new' | 'mood' | 'type';

/** 계정: 대표 유물 · 진열장 6칸 · 보유 유물 · 도감. USDT 는 보이지 않는다 */
export function ProfilePage() {
  const other = useUi((u) => u.user);
  const me = useStore(net, (n) => n.username);
  const my = useStore(mine, (m) => m);
  const isMe = !other || other === me;
  const [theirs, setTheirs] = useState<RelicProfile | null>(null);
  const [view, setView] = useState<Relic | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>('new');
  const [loaded, setLoaded] = useState(false);
  // 갈아버리기: 고른 유물 id (null 이면 꺼짐)
  const [grind, setGrind] = useState<string[] | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<Relic | null>(null);

  const load = useCallback(async () => {
    if (isMe) await loadMine();
    else setTheirs((await relicProfile(other!)) ?? null);
    setLoaded(true);
  }, [isMe, other]);
  useEffect(() => {
    setLoaded(false);
    void load();
  }, [load]);

  const p = isMe ? my : theirs;
  const name = isMe ? me ?? '' : other!;
  const relics = p?.relics ?? [];
  const byId = new Map(relics.map((r) => [r.id, r]));
  const show = Array.from({ length: SHOWCASE }, (_, i) => (p?.show[i] ? byId.get(p.show[i]!) ?? null : null));
  const set = showcaseSet(show);
  const col = collection(relics);
  const avatar = avatarOf(p);
  const best = relics.reduce((a, r) => Math.max(a, moodOf(r)), -1);
  const sorted = [...relics].sort((a, b) =>
    sort === 'mood' ? relicOdds(a) - relicOdds(b) || a.no - b.no : sort === 'type' ? a.type - b.type || b.model - a.model : b.mintedAt - a.mintedAt,
  );

  const grindable = relics.filter((r) => r.price === undefined);
  const toggleGrind = (r: Relic) => {
    if (!grind || r.price !== undefined) return;
    setSure(false);
    setGrind(grind.includes(r.id) ? grind.filter((x) => x !== r.id) : grind.length < RELIC_GRIND ? [...grind, r.id] : grind);
  };
  const doGrind = async () => {
    if (!grind || grind.length !== RELIC_GRIND || busy) return;
    setBusy(true);
    sfx.drop();
    const r = await relicGrind(grind);
    setBusy(false);
    setSure(false);
    if (!r) return;
    setGrind(null);
    setGot(r);
    revealFx(r);
  };

  const place = async (slot: number, r: Relic | null) => {
    if (!my) return;
    const ids = Array.from({ length: SHOWCASE }, (_, i) => my.show[i] ?? null).map((id) => (r && id === r.id ? null : id));
    ids[slot] = r?.id ?? null;
    setPick(null);
    await relicShowcase(ids);
  };

  return (
    <div className="page-wide profile-page">
      <PageHead title={isMe ? '내 계정' : name} />
      <section className={'pf-card' + (set ? ' set-' + set.key : '')} style={{ ['--gc' as string]: best >= 0 ? TIERS[best].color : 'var(--line-2)' }}>
        <div className="pf-glow" />
        <Avatar r={avatar} name={name} size={88} />
        <div className="pf-id">
          <h2>{name}</h2>
          <div className="pf-titles">
            {col.grand && <span className="pf-title grand">절대자</span>}
            {set && <span className="pf-title set">{set.name}</span>}
            {col.done > 0 && !col.grand && <span className="pf-title">도감 완성 {col.done}종</span>}
            <span className="pf-title plain">유물 {relics.length}</span>
          </div>
        </div>
        {isMe && (
          <div className="pf-me-links">
            <button className="btn-ghost sm" onClick={() => go('relic')}>
              <I.Gem size={14} /> 유물 뽑기 · 거래소
            </button>
            <button className="btn-ghost sm" onClick={() => go('wallet')}>
              <I.Wallet size={14} /> 지갑
            </button>
            <button className="btn-ghost sm" onClick={() => go('farm')}>
              <I.Sprout size={14} /> 농장
            </button>
          </div>
        )}
      </section>

      <section className="pf-sec">
        <div className="pf-sec-head">
          <h3>진열장</h3>
          {set ? <span className="pf-set-name">{set.name} · {set.desc}</span> : null}
        </div>
        <div className={'pf-show' + (set ? ' lit' : '')}>
          {show.map((r, i) =>
            r ? (
              <button key={i} className={'pf-slot full m-' + TIERS[moodOf(r)].key} style={{ ['--gc' as string]: TIERS[moodOf(r)].color, ['--lv' as string]: moodOf(r) }} onClick={() => (isMe ? setPick(i) : setView(r))}>
                <RelicArt r={r} size="100%" />
              </button>
            ) : (
              <button key={i} className="pf-slot" disabled={!isMe} onClick={() => setPick(i)}>
                {isMe ? <I.Plus size={20} /> : null}
              </button>
            ),
          )}
        </div>
      </section>

      <section className="pf-sec">
        <div className="pf-sec-head">
          <h3>보유 유물</h3>
          {isMe && !grind && grindable.length >= RELIC_GRIND && (
            <button className="btn-ghost sm pf-grind-btn" onClick={() => setGrind([])}>
              <I.Flame size={14} /> 갈아버리기
            </button>
          )}
          <div className="mini-seg">
            {(['new', 'mood', 'type'] as Sort[]).map((k) => (
              <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>
                {k === 'new' ? '최신' : k === 'mood' ? '무드' : '종류'}
              </button>
            ))}
          </div>
        </div>
        {!loaded && !p ? (
          <Empty>불러오는 중…</Empty>
        ) : relics.length === 0 ? (
          <Empty>{isMe ? '아직 유물이 없어요. 오늘의 유물을 뽑아 보세요.' : '공개된 유물이 없어요'}</Empty>
        ) : (
          <div className="rl-grid">
            {sorted.map((r) => (
              <RelicTile
                key={r.id}
                r={r}
                onClick={() => (grind ? toggleGrind(r) : setView(r))}
                sel={!!grind?.includes(r.id)}
                dim={!!grind && r.price !== undefined}
                badge={r.hidden ? <I.EyeOff size={12} /> : r.price !== undefined ? '판매 중' : p?.avatar === r.id ? '대표' : undefined}
              />
            ))}
          </div>
        )}
      </section>

      <section className="pf-sec">
        <div className="pf-sec-head">
          <h3>도감</h3>
          <span className="muted">
            {col.done} / {TYPES.length}종 완성 · 종류마다 {MATERIALS.length}가지 모델을 모두 가지면 완성
          </span>
        </div>
        <div className="pf-dex">
          {TYPES.map((t, i) => {
            const have = col.sets[i];
            const done = have.size === MATERIALS.length;
            return (
              <div key={t.key} className={'pf-dex-row' + (done ? ' done' : '')}>
                <span className="pf-dex-name">{t.name}</span>
                <span className="pf-dex-dots">
                  {MATERIALS.map((m, mi) => (
                    <i key={mi} title={m.name} className={have.has(mi) ? 'on' : ''} style={{ ['--mc' as string]: m.c[0] }} />
                  ))}
                </span>
                <span className="pf-dex-n">{done ? '완성' : `${have.size}/${MATERIALS.length}`}</span>
              </div>
            );
          })}
        </div>
      </section>

      {grind && (
        <div className="pf-grind-bar">
          <div className="pf-grind-info">
            <b>
              {grind.length} / {RELIC_GRIND}
            </b>
            <span className="muted">{sure ? '고른 유물은 영영 사라져요' : `${RELIC_GRIND}개를 갈면 무료 뽑기 1번`}</span>
          </div>
          <button className="btn-ghost" onClick={() => (setGrind(null), setSure(false))}>
            취소
          </button>
          <button className={'btn-accent' + (sure ? ' danger' : '')} disabled={grind.length !== RELIC_GRIND || busy} onClick={() => (sure ? doGrind() : setSure(true))}>
            {sure ? '정말 갈기' : '갈기'}
          </button>
        </div>
      )}
      {got && <RelicReveal r={got} title="갈아버리기 · 무료 뽑기" onClose={() => setGot(null)} onDetail={() => (setView(got), setGot(null))} />}
      {view && <RelicSheet r={byId.get(view.id) ?? view} onClose={() => setView(null)} onChanged={load} />}
      {pick !== null && my && (
        <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && setPick(null)}>
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-head">
              <h3>진열장 {pick + 1}번 칸</h3>
              <button className="icon-btn" onClick={() => setPick(null)} aria-label="닫기">
                <I.Close size={18} />
              </button>
            </div>
            <div className="modal-body">
              {show[pick] && (
                <button className="btn-ghost pf-clear" onClick={() => place(pick, null)}>
                  이 칸 비우기
                </button>
              )}
              {relics.filter((r) => !r.hidden).length === 0 ? (
                <Empty>진열장에 놓을 유물이 없어요</Empty>
              ) : (
                <div className="rl-grid sm">
                  {relics
                    .filter((r) => !r.hidden)
                    .map((r) => (
                      <RelicTile key={r.id} r={r} onClick={() => place(pick, r)} badge={my.show.includes(r.id) ? '진열장' : undefined} />
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
