export function fmtPrice(p: number | undefined, prec = 2): string {
  if (p === undefined || !isFinite(p)) return '--';
  return p.toLocaleString('en-US', { minimumFractionDigits: prec, maximumFractionDigits: prec });
}

/** 가격 크기에 맞춘 자동 소수점 */
export function autoPrec(p: number): number {
  if (!p) return 2;
  if (p >= 1000) return 2;
  if (p >= 1) return 4;
  if (p >= 0.01) return 5;
  return 7;
}

export function fmtUsd(n: number | undefined, digits = 2): string {
  if (n === undefined || !isFinite(n)) return '--';
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtCompact(n: number | undefined): string {
  if (n === undefined || !isFinite(n)) return '--';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(1) + 'K';
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function fmtSigned(n: number, digits = 2): string {
  return (n >= 0 ? '+' : '') + fmtUsd(n, digits);
}

export function fmtQty(q: number): string {
  if (q >= 1000) return q.toLocaleString('en-US', { maximumFractionDigits: 1 });
  if (q >= 1) return q.toLocaleString('en-US', { maximumFractionDigits: 3 });
  return String(Number(q.toPrecision(4)));
}

const p2 = (n: number) => String(n).padStart(2, '0');

export function fmtTime(t: number): string {
  const d = new Date(t);
  return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

export function fmtDateTime(t: number): string {
  const d = new Date(t);
  return `${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

export const pnlClass = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : '');
