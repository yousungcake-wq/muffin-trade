import { useState } from 'react';
import { useStore } from '../lib/store';
import { net } from '../net/client';
import { getUsername, login, signup } from '../net/auth';
import { PASSWORD_MIN, USERNAME_RE } from '../net/protocol';
import { Logo, LogoMark } from '../components/Icons';

/** 로그인 · 가입 */
export function AuthPage() {
  const notice = useStore(net, (n) => n.error);
  const [mode, setMode] = useState<'login' | 'signup'>(() => (getUsername() ? 'login' : 'signup'));
  const [username, setUsername] = useState(() => getUsername() ?? '');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const u = username.trim().toLowerCase();

  const submit = async () => {
    setErr('');
    if (!USERNAME_RE.test(u)) return setErr('아이디는 영문 소문자·숫자·밑줄(_) 3~16자예요.');
    if (password.length < PASSWORD_MIN) return setErr(`비밀번호는 ${PASSWORD_MIN}자 이상이어야 해요.`);
    if (mode === 'signup' && password !== password2) return setErr('비밀번호가 서로 달라요.');
    setBusy(true);
    try {
      await (mode === 'signup' ? signup(u, password) : login(u, password));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const swap = (m: typeof mode) => {
    setMode(m);
    setErr('');
    setPassword('');
    setPassword2('');
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-logo">
          <Logo />
        </div>
        <p className="muted auth-sub">가상 자산으로 즐기는 카지노 · 크립토 · 농장. 실제 돈은 오가지 않아요.</p>
        <div className="auth-tabs">
          <button className={mode === 'login' ? 'on' : ''} onClick={() => swap('login')}>
            로그인
          </button>
          <button className={mode === 'signup' ? 'on' : ''} onClick={() => swap('signup')}>
            회원가입
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="input-box">
            <label>
              <span>아이디</span>
              <input
                value={username}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="username"
                maxLength={16}
                onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
              />
            </label>
          </div>
          <div className="input-box">
            <label>
              <span>비밀번호{mode === 'signup' ? ` (${PASSWORD_MIN}자 이상)` : ''}</span>
              <input type="password" value={password} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
            </label>
          </div>
          {mode === 'signup' && (
            <div className="input-box">
              <label>
                <span>비밀번호 확인</span>
                <input type="password" value={password2} autoComplete="new-password" onChange={(e) => setPassword2(e.target.value)} />
              </label>
            </div>
          )}
          {(err || notice) && <p className="acc-err">{err || notice}</p>}
          <button className="btn-accent auth-go" disabled={busy}>
            {busy ? '잠시만요…' : mode === 'signup' ? '가입하고 시작하기' : '로그인'}
          </button>
        </form>
        {mode === 'signup' && <p className="muted small auth-note">비밀번호는 복구할 수 없어요. 잊지 않도록 보관해 주세요. 새 계정은 0 USDT로 시작하고, 매일 출석 보상을 받을 수 있어요.</p>}
      </div>
    </div>
  );
}

export function Splash() {
  const error = useStore(net, (n) => n.error);
  return (
    <div className="auth">
      <div className="splash">
        <LogoMark size={52} />
        <p className="muted">{error ?? '불러오는 중…'}</p>
      </div>
    </div>
  );
}
