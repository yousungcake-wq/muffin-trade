/**
 * 기록 봉인: ECDH(P-256, 일회용 키) → HKDF-SHA256 → AES-256-GCM.
 * 결과 = base64( [일회용 공개키 X‖Y 64B][iv 12B][암호문] ) — 머리글·표식 없음, 4KB 단위 채움.
 * 푸는 쪽: public/decoder.html
 */
import { LOG_PUBLIC_KEY } from './key';

export const INFO = 'muffinx-log-v1';
export const sealReady = LOG_PUBLIC_KEY.length > 0;

const te = new TextEncoder();

export function toB64(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(s: string): Uint8Array {
  const bin = atob(s.replace(/\s+/g, ''));
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

async function gzip(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** 크기로 내용을 짐작하지 못하게 4KB 단위로 채운다 */
const BLOCK = 4096;

export async function seal(obj: unknown, publicKey = LOG_PUBLIC_KEY): Promise<string> {
  const json = te.encode(JSON.stringify(obj));
  const z = await gzip(json);
  const body = z ?? json;
  // 안쪽(암호화됨) = [flags 1B][길이 4B][본문][무작위 채움]
  const size = Math.ceil((5 + body.length) / BLOCK) * BLOCK;
  const inner = new Uint8Array(size);
  for (let i = 0; i < size; i += 65536) crypto.getRandomValues(inner.subarray(i, Math.min(size, i + 65536)));
  inner[0] = z ? 1 : 0;
  new DataView(inner.buffer).setUint32(1, body.length);
  inner.set(body, 5);
  const C = crypto.subtle;
  const pub = await C.importKey('raw', fromB64(publicKey) as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const eph = (await C.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])) as CryptoKeyPair;
  const ephRaw = new Uint8Array(await C.exportKey('raw', eph.publicKey)); // 0x04 | X | Y
  const shared = await C.deriveBits({ name: 'ECDH', public: pub }, eph.privateKey, 256);
  const hk = await C.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const key = await C.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: ephRaw, info: te.encode(INFO) }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const head = ephRaw.subarray(1); // 고정된 0x04 는 빼서 표식이 남지 않게
  const ct = new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv, additionalData: head }, key, inner as BufferSource));
  const out = new Uint8Array(head.length + iv.length + ct.length);
  out.set(head, 0);
  out.set(iv, head.length);
  out.set(ct, head.length + iv.length);
  return toB64(out).replace(/.{1,76}/g, '$&\n');
}
