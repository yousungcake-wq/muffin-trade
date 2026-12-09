import { useEffect, useRef, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { isNative } from '../native';
import { toast } from '../engine/store';
import { fmtPrice } from '../lib/format';
import { Modal } from './Common';
import { I } from './Icons';

/** 자랑용 수익 카드에 들어가는 값 (모달을 연 순간의 스냅샷) */
export interface PnlShot {
  symbol: string;
  side: 'long' | 'short';
  leverage: number;
  roe: number;
  pnl: number;
  entry: number;
  mark: number;
  prec: number;
  time: number;
}

const Native = registerPlugin<{
  saveImage(o: { name: string; data: string }): Promise<void>;
  shareImage(o: { name: string; data: string }): Promise<void>;
}>('WebPanel');

const HIDE_KEY = 'muffin-trade:pnl-hide';
const W = 1080;
const H = 1350;
const FONT = "'Outfit Variable', 'Pretendard Variable', Pretendard, sans-serif";

// 로고(머핀 마크)만 — 글자 로고는 넣지 않는다
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#a6e43c"/><g fill="#13200a"><circle cx="10" cy="14" r="4.4"/><circle cx="16" cy="11" r="5.4"/><circle cx="22" cy="14" r="4.4"/><rect x="5.6" y="13.4" width="20.8" height="4.8" rx="2.4"/><path d="M8.4 19.6h15.2l-1.8 6.8a2 2 0 0 1-1.9 1.5h-7.8a2 2 0 0 1-1.9-1.5z"/></g><path d="m13.2 21.6 5.6 4.2M18.8 21.6l-5.6 4.2" stroke="#a6e43c" stroke-width="1.9" stroke-linecap="round"/></svg>`;

function loadLogo(): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(LOGO_SVG);
  });
}

const sign = (v: number) => (v >= 0 ? '+' : '−');
const fmt2 = (v: number) => Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, max: number, width: number) {
  let size = max;
  do {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= width) break;
    size -= 6;
  } while (size > 40);
  return size;
}

export async function drawPnlCard(cv: HTMLCanvasElement, d: PnlShot, hideAmount = false) {
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  await document.fonts?.ready;
  const up = d.roe >= 0;
  const main = up ? '#3ee6a0' : '#ff5c7a';

  // 배경: 어두운 바탕 + 수익/손실 색 번짐
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0d1620');
  bg.addColorStop(1, up ? '#0a2a1f' : '#2a0d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.75, H * 0.32, 0, W * 0.75, H * 0.32, W * 0.8);
  glow.addColorStop(0, up ? 'rgba(62,230,160,.28)' : 'rgba(255,92,122,.26)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 장식: 옅은 가로줄 + 시세선
  ctx.strokeStyle = 'rgba(255,255,255,.05)';
  ctx.lineWidth = 2;
  for (let y = 300; y < H - 200; y += 110) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  const pts = up ? [0.92, 0.84, 0.88, 0.7, 0.76, 0.55, 0.6, 0.38, 0.3] : [0.3, 0.38, 0.34, 0.52, 0.47, 0.66, 0.6, 0.8, 0.88];
  const line = ctx.createLinearGradient(W * 0.45, 0, W, 0);
  line.addColorStop(0, 'rgba(255,255,255,0)');
  line.addColorStop(1, main);
  ctx.strokeStyle = line;
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => {
    // 오른쪽 위 (심볼 옆) — 수익률 숫자와 겹치지 않게
    const x = W * 0.45 + (i / (pts.length - 1)) * W * 0.55;
    const y = 130 + p * 340;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.stroke();

  // 로고
  try {
    ctx.drawImage(await loadLogo(), 80, 80, 104, 104);
  } catch {
    /* 로고 없이 */
  }

  // 심볼 · 방향 · 레버리지
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  ctx.font = `800 64px ${FONT}`;
  const sym = d.symbol.replace(/USDT$/, '') + ' / USDT';
  ctx.fillText(sym, 80, 330);
  ctx.font = `600 34px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.fillText('무기한 선물', 80, 384);
  const tag = `${d.side === 'long' ? '롱' : '숏'} ${d.leverage}x`;
  ctx.font = `800 40px ${FONT}`;
  const tw = ctx.measureText(tag).width + 48;
  const tx = 80;
  ctx.fillStyle = d.side === 'long' ? 'rgba(62,230,160,.18)' : 'rgba(255,92,122,.18)';
  ctx.beginPath();
  ctx.roundRect(tx, 420, tw, 68, 34);
  ctx.fill();
  ctx.fillStyle = d.side === 'long' ? '#3ee6a0' : '#ff5c7a';
  ctx.fillText(tag, tx + 24, 468);

  // 수익률 (크게)
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.font = `600 38px ${FONT}`;
  ctx.fillText('수익률 (ROE)', 80, 640);
  const roe = `${sign(d.roe)}${fmt2(d.roe)}%`;
  const size = fitFont(ctx, roe, 900, 250, W - 160);
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.shadowColor = main;
  ctx.shadowBlur = 50;
  ctx.fillStyle = main;
  ctx.fillText(roe, 74, 640 + size * 0.95);
  ctx.shadowBlur = 0;
  // 손익 금액(USDT)은 숨길 수 있다 — 수익률만 자랑
  if (!hideAmount) {
    ctx.font = `700 54px ${FONT}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(`${sign(d.pnl)}${fmt2(d.pnl)} USDT`, 80, 640 + size * 0.95 + 96);
  }

  // 진입가 · 현재가
  const by = H - 300;
  ctx.fillStyle = 'rgba(255,255,255,.08)';
  ctx.beginPath();
  ctx.roundRect(60, by, W - 120, 170, 28);
  ctx.fill();
  const col = (x: number, label: string, value: string) => {
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.font = `600 32px ${FONT}`;
    ctx.fillText(label, x, by + 62);
    ctx.fillStyle = '#fff';
    ctx.font = `800 50px ${FONT}`;
    ctx.fillText(value, x, by + 128);
  };
  col(110, '진입 가격', fmtPrice(d.entry, d.prec));
  col(W / 2 + 30, '현재 가격', fmtPrice(d.mark, d.prec));

  // 시각
  const t = new Date(d.time);
  const p = (n: number) => String(n).padStart(2, '0');
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  ctx.font = `500 30px ${FONT}`;
  ctx.fillText(`${t.getFullYear()}.${p(t.getMonth() + 1)}.${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`, 80, H - 66);
}

const b64 = (cv: HTMLCanvasElement) => cv.toDataURL('image/png').split(',')[1];
const blobOf = (cv: HTMLCanvasElement) => new Promise<Blob>((ok) => cv.toBlob((b) => ok(b!), 'image/png'));

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** 수익 카드 미리보기 + 이미지 저장 / 공유 */
export function PnlShareModal({ shot, onClose }: { shot: PnlShot; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [hide, setHide] = useState(() => localStorage.getItem(HIDE_KEY) === '1');
  const name = `pnl-${shot.symbol}-${shot.time}.png`;
  useEffect(() => {
    localStorage.setItem(HIDE_KEY, hide ? '1' : '0');
    if (ref.current) void drawPnlCard(ref.current, shot, hide).then(() => setReady(true));
  }, [shot, hide]);

  const save = async () => {
    const cv = ref.current;
    if (!cv) return;
    if (isNative) {
      try {
        await Native.saveImage({ name, data: b64(cv) });
        toast({ kind: 'success', text: '갤러리(Pictures/MuffinX)에 저장했어요.' });
        return;
      } catch {
        // 안드로이드 10 미만 · 예전 앱: 공유 시트로 대신 (거기서 저장 가능)
        return share();
      }
    }
    download(await blobOf(cv), name);
  };
  const share = async () => {
    const cv = ref.current;
    if (!cv) return;
    if (isNative) {
      try {
        await Native.shareImage({ name, data: b64(cv) });
      } catch {
        toast({ kind: 'danger', text: '이 앱 버전에서는 공유할 수 없어요. 앱을 업데이트해 주세요.' });
      }
      return;
    }
    const file = new File([await blobOf(cv)], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch {
        /* 취소 */
      }
    } else download(file, name);
  };

  return (
    <Modal title="수익 공유" onClose={onClose}>
      <div className="pnl-share">
        <canvas ref={ref} className="pnl-canvas" />
        <label className="pnl-hide">
          <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> 손익 금액(USDT) 숨기기
        </label>
        <div className="pnl-actions">
          <button className="btn-accent" disabled={!ready} onClick={save}>
            <I.Download size={16} /> 이미지 저장
          </button>
          <button className="btn-ghost" disabled={!ready} onClick={share}>
            <I.Share size={16} /> 공유
          </button>
        </div>
      </div>
    </Modal>
  );
}
