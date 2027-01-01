const FRAC_BITS = 16;
export const ONE = 1 << FRAC_BITS;
export const THOUSANDTHS_PER_TILE = 1000;

export const fromInt = (n: number): number => (n * ONE) | 0;
export const toInt = (f: number): number => f >> FRAC_BITS;

export function fmul(a: number, b: number): number {
  const hi = a >> FRAC_BITS;
  const lo = a & (ONE - 1);
  return (hi * b + Math.floor((lo * b) / ONE)) | 0;
}

export function fdiv(a: number, b: number): number {
  return Math.trunc((a * ONE) / b) | 0;
}

export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

export const fsqrt = (a: number): number => isqrt(a * ONE);

export const flerp = (a: number, b: number, t: number): number => a + fmul(b - a, t);

export function fdist2(x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0,
    dy = y1 - y0;
  return fmul(dx, dx) + fmul(dy, dy);
}
