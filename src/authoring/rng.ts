// Deterministic explicit-seed randomness: xorshift32 draws and an order-independent coordinate hash.

export const ZERO_SEED_STATE = 0x6d2b79f5;

export class Xorshift32 {
  private state: number;
  constructor(seed: number) {
    if (!Number.isSafeInteger(seed))
      throw new RangeError(`seed must be a safe integer; got ${seed}`);
    this.state = seed >>> 0 || ZERO_SEED_STATE;
  }
  next(): number {
    let s = this.state;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.state = s >>> 0;
    return this.state;
  }
  /** Unsigned draw divided by 2^32: [0, 1). */
  unit(): number {
    return this.next() / 4294967296;
  }
  /** Uniform integer in [0, n). */
  index(n: number): number {
    if (!(Number.isSafeInteger(n) && n > 0))
      throw new RangeError(`n must be a positive integer; got ${n}`);
    return Math.min(n - 1, Math.floor(this.unit() * n));
  }
}

/** Stable hash of (seed, x, y); independent of evaluation order. */
export function cellHash(seed: number, x: number, y: number): number {
  let h =
    ((seed | 0) ^
      Math.imul(x | 0, 0x9e3779b1) ^
      Math.imul(y | 0, 0x85ebca77)) >>>
    0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
export const hashUnit = (seed: number, x: number, y: number): number =>
  cellHash(seed, x, y) / 4294967296;
