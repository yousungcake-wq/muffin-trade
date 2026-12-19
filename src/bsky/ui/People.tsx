import type { AppBskyActorDefs } from '@atproto/api';
import { useStore } from '../../lib/store';
import { myDid } from '../auth';
import { follows, toggleFollow } from '../feed';
import { push } from '../nav';
import { Avatar } from './common';

type P = AppBskyActorDefs.ProfileView | AppBskyActorDefs.ProfileViewBasic;

/** 사람 한 줄 (검색 결과 · 추천 · 새 대화) */
export function PersonRow({ p, onPick, follow = true }: { p: P; onPick?: (p: P) => void; follow?: boolean }) {
  const over = useStore(follows, (m) => m[p.did]);
  const cur = over !== undefined ? over : p.viewer?.following;
  const desc = (p as AppBskyActorDefs.ProfileView).description;
  return (
    <div className="fd-person" onClick={() => (onPick ? onPick(p) : push({ k: 'profile', actor: p.did }))}>
      <Avatar src={p.avatar} name={p.displayName || p.handle} size={44} />
      <div className="fd-person-b">
        <b>{p.displayName || p.handle}</b>
        <span>
          {p.viewer?.followedBy && <em className="fd-chip">나를 팔로우함</em>}@{p.handle}
        </span>
        {desc && <p>{desc}</p>}
      </div>
      {follow && p.did !== myDid() && (
        <button
          className={'fd-btn sm ' + (cur ? 'ghost' : 'blue')}
          onClick={(e) => {
            e.stopPropagation();
            toggleFollow(p.did, cur || undefined);
          }}
        >
          {cur ? '팔로잉' : '팔로우'}
        </button>
      )}
    </div>
  );
}
