import { useState } from 'react';
import { useStore } from '../../lib/store';
import { leaveFeed } from '../../ui';
import { auth, passwordLogin, signIn, signUp } from '../auth';
import { Spinner } from './common';
import { BI } from './icons';

export function Login() {
  const a = useStore(auth, (x) => x);
  const [handle, setHandle] = useState('');
  const [pw, setPw] = useState(false);
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');

  return (
    <div className="fd-login">
      <button className="fd-login-exit" onClick={leaveFeed}>
        <BI.Exit size={18} /> MuffinX
      </button>
      <div className="fd-login-card">
        <BI.Sky size={64} />
        <h1>피드</h1>
        <p className="fd-login-sub">Bluesky 계정으로 로그인하세요</p>

        {!pw ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              signIn(handle);
            }}
          >
            <label className="fd-input">
              <span>@</span>
              <input
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="핸들 (예: name.bsky.social)"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                inputMode="email"
                enterKeyHint="go"
              />
            </label>
            <button className="fd-btn blue big" type="submit" disabled={a.busy}>
              {a.busy ? <Spinner size={18} /> : '로그인'}
            </button>
            <div className="fd-or">
              <span>또는</span>
            </div>
            <button type="button" className="fd-btn ghost big" disabled={a.busy} onClick={signUp}>
              새 Bluesky 계정 만들기
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              passwordLogin(id, secret, code);
            }}
          >
            <label className="fd-input">
              <span>@</span>
              <input value={id} onChange={(e) => setId(e.target.value)} placeholder="핸들 또는 이메일" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            </label>
            <label className="fd-input">
              <input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" placeholder="앱 비밀번호 (xxxx-xxxx-xxxx-xxxx)" autoComplete="current-password" />
            </label>
            {a.needCode && (
              <label className="fd-input">
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="이메일 인증 코드" autoCapitalize="characters" />
              </label>
            )}
            <button className="fd-btn blue big" type="submit" disabled={a.busy || !id || !secret}>
              {a.busy ? <Spinner size={18} /> : '로그인'}
            </button>
            <p className="fd-hint">앱 비밀번호는 Bluesky 설정 → 개인정보 및 보안 → 앱 비밀번호에서 만들 수 있어요.</p>
          </form>
        )}

        {a.error && <div className="fd-err">{a.error}</div>}

        <button className="fd-link" onClick={() => setPw(!pw)}>
          {pw ? 'Bluesky 로그인 화면으로 로그인' : '앱 비밀번호로 로그인'}
        </button>
      </div>
    </div>
  );
}
