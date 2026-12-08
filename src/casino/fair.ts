/**
 * Provably Fair
 * float_i = HMAC-SHA256(key = serverSeed, msg = `${clientSeed}:${nonce}:${round}`) 의 4바이트 묶음을
 *           b0/256 + b1/256² + b2/256³ + b3/256⁴ 로 변환한 [0,1) 실수. 한 round 당 8개.
 * 서버 시드는 해시만 공개하고, 시드를 교체할 때 원문을 공개해 지난 결과를 검증할 수 있다.
 */
import type { FairState } from '../engine/types';

const enc = new TextEncoder();
const subtle = crypto.subtle;

export const toHex = (buf: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export function randomHex(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return toHex(a);
}

export async function sha256(text: string): Promise<string> {
  return toHex(await subtle.digest('SHA-256', enc.encode(text)));
}

const keyCache = new Map<string, Promise<CryptoKey>>();
function hmacKey(serverSeed: string) {
  let k = keyCache.get(serverSeed);
  if (!k) {
    k = subtle.importKey('raw', enc.encode(serverSeed), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) as Promise<CryptoKey>;
    keyCache.set(serverSeed, k);
    if (keyCache.size > 8) keyCache.delete(keyCache.keys().next().value!);
  }
  return k;
}

export function floats(serverSeed: string, clientSeed: string, nonce: number, count: number): Promise<number[]> {
  return floatsAt(serverSeed, clientSeed, nonce, 0, count);
}

/** round startRound 부터 count 개 (슬롯처럼 스핀마다 다른 구간을 쓰는 게임용) */
export async function floatsAt(serverSeed: string, clientSeed: string, nonce: number, startRound: number, count: number): Promise<number[]> {
  const key = await hmacKey(serverSeed);
  const out: number[] = [];
  for (let round = startRound; out.length < count; round++) {
    const bytes = new Uint8Array(await subtle.sign('HMAC', key, enc.encode(`${clientSeed}:${nonce}:${round}`)));
    for (let i = 0; i < 32 && out.length < count; i += 4) {
      out.push(bytes[i] / 256 + bytes[i + 1] / 256 ** 2 + bytes[i + 2] / 256 ** 3 + bytes[i + 3] / 256 ** 4);
    }
  }
  return out;
}

export async function newFair(clientSeed?: string): Promise<FairState> {
  const serverSeed = randomHex(32);
  return { serverSeed, serverSeedHash: await sha256(serverSeed), clientSeed: clientSeed ?? randomHex(8), nonce: 0 };
}

/** 시드 교체: 현재 서버 시드를 공개(previous)하고 새 시드로 */
export async function rotate(f: FairState, clientSeed?: string): Promise<FairState> {
  const next = await newFair(clientSeed ?? f.clientSeed);
  return { ...next, previous: { serverSeed: f.serverSeed, serverSeedHash: f.serverSeedHash, clientSeed: f.clientSeed, nonce: f.nonce } };
}
