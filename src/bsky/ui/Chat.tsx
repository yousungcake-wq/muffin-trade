import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AppBskyActorDefs, AppBskyFeedDefs } from '@atproto/api';
import { useStore } from '../../lib/store';
import { bsky, myDid, signOut } from '../auth';
import { chats, convoWith, getConvo, getMessages, loadConvos, markRead, sendMessage, chatError, type Convo, type Msg } from '../chat';
import { push } from '../nav';
import { Avatar, RichText, Spinner, timeAgo } from './common';
import { Embed } from './Embed';
import { Scroller } from './FeedList';
import { PersonRow } from './People';
import { ScreenHead } from './Thread';
import { BI } from './icons';

function other(c: Convo) {
  const me = myDid();
  return c.members.find((m) => m.did !== me) ?? c.members[0];
}

function ScopeNotice() {
  return (
    <div className="fd-empty">
      <p>
        개인 메시지를 쓰려면 다시 로그인해야 해요.
        <br />
        (앱 비밀번호라면 '개인 메시지 허용'을 켜고 새로 만든 비밀번호로)
      </p>
      <button className="fd-btn blue" onClick={signOut}>
        다시 로그인
      </button>
    </div>
  );
}

/** 하단 '메시지' 탭: 대화 목록 */
export function ChatList({ active }: { active: boolean }) {
  const c = useStore(chats, (x) => x);
  useEffect(() => {
    if (!active) return;
    loadConvos();
    const t = setInterval(() => loadConvos(), 15_000);
    return () => clearInterval(t);
  }, [active]);
  return (
    <div className="fd-screen-in">
      <div className="fd-shead root">
        <b>메시지</b>
        <div className="fd-shead-r">
          <button className="fd-ic" onClick={() => push({ k: 'newchat' })} aria-label="새 대화">
            <BI.Plus size={22} />
          </button>
        </div>
      </div>
      <Scroller active={active} onRefresh={() => loadConvos()}>
        {c.error === 'scope' ? (
          <ScopeNotice />
        ) : c.error ? (
          <div className="fd-empty">
            <p>{c.error}</p>
            <button className="fd-btn blue" onClick={() => loadConvos()}>
              다시 시도
            </button>
          </div>
        ) : null}
        {!c.error && !c.convos.length && c.loading && (
          <div className="fd-sentinel">
            <Spinner />
          </div>
        )}
        {!c.error && !c.convos.length && !c.loading && (
          <div className="fd-empty">
            <p>아직 대화가 없어요.</p>
            <button className="fd-btn blue" onClick={() => push({ k: 'newchat' })}>
              새 대화 시작
            </button>
          </div>
        )}
        {c.convos.map((cv) => {
          const o = other(cv);
          const last = cv.lastMessage as { text?: string; sentAt?: string; sender?: { did: string } } | undefined;
          return (
            <button key={cv.id} className={'fd-convo' + (cv.unreadCount ? ' unread' : '')} onClick={() => push({ k: 'convo', convo: cv.id })}>
              <Avatar src={o?.avatar} name={o?.displayName || o?.handle || '?'} size={50} />
              <div className="fd-cv-b">
                <div className="fd-cv-top">
                  <b>{o?.displayName || o?.handle}</b>
                  {last?.sentAt && <span>{timeAgo(last.sentAt)}</span>}
                </div>
                <p>
                  {last?.sender?.did === myDid() ? '나: ' : ''}
                  {last?.text ?? (last ? '삭제된 메시지' : '대화를 시작해 보세요')}
                </p>
              </div>
              {cv.unreadCount > 0 && <i className="fd-dot" />}
            </button>
          );
        })}
        {c.cursor && c.convos.length > 0 && (
          <button className="fd-morereplies" onClick={() => loadConvos(true)}>
            더 보기
          </button>
        )}
        <div className="fd-endnote" />
      </Scroller>
    </div>
  );
}

/** 새 대화: 사람 찾기 → 대화방 */
export function NewChat({ active }: { active: boolean }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<AppBskyActorDefs.ProfileViewBasic[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const t = q.trim();
    if (!t) return setList([]);
    const id = setTimeout(() => {
      bsky()
        .app.bsky.actor.searchActorsTypeahead({ q: t, limit: 12 })
        .then((r) => setList(r.data.actors))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(id);
  }, [q]);
  const pick = async (p: { did: string }) => {
    setBusy(true);
    setErr('');
    try {
      const c = await convoWith(p.did);
      setBusy(false);
      push({ k: 'convo', convo: c.id });
    } catch (e) {
      setBusy(false);
      const m = chatError(e);
      setErr(m === 'scope' ? 'scope' : '이 사람에게는 메시지를 보낼 수 없어요. (상대의 메시지 설정을 확인해 주세요)');
    }
  };
  return (
    <div className="fd-screen-in">
      <ScreenHead title="새 대화" />
      <div className="fd-searchbar">
        <div className="fd-sb-field">
          <BI.Search size={18} />
          <input autoFocus={active} value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 또는 핸들" autoCapitalize="off" autoCorrect="off" />
        </div>
      </div>
      <Scroller active={active}>
        {busy && (
          <div className="fd-sentinel">
            <Spinner />
          </div>
        )}
        {err === 'scope' ? <ScopeNotice /> : err ? <div className="fd-err pad">{err}</div> : null}
        {list.map((p) => (
          <PersonRow key={p.did} p={p} follow={false} onPick={pick} />
        ))}
      </Scroller>
    </div>
  );
}

function dayOf(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  if (dayOf(iso) === dayOf(today.toISOString())) return '오늘';
  return d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });

/** 대화방 */
export function ConvoScreen({ id, active }: { id: string; active: boolean }) {
  const [convo, setConvo] = useState<Convo | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const me = myDid();

  const merge = (incoming: Msg[]) =>
    setMsgs((cur) => {
      const map = new Map(cur.map((m) => [m.id, m]));
      for (const m of incoming) map.set(m.id, m);
      return [...map.values()].sort((a, b) => (a.sentAt < b.sentAt ? -1 : a.sentAt > b.sentAt ? 1 : 0));
    });

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const [c, m] = await Promise.all([getConvo(id), getMessages(id)]);
        if (dead) return;
        setConvo(c);
        merge(m.messages);
        setCursor(m.cursor);
        markRead(id);
      } catch (e) {
        if (!dead) setErr(chatError(e));
      }
    })();
    return () => {
      dead = true;
    };
  }, [id]);

  // 열려 있는 동안 새 메시지 확인
  useEffect(() => {
    if (!active || err) return;
    const t = setInterval(async () => {
      try {
        const m = await getMessages(id, undefined, 20);
        const fresh = m.messages.some((x) => !msgs.some((y) => y.id === x.id));
        merge(m.messages);
        if (fresh) markRead(id);
      } catch {
        /* 다음 차례에 */
      }
    }, 3000);
    return () => clearInterval(t);
  }, [active, id, err, msgs]);

  // 새 메시지가 오면 맨 아래로 (위를 보고 있던 중이면 그대로)
  useLayoutEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs.length]);

  const older = async () => {
    if (!cursor) return;
    const el = box.current;
    const h = el?.scrollHeight ?? 0;
    const m = await getMessages(id, cursor);
    stick.current = false;
    merge(m.messages);
    setCursor(m.cursor);
    requestAnimationFrame(() => {
      if (el) el.scrollTop = el.scrollHeight - h;
    });
  };

  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    stick.current = true;
    try {
      const m = await sendMessage(id, t);
      setText('');
      merge([m]);
    } catch (e) {
      setErr(chatError(e) === 'scope' ? 'scope' : '');
    }
    setSending(false);
  };

  const o = convo ? other(convo) : null;
  return (
    <div className="fd-screen-in fd-chatroom">
      <ScreenHead title={o ? o.displayName || o.handle : '대화'}>
        {o && (
          <button className="fd-ic" onClick={() => push({ k: 'profile', actor: o.did })} aria-label="프로필">
            <Avatar src={o.avatar} name={o.displayName || o.handle} size={30} />
          </button>
        )}
      </ScreenHead>
      {err === 'scope' ? (
        <ScopeNotice />
      ) : err ? (
        <div className="fd-empty">{err}</div>
      ) : (
        <>
          <div
            ref={box}
            className="fd-msgs"
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              if (el.scrollTop < 60 && cursor) older();
            }}
          >
            {!convo && (
              <div className="fd-sentinel">
                <Spinner />
              </div>
            )}
            {msgs.map((m, i) => {
              const prev = msgs[i - 1];
              const next = msgs[i + 1];
              const mine = m.sender.did === me;
              const newDay = !prev || dayOf(prev.sentAt) !== dayOf(m.sentAt);
              const lastOfGroup = !next || next.sender.did !== m.sender.did || dayOf(next.sentAt) !== dayOf(m.sentAt);
              const mv = m as { text?: string; facets?: never; embed?: unknown };
              return (
                <div key={m.id}>
                  {newDay && <div className="fd-day">{dayLabel(m.sentAt)}</div>}
                  <div className={'fd-msg' + (mine ? ' mine' : '') + (lastOfGroup ? ' last' : '')}>
                    <div className="fd-bubble">
                      {'text' in m ? <RichText text={mv.text ?? ''} facets={mv.facets} /> : <i className="fd-deleted">삭제된 메시지</i>}
                      {!!mv.embed && <Embed embed={mv.embed as AppBskyFeedDefs.PostView['embed']} />}
                    </div>
                    {lastOfGroup && <span className="fd-msg-time">{clock(m.sentAt)}</span>}
                  </div>
                </div>
              );
            })}
          </div>
          <form
            className="fd-msgbar"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <textarea
              value={text}
              rows={1}
              placeholder="메시지 쓰기"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button className="fd-send" type="submit" disabled={!text.trim() || sending} aria-label="보내기">
              {sending ? <Spinner size={16} /> : <BI.Send size={18} />}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
