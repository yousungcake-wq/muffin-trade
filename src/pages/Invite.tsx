import { useCallback, useEffect, useMemo, useState } from 'react';
import { I } from '../components/Icons';
import { toast } from '../engine/store';
import { useNow } from '../ui';
import { fmtDuration } from '../lib/time';
import { adminAcct, adminCreate, adminRelicSeed, adminRevoke, adminTree, inviteCreate, invitesMine, type InviteAcct, type InviteKey, type InviteMine } from '../net/auth';

const SITE = 'https://muffin.tarte.eat/';
const TYPE_LABEL = { special: '특수', normal: '일반', legacy: '기존 가입자' } as const;

const copy = (text: string, what = '복사했어요.') => {
  navigator.clipboard?.writeText(text).then(
    () => toast({ kind: 'success', text: what }),
    () => toast({ kind: 'warn', text: '복사하지 못했어요.' }),
  );
};
const fmtDate = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function KeyRow({ k, onRevoke }: { k: InviteKey; onRevoke?: (code: string) => void }) {
  return (
    <div className={'iv-key' + (k.usedBy ? ' used' : '') + (k.revoked ? ' revoked' : '')}>
      <span className={'iv-badge ' + k.type}>{TYPE_LABEL[k.type]}</span>
      <code>{k.code}</code>
      <span className="iv-state muted small">{k.revoked ? '폐기됨' : k.usedBy ? `${k.usedBy} 가입 · ${fmtDate(k.usedAt!)}` : '사용 전'}</span>
      {!k.usedBy && !k.revoked && (
        <span className="iv-acts">
          <button className="icon-btn" aria-label="초대 링크 복사" onClick={() => copy(`${SITE}?invite=${k.code}`, '초대 링크를 복사했어요.')}>
            <I.Share size={15} />
          </button>
          <button className="icon-btn" aria-label="키 복사" onClick={() => copy(k.code, '초대키를 복사했어요.')}>
            <I.Receipt size={15} />
          </button>
          {onRevoke && (
            <button className="icon-btn iv-del" aria-label="폐기" onClick={() => onRevoke(k.code)}>
              <I.Trash size={15} />
            </button>
          )}
        </span>
      )}
      {k.note && <span className="iv-note muted small">{k.note}</span>}
    </div>
  );
}

function MyInvites({ me, reload }: { me: InviteMine; reload: () => void }) {
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const { acct, keys, elig } = me;
  const make = async () => {
    setBusy(true);
    try {
      const r = await inviteCreate();
      copy(r.key.code, `초대키 ${r.key.code} 를 만들고 복사했어요.`);
      reload();
    } catch (e) {
      toast({ kind: 'danger', text: (e as Error).message });
    }
    setBusy(false);
  };
  const canEver = acct.quota > 0 && !acct.blocked;
  return (
    <section className="card">
      <div className="card-head">
        <h2>
          <I.Gift size={18} /> 내 초대키
        </h2>
        <span className={'iv-badge ' + acct.type}>{TYPE_LABEL[acct.type]}</span>
      </div>
      {canEver ? (
        <>
          <p className="muted">
            출석 {elig.needAttend}번을 하고 가입한 지 6시간이 지나면 초대키를 {acct.quota}개까지 만들 수 있어요.
          </p>
          <div className="iv-cond">
            <span className={elig.attend >= elig.needAttend ? 'ok' : ''}>
              <I.Check size={14} /> 출석 {Math.min(elig.attend, elig.needAttend)}/{elig.needAttend}
            </span>
            <span className={now >= elig.readyAt ? 'ok' : ''}>
              <I.Clock size={14} /> {now >= elig.readyAt ? '가입 6시간 지남' : `${fmtDuration(elig.readyAt - now)} 남음`}
            </span>
            <span className={elig.left > 0 ? '' : 'ok'}>
              남은 키 {elig.left}/{acct.quota}
            </span>
          </div>
          <button className="btn-accent" disabled={busy || !elig.canCreate || now < elig.readyAt} onClick={make}>
            <I.Plus size={16} /> 초대키 만들기
          </button>
          {elig.reason && !elig.canCreate && <p className="muted small">{elig.reason}</p>}
        </>
      ) : (
        <p className="muted">{elig.reason ?? '초대키를 만들 수 없는 계정이에요.'}</p>
      )}
      {keys.length > 0 && (
        <div className="iv-list">
          {keys.map((k) => (
            <KeyRow key={k.code} k={k} />
          ))}
        </div>
      )}
    </section>
  );
}

/** 관리자: 키 생성 · 키 이어짐 트리 · 계정별 생성 막기/허용 */
function AdminPanel() {
  const [data, setData] = useState<{ keys: InviteKey[]; accts: InviteAcct[] } | null>(null);
  const [type, setType] = useState<'special' | 'normal'>('special');
  const [count, setCount] = useState('1');
  const [note, setNote] = useState('');
  const [seed, setSeed] = useState('20');
  const [seeding, setSeeding] = useState(false);
  const [made, setMade] = useState<InviteKey[]>([]);
  const [q, setQ] = useState('');
  const load = useCallback(() => {
    adminTree().then(setData, (e) => toast({ kind: 'danger', text: (e as Error).message }));
  }, []);
  useEffect(load, [load]);

  const create = async () => {
    try {
      const r = await adminCreate(type, Number(count) || 1, note.trim());
      setMade(r.keys);
      copy(r.keys.map((k) => k.code).join('\n'), `${r.keys.length}개를 만들고 복사했어요.`);
      load();
    } catch (e) {
      toast({ kind: 'danger', text: (e as Error).message });
    }
  };
  const patch = async (u: string, p: { blocked?: boolean; quota?: number }) => {
    try {
      await adminAcct(u, p);
      load();
    } catch (e) {
      toast({ kind: 'danger', text: (e as Error).message });
    }
  };
  const revoke = async (code: string) => {
    if (!confirm(`${code} 를 폐기할까요?`)) return;
    try {
      await adminRevoke(code);
      load();
    } catch (e) {
      toast({ kind: 'danger', text: (e as Error).message });
    }
  };

  const idx = useMemo(() => {
    if (!data) return null;
    const keyBy = new Map(data.keys.map((k) => [k.code, k]));
    const acctBy = new Map(data.accts.map((a) => [a.u, a]));
    const byIssuer = new Map<string, InviteKey[]>();
    for (const k of data.keys) byIssuer.set(k.by, [...(byIssuer.get(k.by) ?? []), k]);
    for (const l of byIssuer.values()) l.sort((a, b) => a.at - b.at);
    return { keyBy, acctBy, byIssuer };
  }, [data]);

  if (!data || !idx) return <section className="card muted">불러오는 중…</section>;

  const used = data.keys.filter((k) => k.usedBy).length;
  const ql = q.trim().toLowerCase();
  const match = (a: InviteAcct | undefined, k: InviteKey) => !ql || k.code.toLowerCase().includes(ql) || (a?.u ?? '').includes(ql);

  // 키 → (가입한 계정 → 그 계정이 만든 키 …)
  const renderKey = (k: InviteKey, depth: number): JSX.Element => {
    const a = k.usedBy ? idx.acctBy.get(k.usedBy) : undefined;
    const children = a ? (idx.byIssuer.get(a.u) ?? []) : [];
    return (
      <li key={k.code} className={match(a, k) ? '' : 'dim'}>
        <KeyRow k={k} onRevoke={revoke} />
        {a && <AcctRow a={a} onPatch={patch} />}
        {children.length > 0 && depth < 30 && <ul className="iv-tree">{children.map((c) => renderKey(c, depth + 1))}</ul>}
      </li>
    );
  };
  const adminKeys = idx.byIssuer.get('@admin') ?? [];
  const legacy = data.accts.filter((a) => a.type === 'legacy');

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>
            <I.Shield size={18} /> 관리자 · 초대키 만들기
          </h2>
        </div>
        <div className="iv-make">
          <div className="seg seg-inline iv-seg">
            <button className={type === 'special' ? 'on' : ''} onClick={() => setType('special')}>
              특수
            </button>
            <button className={type === 'normal' ? 'on' : ''} onClick={() => setType('normal')}>
              일반
            </button>
          </div>
          <div className="input-wrap iv-count">
            <input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label="개수" />
            <span className="unit muted small">개</span>
          </div>
          <div className="input-wrap">
            <input placeholder="메모 (누구에게 줄지)" value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} />
          </div>
          <button className="btn-accent" onClick={create}>
            <I.Plus size={16} /> 만들기
          </button>
        </div>
        <p className="muted small">특수 키로 가입한 계정은 조건을 채우면 특수 키를 2개 더 만들 수 있어요. 일반 키로 가입한 계정은 만들 수 없어요.</p>
        <div className="iv-head" style={{ marginTop: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
          <div className="input-wrap" style={{ maxWidth: 110 }}>
            <input inputMode="numeric" placeholder="20" value={seed} onChange={(e) => setSeed(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            <span className="unit muted small">개</span>
          </div>
          <button
            className="btn-ghost"
            disabled={seeding}
            onClick={async () => {
              const n = Math.max(1, Math.min(100, Number(seed) || 20));
              if (!confirm(`시스템 유물 ${n}개를 거래소에 400–1,000 USDT로 올려요. 되돌리기 어렵습니다. 진행할까요?`)) return;
              setSeeding(true);
              try {
                const r = await adminRelicSeed(n);
                toast({ kind: 'success', text: `시스템 유물 ${r.minted}개 등록` });
              } catch (e) {
                toast({ kind: 'danger', text: (e as Error).message });
              } finally {
                setSeeding(false);
              }
            }}
          >
            <I.Gem size={16} /> 시스템 유물 거래소에 올리기
          </button>
        </div>
        <p className="muted small">거래소 호가가 비어 있을 때 채우는 용도. 판매 대금은 누구에게도 가지 않아요.</p>
        {made.length > 0 && (
          <div className="iv-list">
            {made.map((k) => (
              <KeyRow key={k.code} k={k} />
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>키 이어짐</h2>
          <span className="muted small">
            키 {data.keys.length} · 사용 {used} · 계정 {data.accts.length}
          </span>
        </div>
        <div className="input-wrap">
          <input placeholder="아이디 또는 키 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="iv-root">
          <b>관리자</b>
          {adminKeys.length ? <ul className="iv-tree">{adminKeys.map((k) => renderKey(k, 0))}</ul> : <p className="muted small">아직 만든 키가 없어요.</p>}
        </div>
        {legacy.length > 0 && (
          <div className="iv-root">
            <b>기존 가입자 (초대키 없이 가입)</b>
            <ul className="iv-tree">
              {legacy.map((a) => (
                <li key={a.u} className={!ql || a.u.includes(ql) ? '' : 'dim'}>
                  <AcctRow a={a} onPatch={patch} />
                  {(idx.byIssuer.get(a.u) ?? []).length > 0 && <ul className="iv-tree">{idx.byIssuer.get(a.u)!.map((k) => renderKey(k, 1))}</ul>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

function AcctRow({ a, onPatch }: { a: InviteAcct; onPatch: (u: string, p: { blocked?: boolean; quota?: number }) => void }) {
  return (
    <div className={'iv-acct' + (a.blocked ? ' blocked' : '')}>
      <I.Star size={14} />
      <b>{a.u}</b>
      <span className={'iv-badge ' + a.type}>{TYPE_LABEL[a.type]}</span>
      <span className="muted small">
        만든 키 {a.made.length}/{a.quota}
      </span>
      <span className="iv-acts">
        <button className="icon-btn" aria-label="한도 줄이기" disabled={a.quota <= 0} onClick={() => onPatch(a.u, { quota: a.quota - 1 })}>
          −
        </button>
        <button className="icon-btn" aria-label="한도 늘리기" onClick={() => onPatch(a.u, { quota: a.quota + 1 })}>
          +
        </button>
        <button className={'btn-ghost iv-sm' + (a.blocked ? '' : ' danger')} onClick={() => onPatch(a.u, { blocked: !a.blocked })}>
          {a.blocked ? '생성 허용' : '생성 막기'}
        </button>
      </span>
    </div>
  );
}

export function InvitePage() {
  const [me, setMe] = useState<InviteMine | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    invitesMine().then(setMe, (e) => setErr((e as Error).message));
  }, []);
  useEffect(load, [load]);
  return (
    <div className="page-narrow invite">
      {err && <section className="card acc-err">{err}</section>}
      {me ? !me.admin && <MyInvites me={me} reload={load} /> : !err && <section className="card muted">불러오는 중…</section>}
      {me?.admin && <AdminPanel />}
    </div>
  );
}
