import { useState } from 'react';
import { I } from '../components/Icons';
import { toast } from '../engine/store';
import { recent } from '../browser/panel';
import { getUsername, wipeHistory } from '../net/auth';
import { clearActivity, logAct } from '../records/activity';
import { collect } from '../records/collect';
import { seal, sealReady } from '../records/seal';
import { shareText } from '../records/share';

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};

export function RecordsPage() {
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState('');
  const [wiping, setWiping] = useState(false);
  const [err, setErr] = useState('');

  const exportLog = async () => {
    setBusy(true);
    try {
      logAct('export');
      const text = await seal(await collect());
      const user = (getUsername() ?? 'user').replace(/[^A-Za-z0-9_-]/g, '');
      const how = await shareText(`muffinx-log-${user}-${stamp()}.txt`, text);
      if (how === 'downloaded') toast({ kind: 'success', text: '기록 파일을 저장했어요.' });
    } catch (e) {
      toast({ kind: 'danger', text: '내보내지 못했어요: ' + (e as Error).message });
    }
    setBusy(false);
  };

  const wipe = async () => {
    if (!pw) return setErr('비밀번호를 입력해 주세요.');
    if (!confirm('모든 기록을 지울까요? 되돌릴 수 없어요.')) return;
    setWiping(true);
    setErr('');
    try {
      await wipeHistory(pw);
      clearActivity();
      recent.set([]);
      setPw('');
      toast({ kind: 'success', text: '기록을 모두 지웠어요.' });
    } catch (e) {
      setErr((e as Error).message);
    }
    setWiping(false);
  };

  return (
    <div className="page-narrow records">
      <section className="card">
        <div className="card-head">
          <h2>
            <I.Lock size={18} /> 기록 내보내기
          </h2>
        </div>
        <p className="muted">(테스터) 최근 사용 기록을 암호화하여 내보낼 수 있어요. 매일 출석 체크를 하면 같은 암호화 기록이 관리자에게 자동으로 전송돼요. 피드(Bluesky)에서는 연결한 계정, 좋아요 · 리포스트한 글, 게시물 검색어, 사진 · 영상을 저장한 기록(주소만), 관심 없음으로 고른 글이 포함돼요.</p>
        <button className="btn-accent" disabled={busy || !sealReady} onClick={exportLog}>
          <I.Share size={16} /> {sealReady ? (busy ? '만드는 중…' : '내보내기') : '준비 중'}
        </button>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>
            <I.Trash size={18} /> 모든 기록 삭제
          </h2>
        </div>
        <p className="muted">사용 기록과 게임·거래 내역을 지워요. 잔고와 자산은 그대로예요.</p>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            void wipe();
          }}
        >
          <div className="input-wrap">
            <input type="password" placeholder="비밀번호" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
          <button className="btn-ghost danger" disabled={wiping || !pw}>
            {wiping ? '지우는 중…' : '삭제'}
          </button>
        </form>
        {err && <p className="acc-err">{err}</p>}
      </section>
    </div>
  );
}
