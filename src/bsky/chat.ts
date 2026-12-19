/**
 * 개인 메시지 (chat.bsky) — Bluesky 채팅 서버로 프록시해서 부른다.
 * OAuth 는 'transition:chat.bsky' 권한이 있어야 하고(예전 로그인은 다시 로그인 필요),
 * 앱 비밀번호는 만들 때 '개인 메시지 허용'을 켠 것만 된다.
 */
import { RichText, type ChatBskyConvoDefs } from '@atproto/api';
import { createStore } from '../lib/store';
import { bsky } from './auth';

export type Convo = ChatBskyConvoDefs.ConvoView;
export type Msg = ChatBskyConvoDefs.MessageView | ChatBskyConvoDefs.DeletedMessageView;

const chat = () => bsky().withProxy('bsky_chat', 'did:web:api.bsky.chat');

/** 권한 문제면 다시 로그인 안내 */
export function chatError(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e);
  if (/scope|Bad token|InvalidToken|AuthMissing|not allowed|permission|Forbidden|401|403/i.test(s)) return 'scope';
  if (/fetch|network/i.test(s)) return '네트워크 연결을 확인해 주세요.';
  return '메시지를 불러오지 못했어요.';
}

export interface ChatList {
  convos: Convo[];
  loading: boolean;
  error: string;
  cursor?: string;
}
export const chats = createStore<ChatList>({ convos: [], loading: false, error: '' });
/** 안 읽은 메시지 수 (하단 배지) */
export const unread = createStore(0);

let listBusy = false;
export async function loadConvos(more = false) {
  if (listBusy) return;
  listBusy = true;
  chats.set((c) => ({ ...c, loading: true }));
  try {
    const r = await chat().chat.bsky.convo.listConvos({ limit: 40, cursor: more ? chats.get().cursor : undefined });
    const list = more ? [...chats.get().convos, ...r.data.convos.filter((x) => !chats.get().convos.some((y) => y.id === x.id))] : r.data.convos;
    chats.set({ convos: list, loading: false, error: '', cursor: r.data.cursor });
    unread.set(list.reduce((a, c) => a + (c.muted ? 0 : c.unreadCount), 0));
  } catch (e) {
    chats.set((c) => ({ ...c, loading: false, error: chatError(e) }));
  }
  listBusy = false;
}

/** 이 사람과의 대화 (없으면 만든다) */
export async function convoWith(did: string): Promise<Convo> {
  const r = await chat().chat.bsky.convo.getConvoForMembers({ members: [did] });
  return r.data.convo;
}

export async function getConvo(id: string): Promise<Convo> {
  return (await chat().chat.bsky.convo.getConvo({ convoId: id })).data.convo;
}

/** 최신 메시지부터 limit 개 (화면에는 오래된 것 → 최신 순으로) */
export async function getMessages(id: string, cursor?: string, limit = 40) {
  const r = await chat().chat.bsky.convo.getMessages({ convoId: id, cursor, limit });
  return { messages: (r.data.messages as Msg[]).filter((m) => 'sender' in m).reverse(), cursor: r.data.cursor };
}

export async function sendMessage(id: string, text: string) {
  const rt = new RichText({ text: text.trim() });
  await rt.detectFacets(bsky());
  const r = await chat().chat.bsky.convo.sendMessage({ convoId: id, message: { text: rt.text, facets: rt.facets } });
  return r.data;
}

export async function markRead(id: string) {
  try {
    await chat().chat.bsky.convo.updateRead({ convoId: id });
    chats.set((c) => ({ ...c, convos: c.convos.map((x) => (x.id === id ? { ...x, unreadCount: 0 } : x)) }));
    unread.set(chats.get().convos.reduce((a, c) => a + (c.muted ? 0 : c.unreadCount), 0));
  } catch {
    /* 다음에 */
  }
}

/** 받을 수 있는 사람인지 (프로필의 메시지 설정) */
export function canMessage(p: { associated?: { chat?: { allowIncoming: string } }; viewer?: { followedBy?: string } }) {
  const allow = p.associated?.chat?.allowIncoming ?? 'following';
  if (allow === 'none') return false;
  if (allow === 'following') return !!p.viewer?.followedBy;
  return true;
}
