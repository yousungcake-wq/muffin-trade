/**
 * 게임 상태 (서버 사본). 원본은 서버에 있고 여기서는 화면에 보여 줄 값만 가진다.
 * 상태 변경은 send(op, args) 로 서버에 요청한다.
 */
import { createStore } from '../lib/store';
import { GameError, newGame } from './game';
import type { GameEvent, GameState } from './types';
import { ServerError, bindGame, call, connect } from '../net/client';
import { levelOf, levelReward } from './level';
import { confetti, popText } from '../fx/fx';

/** 서버 상태를 받기 전 빈 자리 (화면은 받은 뒤에 그린다) */
export const game = createStore<GameState>(newGame(0, { serverSeed: '', serverSeedHash: '', clientSeed: '', nonce: 0 }));

// ── 토스트 ──────────────────────────────────────────────────────
export interface Toast extends GameEvent {
  id: number;
}
export const toasts = createStore<Toast[]>([]);
let toastId = 0;
/** 토스트를 누르면 바로 닫는다 */
export function dismissToast(id: number) {
  toasts.set((t) => t.filter((x) => x.id !== id));
}
export function toast(ev: GameEvent) {
  const id = ++toastId;
  toasts.set((t) => [...t.slice(-4), { ...ev, id }]);
  setTimeout(() => toasts.set((t) => t.filter((x) => x.id !== id)), ev.kind === 'danger' ? 7000 : 3500);
}

const isEvent = (r: unknown): r is GameEvent => !!r && typeof r === 'object' && 'kind' in r && 'text' in r;

export interface SendOpts {
  /** 실패해도 토스트를 띄우지 않음 */
  quiet?: boolean;
  /** 서버 응답 전에 화면에 먼저 반영할 같은 계산 (결정적인 동작만) */
  local?: (draft: GameState, now: number) => unknown;
}

/**
 * 서버에 상태 변경을 요청한다. 실패하면 토스트를 띄우고 undefined.
 * 결과가 {kind, text} 이벤트면 토스트로 보여 준다.
 */
export async function send<R = unknown>(op: string, args?: unknown, opts: SendOpts = {}): Promise<R | undefined> {
  try {
    const r = await call<R>(op, args, opts.local);
    if (isEvent(r)) toast(r);
    return r;
  } catch (e) {
    if (!opts.quiet) toast({ kind: 'danger', text: e instanceof ServerError ? e.message : '알 수 없는 오류가 발생했어요.' });
    if (!(e instanceof ServerError)) console.error(e);
    return undefined;
  }
}

/**
 * 즉시 반응이 필요한 결정적 동작(농장 등): 화면에서 먼저 계산해 결과를 바로 돌려주고, 서버에도 같은 요청을 보낸다.
 * 서버가 거절하면 서버 상태로 되돌아간다.
 */
export function sendNow<R>(op: string, args: unknown, fn: (draft: GameState, now: number) => R, quiet = false): R | undefined {
  const draft = structuredClone(game.get());
  let r: R;
  try {
    r = fn(draft, Date.now());
  } catch (e) {
    if (!quiet) toast({ kind: 'danger', text: e instanceof GameError ? e.message : '알 수 없는 오류가 발생했어요.' });
    if (!(e instanceof GameError)) console.error(e);
    return undefined;
  }
  call(op, args, fn).catch((e) => {
    if (!quiet) toast({ kind: 'danger', text: e instanceof ServerError ? e.message : '알 수 없는 오류가 발생했어요.' });
  });
  if (isEvent(r)) toast(r);
  return r;
}

export function startEngine(onReady: () => void) {
  let lastLevel = 0;
  bindGame(
    (s) => {
      game.set(s);
      // 레벨업 알림 (처음 받은 상태는 기준만 잡는다)
      const lv = levelOf(s.xp ?? 0).level;
      if (lastLevel && lv > lastLevel) {
        let sum = 0;
        for (let l = lastLevel; l < lv; l++) sum += levelReward(l);
        toast({ kind: 'success', text: `레벨 ${lv} 달성! 보상 +${Math.round(sum * 100) / 100} USDT` });
        confetti(50);
        popText({ x: innerWidth / 2, y: innerHeight * 0.35 }, `LEVEL ${lv}`, 'lv-up');
      }
      lastLevel = lv;
    },
    (events) => events.forEach(toast),
    onReady,
  );
  connect();
}

