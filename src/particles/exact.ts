// Exact rational arithmetic over doubles. An emission integral is summed without any intermediate
// rounding and rounded once, to the nearest double (ties to even), so how a track is cut into
// segments cannot create or lose a birth and no tolerance is needed.

export interface Exact {
  readonly n: bigint;
  /** Positive. */
  readonly d: bigint;
}

const abs = (a: bigint): bigint => (a < 0n ? -a : a);

function reduced(n: bigint, d: bigint): Exact {
  let a = abs(n);
  let b = d;
  while (b !== 0n) [a, b] = [b, a % b];
  return { n: n / a, d: d / a };
}

/** The value of a finite double. */
export function exact(x: number): Exact {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const exponent = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & ((1n << 52n) - 1n);
  const mantissa = exponent === 0 ? fraction : fraction | (1n << 52n);
  const signed = bits >> 63n ? -mantissa : mantissa;
  const e = Math.max(exponent, 1) - 1075;
  return e >= 0
    ? { n: signed << BigInt(e), d: 1n }
    : reduced(signed, 1n << BigInt(-e));
}

export const add = (a: Exact, b: Exact): Exact =>
  reduced(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Exact, b: Exact): Exact =>
  reduced(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Exact, b: Exact): Exact => reduced(a.n * b.n, a.d * b.d);
/** `b` must be positive. */
export const div = (a: Exact, b: Exact): Exact => reduced(a.n * b.d, a.d * b.n);

const bits = (a: bigint): number => a.toString(2).length;

/** The nearest double (ties to even); infinite beyond the double range. */
export function toNumber(a: Exact): number {
  if (a.n === 0n) return 0;
  const n = abs(a.n);
  // n / d = q * 2^e with q of 53 bits, or fewer at the subnormal end
  let e = Math.max(bits(n) - bits(a.d) - 53, -1074);
  const scaled = (): [bigint, bigint] =>
    e >= 0 ? [n, a.d << BigInt(e)] : [n << BigInt(-e), a.d];
  let [num, den] = scaled();
  if (num / den >= 1n << 53n) {
    e++;
    [num, den] = scaled();
  }
  let q = num / den;
  const twice = (num % den) * 2n;
  if (twice > den || (twice === den && q % 2n === 1n)) q++;
  const value = Number(q) * 2 ** e;
  return a.n < 0n ? -value : value;
}
