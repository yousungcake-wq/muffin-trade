import { useCallback, useEffect, useState } from 'react';
import { I } from '../components/Icons';
import { INVITE_REWARD, INVITE_REWARD_ATTEND } from '../engine/config';
import { toast } from '../engine/store';
import { useNow } from '../ui';
import { fmtDuration } from '../lib/time';
import { Modal } from '../components/Common';
import { shareText } from '../records/share';
import { fmtSigned, fmtUsd } from '../lib/format';
import {
  adminAcct,
  adminAdjust,
  adminCreate,
  adminFind,
  adminLogFile,
  adminLogs,
  adminNote,
  adminNode,
  adminRelicSeed,
  adminRevoke,
  adminSuspend,
  adminUser,
  inviteCreate,
  invitesMine,
  type AdminAcct,
  type AdminLog,
  type AdminNode,
  type AdminUser,
  type InviteKey,
  type InviteMine,
} from '../net/auth';

const SITE = 'https://muffin.tarte.eat/';
const TYPE_LABEL = { special: '특수', normal: '일반', legacy: '기존 가입자' } as const;

const copy = (text: string, what = '복사했어요.') => {
  navigator.clipboard?.writeText(text).then(
    () => toast({ kind: 'success', text: what }),
    () => toast({ kind: 'warn', text: '복사하지 못했어요.' }),
  );
};
const fmtDate = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function KeyRow({ k: k0, onRevoke, editable }: { k: InviteKey; onRevoke?: (code: string) => void; editable?: boolean }) {
  const [k, setK] = useState(k0);
  useEffect(() => setK(k0), [k0]);
  const edit = async () => {
    const v = prompt(`${k.code} 메모 (비우면 지워요)`, k.note ?? '');
    if (v === null) return;
    try {
      const r = await adminNote(k.code, v);
      setK(r.key);
      toast({ kind: 'success', text: '메모를 저장했어요.' });
    } catch (e) {
      toast({ kind: 'danger', text: (e as Error).message });
    }
  };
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
      {(k.note || editable) && (
        <span className="iv-note muted small">
          {k.note ?? <i>메모 없음</i>}
          {editable && (
            <button className="link-btn iv-note-edit" onClick={edit}>
              메모 {k.note ? '고치기' : '달기'}
            </button>
          )}
        </span>
      )}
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
          <p className="iv-reward">
            <I.Gift size={14} /> 내 키로 가입한 친구가 출석 {INVITE_REWARD_ATTEND}번을 채우면 <b>{INVITE_REWARD} USDT + 보상 상자</b>를 드려요.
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

const fail = (e: unknown) => toast({ kind: 'danger', text: (e as Error).message });

/** 관리자: 키 생성 · 키 이어짐 트리(한 단계씩) · 아이디 찾기 · 계정 관리(정지 · 자금 · 조정) */
function AdminPanel() {
  const [type, setType] = useState<'special' | 'normal'>('special');
  const [count, setCount] = useState('1');
  const [note, setNote] = useState('');
  const [seed, setSeed] = useState('20');
  const [seeding, setSeeding] = useState(false);
  const [made, setMade] = useState<InviteKey[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const refresh = () => setVer((v) => v + 1);

  const create = async () => {
    try {
      const r = await adminCreate(type, Number(count) || 1, note.trim());
      setMade(r.keys);
      copy(r.keys.map((k) => k.code).join('\n'), `${r.keys.length}개를 만들고 복사했어요.`);
      refresh();
    } catch (e) {
      fail(e);
    }
  };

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
                fail(e);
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
              <KeyRow key={k.code} k={k} editable />
            ))}
          </div>
        )}
      </section>

      <FindCard onOpen={setOpen} ver={ver} />

      <section className="card">
        <div className="card-head">
          <h2>키 이어짐</h2>
          <span className="muted small">아이디를 누르면 계정 관리 · ▸ 를 누르면 그 계정이 만든 키</span>
        </div>
        <div className="iv-root">
          <b>관리자</b>
          <Branch key={ver} owner="@admin" onOpen={setOpen} depth={0} />
        </div>
      </section>

      {open && <UserSheet u={open} onClose={() => setOpen(null)} onChanged={refresh} onOpen={setOpen} />}
    </>
  );
}

/** u 가 만든 키 목록을 50개씩 불러온다 (전체 트리를 한 번에 받지 않음) */
function Branch({ owner, onOpen, depth }: { owner: string; onOpen: (u: string) => void; depth: number }) {
  const [nodes, setNodes] = useState<AdminNode[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const more = useCallback(
    async (offset: number) => {
      setBusy(true);
      try {
        const r = await adminNode(owner, offset);
        setNodes((n) => [...(offset ? (n ?? []) : []), ...r.nodes]);
        setTotal(r.total);
      } catch (e) {
        fail(e);
      }
      setBusy(false);
    },
    [owner],
  );
  useEffect(() => void more(0), [more]);
  const revoke = async (code: string) => {
    if (!confirm(`${code} 를 폐기할까요?`)) return;
    try {
      await adminRevoke(code);
      setNodes((n) => n?.map((k) => (k.code === code ? { ...k, revoked: true } : k)) ?? n);
    } catch (e) {
      fail(e);
    }
  };
  if (!nodes) return <p className="muted small">불러오는 중…</p>;
  if (!nodes.length) return <p className="muted small">{owner === '@admin' ? '아직 만든 키가 없어요.' : '만든 키가 없어요.'}</p>;
  return (
    <ul className="iv-tree">
      {nodes.map((k) => (
        <li key={k.code}>
          <KeyRow k={k} onRevoke={revoke} editable />
          {k.acct && <TreeAcct a={k.acct} onOpen={onOpen} depth={depth} />}
        </li>
      ))}
      {nodes.length < total && (
        <li>
          <button className="btn-ghost iv-sm" disabled={busy} onClick={() => more(nodes.length)}>
            더 보기 ({nodes.length}/{total})
          </button>
        </li>
      )}
    </ul>
  );
}

function TreeAcct({ a, onOpen, depth }: { a: AdminAcct; onOpen: (u: string) => void; depth: number }) {
  const [exp, setExp] = useState(false);
  return (
    <>
      <div className={'iv-acct' + (a.banned ? ' banned' : a.blocked ? ' blocked' : '')}>
        {a.made.length > 0 && depth < 40 ? (
          <button className="icon-btn iv-exp" aria-label="하위 펼치기" onClick={() => setExp(!exp)}>
            {exp ? <I.Chevron size={14} /> : <I.ChevronRight size={14} />}
          </button>
        ) : (
          <I.Star size={14} />
        )}
        <button className="iv-name" onClick={() => onOpen(a.u)}>
          {a.u}
        </button>
        <span className={'iv-badge ' + a.type}>{TYPE_LABEL[a.type]}</span>
        {a.banned && <span className="iv-badge ban">정지</span>}
        <span className="muted small">
          만든 키 {a.made.length}/{a.quota}
        </span>
      </div>
      {exp && <Branch owner={a.u} onOpen={onOpen} depth={depth + 1} />}
    </>
  );
}

function FindCard({ onOpen, ver }: { onOpen: (u: string) => void; ver: number }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ accts: AdminAcct[]; key: InviteKey | null; next: string | null } | null>(null);
  const run = async (after?: string) => {
    if (!q.trim()) return setRes(null);
    try {
      const r = await adminFind(q.trim(), after);
      setRes((p) => (after && p ? { ...r, accts: [...p.accts, ...r.accts] } : r));
    } catch (e) {
      fail(e);
    }
  };
  useEffect(() => {
    if (res) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ver]);
  return (
    <section className="card">
      <div className="card-head">
        <h2>
          <I.Search size={18} /> 계정 찾기
        </h2>
      </div>
      <form
        className="iv-make"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <div className="input-wrap">
          <input placeholder="아이디 앞부분 또는 초대키" value={q} maxLength={20} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn-accent" type="submit">
          찾기
        </button>
      </form>
      {res && (
        <div className="iv-list">
          {res.key && <KeyRow k={res.key} editable />}
          {res.accts.map((a) => (
            <div key={a.u} className={'iv-acct' + (a.banned ? ' banned' : '')}>
              <button className="iv-name" onClick={() => onOpen(a.u)}>
                {a.u}
              </button>
              <span className={'iv-badge ' + a.type}>{TYPE_LABEL[a.type]}</span>
              {a.banned && <span className="iv-badge ban">정지</span>}
              <span className="muted small">가입 {fmtDate(a.at)}</span>
            </div>
          ))}
          {!res.key && !res.accts.length && <p className="muted small">찾는 계정이 없어요.</p>}
          {res.next && (
            <button className="btn-ghost iv-sm" onClick={() => run(res.next!)}>
              더 보기
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** 계정 하나: 정지/해제(하위 트리 포함) · 자금 보기 · 잔고 조정 · 초대키 한도 */
function UserSheet({ u, onClose, onChanged, onOpen }: { u: string; onClose: () => void; onChanged: () => void; onOpen: (u: string) => void }) {
  const [d, setD] = useState<AdminUser | null>(null);
  const [amt, setAmt] = useState('');
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    adminUser(u).then(setD, fail);
  }, [u]);
  useEffect(load, [load]);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      load();
      onChanged();
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };
  const suspend = (on: boolean, subtree: boolean) =>
    act(async () => {
      const what = `${u}${subtree ? ' 와 그 아래로 초대된 모든 계정' : ''}`;
      if (!confirm(on ? `${what}을(를) 정지할까요? 접속이 끊기고 로그인할 수 없게 돼요. 안 쓴 초대키는 폐기돼요.` : `${what}의 정지를 풀까요?`)) return;
      const r = await adminSuspend(u, on, subtree);
      toast({ kind: 'success', text: `${r.users.length}개 계정 ${on ? '정지' : '정지 해제'}${r.revoked ? ` · 초대키 ${r.revoked}개 폐기` : ''}${r.capped ? ' (한 번에 500개까지, 남은 계정은 다시 실행)' : ''}` });
    });
  const adjust = (sign: 1 | -1) =>
    act(async () => {
      const n = Number(amt.replace(/,/g, ''));
      if (!(n > 0)) throw new Error('금액을 입력해 주세요.');
      if (!confirm(`${u} 잔고를 ${sign > 0 ? '+' : '−'}${fmtUsd(n)} USDT 조정할까요?`)) return;
      const r = await adminAdjust(u, sign * n, memo.trim());
      toast({ kind: 'success', text: `${fmtSigned(r.amount)} USDT · 잔고 ${fmtUsd(r.balance)}` });
      setAmt('');
    });
  const banned = !!d?.ban;
  const x = d?.user;
  return (
    <Modal title={u} onClose={onClose} wide>
      {!d ? (
        <p className="muted">불러오는 중…</p>
      ) : (
        <div className="adm-user">
          <div className="adm-tags">
            {d.acct && <span className={'iv-badge ' + d.acct.type}>{TYPE_LABEL[d.acct.type]}</span>}
            {banned ? <span className="iv-badge ban">정지됨{d.ban!.root ? ` (${d.ban!.root} 하위)` : ''}</span> : <span className="iv-badge ok">정상</span>}
            {d.admin && <span className="iv-badge special">관리자</span>}
            {!x && <span className="iv-badge">계정 없음 (삭제됨)</span>}
            {d.via && (
              <span className="muted small">
                초대: {d.via.by === '@admin' ? '관리자' : <button className="iv-name" onClick={() => onOpen(d.via!.by)}>{d.via.by}</button>} · <code>{d.via.code}</code>
              </span>
            )}
          </div>

          {x && (
            <>
              <div className="adm-grid">
                <div>
                  <span className="muted small">잔고</span>
                  <b>{fmtUsd(x.balance)}</b>
                </div>
                <div>
                  <span className="muted small">포지션 증거금 ({x.positions})</span>
                  <b>{fmtUsd(x.posMargin)}</b>
                </div>
                <div>
                  <span className="muted small">주문 증거금 ({x.orders})</span>
                  <b>{fmtUsd(x.orderMargin)}</b>
                </div>
                <div>
                  <span className="muted small">게임 진행 중</span>
                  <b>{fmtUsd(x.inPlay)}</b>
                </div>
                <div>
                  <span className="muted small">합계</span>
                  <b>{fmtUsd(x.balance + x.posMargin + x.orderMargin + x.inPlay)}</b>
                </div>
                <div>
                  <span className="muted small">출석 · 접속</span>
                  <b>
                    {x.attend}회 · {x.online ? '접속 중' : `세션 ${x.sessions}`}
                  </b>
                </div>
              </div>
              <p className="muted small">가입 {fmtDate(x.createdAt)}</p>

              <h4>잔고 조정</h4>
              <div className="iv-make">
                <div className="input-wrap iv-amt">
                  <input inputMode="decimal" placeholder="금액" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.,]/g, '').slice(0, 14))} />
                  <span className="unit muted small">USDT</span>
                </div>
                <div className="input-wrap">
                  <input placeholder="메모 (기록에 남음)" value={memo} maxLength={60} onChange={(e) => setMemo(e.target.value)} />
                </div>
                <button className="btn-ghost" disabled={busy} onClick={() => adjust(1)}>
                  + 지급
                </button>
                <button className="btn-ghost danger" disabled={busy} onClick={() => adjust(-1)}>
                  − 회수
                </button>
              </div>

              {x.ledger.length > 0 && (
                <>
                  <h4>최근 지갑 기록</h4>
                  <div className="adm-ledger">
                    {x.ledger.map((l) => (
                      <div key={l.id}>
                        <span className="muted small">{fmtDate(l.time)}</span>
                        <span>{l.note}</span>
                        <b className={l.amount >= 0 ? 'up' : 'down'}>{fmtSigned(l.amount)}</b>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          <LogFiles u={u} />

          <h4>정지</h4>
          {d.admin ? (
            <p className="muted small">관리자 계정은 정지할 수 없어요.</p>
          ) : (
            <div className="iv-make">
              {banned ? (
                <>
                  <button className="btn-ghost" disabled={busy} onClick={() => suspend(false, false)}>
                    정지 풀기
                  </button>
                  <button className="btn-ghost" disabled={busy} onClick={() => suspend(false, true)}>
                    하위 트리까지 풀기
                  </button>
                </>
              ) : (
                <>
                  <button className="btn-ghost danger" disabled={busy} onClick={() => suspend(true, false)}>
                    이 계정 정지
                  </button>
                  <button className="btn-ghost danger" disabled={busy} onClick={() => suspend(true, true)}>
                    하위 트리까지 정지
                  </button>
                </>
              )}
            </div>
          )}
          <p className="muted small">정지 기록은 계정과 따로 보관돼서, 계정을 지우고 같은 아이디로 다시 가입해도 풀리지 않아요.</p>

          {d.acct && (
            <>
              <h4>초대키 만들기</h4>
              <div className="iv-make">
                <span className="muted small">
                  만든 키 {d.acct.made.length}/{d.acct.quota}
                </span>
                <button className="icon-btn" aria-label="한도 줄이기" disabled={busy || d.acct.quota <= 0} onClick={() => act(() => adminAcct(u, { quota: d.acct!.quota - 1 }))}>
                  −
                </button>
                <button className="icon-btn" aria-label="한도 늘리기" disabled={busy} onClick={() => act(() => adminAcct(u, { quota: d.acct!.quota + 1 }))}>
                  +
                </button>
                <button className={'btn-ghost iv-sm' + (d.acct.blocked ? '' : ' danger')} disabled={busy} onClick={() => act(() => adminAcct(u, { blocked: !d.acct!.blocked }))}>
                  {d.acct.blocked ? '생성 허용' : '생성 막기'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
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

/** 출석 때 올라온 암호화 기록 파일: 목록 · 내려받기 (해독은 decoder.html 에서 개인키로) */
function LogFiles({ u }: { u: string }) {
  const [logs, setLogs] = useState<AdminLog[] | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    adminLogs(u).then((r) => setLogs(r.logs), fail);
  }, [u]);
  const save = async (l: AdminLog) => {
    setBusy(l.id);
    try {
      const text = await adminLogFile(u, l.id);
      const d = new Date(l.at);
      const p = (n: number) => String(n).padStart(2, '0');
      const how = await shareText(`muffinx-log-${u}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.txt`, text);
      if (how === 'downloaded') toast({ kind: 'success', text: '기록 파일을 저장했어요.' });
    } catch (e) {
      fail(e);
    }
    setBusy('');
  };
  return (
    <>
      <h4>사용 기록 파일</h4>
      {!logs ? (
        <p className="muted small">불러오는 중…</p>
      ) : !logs.length ? (
        <p className="muted small">아직 올라온 기록이 없어요. 출석 체크를 하면 그날의 암호화 기록이 올라와요.</p>
      ) : (
        <div className="adm-logs">
          {logs.map((l) => (
            <div key={l.id}>
              <span>{fmtDate(l.at)}</span>
              <span className="muted small">{fmtSize(l.size)}</span>
              <button className="btn-ghost iv-sm" disabled={!!busy} onClick={() => save(l)}>
                {busy === l.id ? '받는 중…' : '내려받기'}
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="muted small">
        최근 14개까지 보관돼요. 파일은 암호화되어 있어 <a href={SITE + 'decoder.html'} target="_blank" rel="noreferrer">기록 해독기</a>에서 개인키로 열어야 해요.
      </p>
    </>
  );
}

const fmtSize = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
