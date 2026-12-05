import { DAY, DAY_OFFSET } from '../engine/config';

/** KST 기준 날짜 키 (YYYY-MM-DD) */
export function dayKey(t: number): string {
  return new Date(t + DAY_OFFSET).toISOString().slice(0, 10);
}

/** 다음 KST 자정 (ms) */
export function nextDayStart(t: number): number {
  return Math.floor((t + DAY_OFFSET) / DAY) * DAY + DAY - DAY_OFFSET;
}

export function fmtDuration(ms: number): string {
  if (ms <= 0) return '0s';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}
