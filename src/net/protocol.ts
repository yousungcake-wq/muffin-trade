/**
 * 클라이언트 ↔ 서버 공용 프로토콜.
 * 게임 상태는 서버(유저별 Durable Object)가 원본이고, 클라이언트는 "보기용 사본"을 받아 그린다.
 * 상태 변경은 전부 op(이름 + 인자)로 서버에 요청한다.
 */
import type { GameEvent, GameState } from '../engine/types';

/** 클라이언트 → 서버 (WebSocket) */
export interface ReqMsg {
  t: 'req';
  id: number;
  op: string;
  args?: unknown;
}

/** 서버 → 클라이언트 */
export type ServerMsg =
  | { t: 'hello'; now: number; username: string; state: GameState; prefs: Record<string, string> }
  | ({ t: 'res'; id: number; now: number; ok: true; result: unknown } & Sync)
  | ({ t: 'res'; id: number; now: number; ok: false; error: string } & Sync)
  /** 상태 변경분 · 서버가 스스로 처리한 일 (청산·만기 정산·자동 캐시아웃 등) 알림 */
  | ({ t: 'sync'; now: number } & Sync)
  /** 다른 기기에서 설정이 바뀜 */
  | { t: 'prefs'; prefs: Record<string, string> }
  | { t: 'bye'; reason: string };

/** 응답에 함께 실어 보내는 상태 변경분 (요청 결과와 한 번에 반영) */
export interface Sync {
  /** 최상위 키 단위 변경분 */
  patch?: Patch;
  /** 전체 상태 (서버가 깨어난 직후 등 기준 사본이 없을 때) */
  state?: GameState;
  events?: GameEvent[];
}

/** 최신순 목록은 새 항목만 보낸다 */
export const LISTS = { bets: 500, trades: 300, ledger: 300 } as const;
type ListKey = keyof typeof LISTS;
const isList = (k: string): k is ListKey => Object.prototype.hasOwnProperty.call(LISTS, k);

export type Patch = Record<string, unknown>;
interface Add {
  $add: { id: string }[];
}
const isAdd = (v: unknown): v is Add => !!v && typeof v === 'object' && '$add' in (v as object);

/** prev → next 로 바뀐 최상위 키만 담는다. 없으면 null */
export function makePatch(prev: Record<string, unknown>, next: Record<string, unknown>): Patch | null {
  const out: Patch = {};
  let any = false;
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    const a = prev[k];
    const b = next[k];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    any = true;
    if (b === undefined) {
      out[k] = { $del: 1 };
      continue;
    }
    if (isList(k) && Array.isArray(a) && Array.isArray(b) && a.length) {
      const head = (a[0] as { id: string }).id;
      const i = (b as { id: string }[]).findIndex((x) => x.id === head);
      if (i > 0 && JSON.stringify(b.slice(i)) === JSON.stringify(a.slice(0, b.length - i))) {
        out[k] = { $add: b.slice(0, i) };
        continue;
      }
    }
    out[k] = b;
  }
  return any ? out : null;
}

export function applyPatch<T extends object>(state: T, patch: Patch): T {
  const s = { ...state } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && '$del' in (v as object)) delete s[k];
    else if (isAdd(v) && isList(k)) s[k] = [...v.$add, ...((s[k] as unknown[]) ?? [])].slice(0, LISTS[k]);
    else s[k] = v;
  }
  return s as T;
}

/** 아이디: 영문 소문자·숫자·밑줄 3~16자 */
export const USERNAME_RE = /^[a-z0-9_]{3,16}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** 서버에 함께 보관하는 화면 설정 키 (localStorage) — 상태·토큰은 제외 */
export const PREF_PREFIX = 'muffin-trade:';
export const PREF_EXCLUDE = new Set(['muffin-trade:token', 'muffin-trade:user', 'muffin-trade:v1', 'muffin-trade:lastSeen']);
export const isPrefKey = (k: string) => k.startsWith(PREF_PREFIX) && !PREF_EXCLUDE.has(k);
export const PREFS_MAX_BYTES = 64 * 1024;
