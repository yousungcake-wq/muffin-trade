import { useState } from 'react';
import { useStore } from '../../lib/store';
import { toast } from '../../engine/store';
import { myDid } from '../auth';
import { blockActor, dismiss, follows, hideForever, lessOf, muteActor, muteThread, postInfo, toggleFollow } from '../feed';
import { mediaOfPost, downloadPost } from '../download';
import { lessAuthors, silenced } from '../memory';
import { nav, openSheet } from '../nav';
import type { PostView } from '../algo';
import { BI } from './icons';

type Row = { icon: (p: { size?: number }) => JSX.Element; label: string; sub?: string; danger?: boolean; run: () => void | Promise<void> };

/** 글의 '…' 메뉴 (아래에서 올라오는 시트) */
export function PostSheet() {
  const p = useStore(nav, (n) => n.sheet);
  if (!p) return null;
  return <SheetBody key={p.uri} p={p} />;
}

function SheetBody({ p }: { p: PostView }) {
  const over = useStore(follows, (m) => m[p.author.did]);
  const following = over !== undefined ? over : p.author.viewer?.following;
  const less = useStore(lessAuthors, (m) => !!m[p.author.did]);
  const [confirm, setConfirm] = useState(false);
  const me = p.author.did === myDid();
  const name = p.author.displayName || p.author.handle;
  const close = () => openSheet(null);
  const act = (fn: () => void | Promise<void>, done?: string) => async () => {
    close();
    try {
      await fn();
      if (done) toast({ kind: 'success', text: done });
    } catch {
      toast({ kind: 'danger', text: '처리하지 못했어요. 잠시 후 다시 시도해 주세요.' });
    }
  };
  const hasMedia = mediaOfPost(p).length > 0;

  const rows: Row[] = [
    ...(!me
      ? [
          { icon: BI.EyeOff, label: '관심 없음', sub: '이 글을 접고 비슷한 글을 덜 보여줘요', run: act(() => dismiss(p)) },
          {
            icon: following ? BI.UserMinus : BI.UserPlus,
            label: following ? `@${p.author.handle} 언팔로우` : `@${p.author.handle} 팔로우`,
            run: act(() => toggleFollow(p.author.did, following || undefined)),
          },
          ...(!less ? [{ icon: BI.Down, label: '이 계정 덜 보기', sub: '맞춤에서 이 사람 글을 크게 줄여요', run: act(() => lessOf(p.author.did, name), `${name} 님 글을 덜 보여줄게요`) }] : []),
        ]
      : []),
    ...(hasMedia ? [{ icon: BI.Download, label: '미디어 저장', sub: '사진 · 영상 원본', run: act(() => downloadPost(p)) }] : []),
    {
      icon: BI.Link,
      label: '링크 복사',
      run: act(() => navigator.clipboard?.writeText(postInfo(p).url), '링크를 복사했어요'),
    },
    { icon: BI.Hide, label: '이 글 숨기기', sub: 'Bluesky 계정 전체에서 숨겨요', run: act(() => hideForever(p), '글을 숨겼어요') },
    { icon: BI.BellOff, label: '이 대화 뮤트', sub: '이 스레드의 알림을 끕니다', run: act(() => muteThread(p), '대화를 뮤트했어요') },
    ...(!me
      ? [
          {
            icon: BI.Mute,
            label: '계정 뮤트',
            sub: '상대는 모르게 이 계정 글을 안 봐요',
            run: act(async () => {
              await muteActor(p.author.did);
              silenced.set((m) => ({ ...m, [p.author.did]: '뮤트한 계정' }));
            }, '뮤트했어요'),
          },
          { icon: BI.Block, label: '계정 차단', danger: true, run: () => setConfirm(true) },
        ]
      : []),
  ];

  return (
    <div className="fd-sheet-wrap" onClick={close}>
      <div className="fd-sheet" onClick={(e) => e.stopPropagation()}>
        <i className="fd-grab" />
        {confirm ? (
          <div className="fd-confirm">
            <b>@{p.author.handle} 님을 차단할까요?</b>
            <p>서로의 글이 보이지 않고, 상대는 나를 팔로우 · 답글 · 멘션할 수 없어요.</p>
            <button
              className="fd-btn danger big"
              onClick={act(async () => {
                await blockActor(p.author.did);
                silenced.set((m) => ({ ...m, [p.author.did]: '차단한 계정' }));
              }, '차단했어요')}
            >
              차단
            </button>
            <button className="fd-btn ghost big" onClick={() => setConfirm(false)}>
              취소
            </button>
          </div>
        ) : (
          rows.map((r) => (
            <button key={r.label} className={'fd-sheet-row' + (r.danger ? ' danger' : '')} onClick={r.run}>
              <r.icon size={20} />
              <span>
                <b>{r.label}</b>
                {r.sub && <small>{r.sub}</small>}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
