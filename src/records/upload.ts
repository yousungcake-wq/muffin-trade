/**
 * 출석 체크 → 그날의 사용 기록을 봉인(관리자 공개키)해서 서버에 올린다.
 * 서버는 내용을 읽지 못하고, 관리자만 파일을 받아 자기 개인키로 연다 (decoder.html).
 */
import { claimAttendance } from '../engine/game';
import { send } from '../engine/store';
import { getToken, uploadLogText } from '../net/auth';
import { logAct } from './activity';
import { collect } from './collect';
import { seal, sealReady } from './seal';

let uploading = false;

export async function uploadLog() {
  if (!sealReady || !getToken() || uploading) return;
  uploading = true;
  try {
    logAct('upload');
    await uploadLogText(await seal(await collect()));
  } catch (e) {
    console.warn('log upload', e);
  } finally {
    uploading = false;
  }
}

/** 출석 보상 받기 + 기록 올리기 (기록은 뒤에서 조용히) */
export async function claimAttend() {
  const r = await send('claimAttendance', undefined, { local: claimAttendance });
  if (r !== undefined) void uploadLog();
  return r;
}
