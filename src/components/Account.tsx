import { useState } from 'react';
import { useStore } from '../lib/store';
import { net } from '../net/client';
import { changePassword, deleteAccount, logout } from '../net/auth';
import { PASSWORD_MIN } from '../net/protocol';
import { resetGame, toast } from '../engine/store';
import { go } from '../ui';

function Field({ label, value, onChange, type = 'password', auto }: { label: string; value: string; onChange: (v: string) => void; type?: string; auto?: string }) {
  return (
    <div className="input-box">
      <label>
        <span>{label}</span>
        <input type={type} value={value} autoComplete={auto} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  );
}

/** 지갑 아래 계정 관리 */
export function AccountPanel() {
  const username = useStore(net, (n) => n.username);
  const online = useStore(net, (n) => n.online);
  const [mode, setMode] = useState<'none' | 'pw' | 'delete'>('none');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const open = (m: typeof mode) => {
    setMode(mode === m ? 'none' : m);
    setA('');
    setB('');
    setErr('');
  };

  const submitPw = async () => {
    if (b.length < PASSWORD_MIN) return setErr(`새 비밀번호는 ${PASSWORD_MIN}자 이상이어야 해요.`);
    setBusy(true);
    setErr('');
    try {
      await changePassword(a, b);
      toast({ kind: 'success', text: '비밀번호를 바꿨어요. 다른 기기는 로그아웃됐어요.' });
      open('none');
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };

  const submitDelete = async () => {
    if (!confirm('계정과 모든 진행 상황이 영구히 삭제돼요. 계속할까요?')) return;
    setBusy(true);
    setErr('');
    try {
      await deleteAccount(a);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <section className="card account-card">
      <div className="acc-head">
        <div className="acc-avatar">{(username ?? '?').slice(0, 1).toUpperCase()}</div>
        <div>
          <h3>{username}</h3>
          <p className="muted small">{online ? '서버에 연결됨 · 진행 상황이 계정에 저장돼요' : '연결 중…'}</p>
        </div>
        <span className="spacer" />
        <button className="btn-ghost sm" onClick={() => logout()}>
          로그아웃
        </button>
      </div>
      <div className="row-gap">
        <button className={'btn-ghost sm' + (mode === 'pw' ? ' on' : '')} onClick={() => open('pw')}>
          비밀번호 변경
        </button>
        <button
          className="btn-ghost sm"
          onClick={() => confirm('잔고·기록·농장 등 모든 진행 상황을 처음으로 되돌립니다. 되돌릴 수 없어요.') && resetGame().then((r) => r !== undefined && go('lobby'))}
        >
          진행 상황 초기화
        </button>
        <button className={'btn-ghost sm danger' + (mode === 'delete' ? ' on' : '')} onClick={() => open('delete')}>
          계정 삭제
        </button>
      </div>
      {mode === 'pw' && (
        <form
          className="acc-form"
          onSubmit={(e) => {
            e.preventDefault();
            submitPw();
          }}
        >
          <Field label="현재 비밀번호" value={a} onChange={setA} auto="current-password" />
          <Field label={`새 비밀번호 (${PASSWORD_MIN}자 이상)`} value={b} onChange={setB} auto="new-password" />
          {err && <p className="acc-err">{err}</p>}
          <button className="btn-accent" disabled={busy || !a || !b}>
            {busy ? '바꾸는 중…' : '변경'}
          </button>
        </form>
      )}
      {mode === 'delete' && (
        <form
          className="acc-form"
          onSubmit={(e) => {
            e.preventDefault();
            submitDelete();
          }}
        >
          <Field label="비밀번호 확인" value={a} onChange={setA} auto="current-password" />
          {err && <p className="acc-err">{err}</p>}
          <button className="btn-ghost danger" disabled={busy || !a}>
            {busy ? '삭제 중…' : '계정 영구 삭제'}
          </button>
        </form>
      )}
    </section>
  );
}
