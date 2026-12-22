// Pure birth scheduling: which particles of one emitter instance are born in a time window.
// Absolute time, no stepping, no earlier history, no particle quota.
//
// Within a cycle the effective rate r(u)*gate(u) is piecewise linear; the particles born
// continuously are the crossings of the integers by its integral N(u), at their earliest instant,
// on (0, duration]. Bursts are exact authored instants in [0, duration).

import { add, div, type Exact, exact, mul, sub, toNumber } from "./exact";
import { type NumberTrack, ParticleError, type ResolvedEmitter } from "./types";

/** Value of a number track at `u` (constant outside its keys; keys are validated to cover it). */
export function sampleTrack(track: NumberTrack, u: number): number {
  const keys = track.keys;
  let i = keys.length - 1;
  while (i > 0 && (keys[i]?.[0] as number) > u) i--;
  const [t0, v0] = keys[i] as [number, number];
  const next = keys[i + 1];
  if (!next || track.interpolation === "step" || u <= t0) return v0;
  return v0 + ((next[1] - v0) * (u - t0)) / (next[0] - t0);
}

export function gateAt(e: ResolvedEmitter, u: number): boolean {
  let open = true;
  for (const [t, v] of e.activation) {
    if (t > u) break;
    open = v;
  }
  return open;
}

interface Segment {
  readonly u0: number;
  readonly u1: number;
  /** Effective rate at the start and (left limit) end of the segment. */
  readonly r0: number;
  readonly r1: number;
  /** Cumulative count at the start and end. */
  readonly n0: number;
  readonly n1: number;
}

/** The exact rate at `u`; `left` is the limit from below, for the end of a segment. */
function exactRate(track: NumberTrack, u: number): Exact {
  const keys = track.keys;
  let i = keys.length - 1;
  while (i > 0 && (keys[i]?.[0] as number) > u) i--;
  const [t0, v0] = keys[i] as [number, number];
  const next = keys[i + 1];
  if (!next || track.interpolation === "step" || u <= t0) return exact(v0);
  const share = div(sub(exact(u), exact(t0)), sub(exact(next[0]), exact(t0)));
  return add(exact(v0), mul(sub(exact(next[1]), exact(v0)), share));
}

export interface Cycle {
  readonly segments: readonly Segment[];
  /** Continuous births per cycle: ordinals 1..total. */
  readonly total: number;
}

export function cycleOf(e: ResolvedEmitter): Cycle {
  const cuts = [
    ...new Set([
      0,
      e.duration,
      ...e.rate.keys.map((k) => k[0]),
      ...e.activation.map((k) => k[0]),
    ]),
  ]
    .filter((u) => u >= 0 && u <= e.duration)
    .sort((a, b) => a - b);
  const segments: Segment[] = [];
  const zero = exact(0);
  const half = exact(0.5);
  let sum = zero;
  let n = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const u0 = cuts[i] as number;
    const u1 = cuts[i + 1] as number;
    const open = gateAt(e, u0);
    const a = open ? exactRate(e.rate, u0) : zero;
    const step = e.rate.interpolation === "step";
    const b = !open || step ? a : exactRate(e.rate, u1);
    sum = add(sum, mul(mul(add(a, b), half), sub(exact(u1), exact(u0))));
    const n1 = toNumber(sum);
    segments.push({ u0, u1, r0: toNumber(a), r1: toNumber(b), n0: n, n1 });
    n = n1;
  }
  const total = Math.floor(n);
  if (!Number.isSafeInteger(total))
    throw new ParticleError(
      "particle.unrepresentable",
      `emitter '${e.variantId}' would emit more particles per cycle than can be counted exactly`,
    );
  // every burst ordinal of a cycle must be exact, whether or not it is ever enumerated
  let slots = 0;
  for (const burst of e.bursts) {
    if (burst.count > Number.MAX_SAFE_INTEGER - slots)
      throw new ParticleError(
        "particle.unrepresentable",
        `the bursts of emitter '${e.variantId}' declare more particles than can be numbered exactly`,
      );
    slots += burst.count;
  }
  return { segments, total };
}

/** The first instant at which the integral reaches `n` (1 <= n <= total). */
export function crossing(cycle: Cycle, n: number): number {
  const s = cycle.segments;
  let lo = 0;
  let hi = s.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((s[mid] as Segment).n1 >= n) hi = mid;
    else lo = mid + 1;
  }
  const g = s[lo] as Segment;
  if (n >= g.n1) return g.u1;
  const length = g.u1 - g.u0;
  const m = n - g.n0;
  const slope = (g.r1 - g.r0) / length;
  // Root of r0*x + slope*x^2/2 = m in the stable form (valid for either sign of the slope).
  const x =
    slope === 0
      ? m / g.r0
      : (2 * m) / (g.r0 + Math.sqrt(Math.max(0, g.r0 ** 2 + 2 * slope * m)));
  if (!(Number.isFinite(x) && Number.isFinite(slope)))
    throw new ParticleError(
      "particle.unrepresentable",
      `a birth instant cannot be computed from rates ${g.r0} to ${g.r1} over ${length} s`,
    );
  return Math.min(g.u1, g.u0 + Math.max(0, x));
}

/** N(u), for locating the ordinals near an instant. */
function countAt(cycle: Cycle, u: number): number {
  let n = 0;
  for (const g of cycle.segments) {
    if (u <= g.u0) break;
    if (u >= g.u1) {
      n = g.n1;
      continue;
    }
    const x = u - g.u0;
    // the mean of the rates at both ends: no intermediate can exceed the count itself
    const at = g.r0 + (g.r1 - g.r0) * (x / (g.u1 - g.u0));
    n = g.n0 + x * (g.r0 / 2 + at / 2);
    break;
  }
  return n;
}

export interface Birth {
  readonly cycle: number;
  readonly stream: "rate" | "burst";
  /** Rate: crossing number from 1. Burst: slot over all declared bursts from 0. */
  readonly ordinal: number;
  /** Composition seconds. */
  readonly time: number;
  /** Cycle-local seconds, for tracks sampled at birth. */
  readonly local: number;
}

/**
 * Every birth of one emitter instance with `after < time <= upTo`, in a stable order (cycle,
 * bursts, then rate ordinals). `start` is the instance's offset in composition seconds.
 */
export function birthsIn(
  e: ResolvedEmitter,
  start: number,
  after: number,
  upTo: number,
  cycle: Cycle = cycleOf(e),
): Birth[] {
  const out: Birth[] = [];
  if (!(upTo >= start)) return out;
  const period = e.repeat.period ?? 0;
  const count = e.repeat.count === "infinite" ? Infinity : e.repeat.count;
  let first = 0;
  let last = 0;
  if (count > 1) {
    // cycle k spans [start + k*period, start + k*period + duration]
    first = Math.max(0, Math.floor((after - start - e.duration) / period) - 1);
    last = Math.min(count - 1, Math.floor((upTo - start) / period) + 1);
    if (!Number.isSafeInteger(last) || !Number.isSafeInteger(first))
      throw new ParticleError(
        "particle.time-unresolvable",
        `time ${upTo} is too large for emitter '${e.variantId}' with period ${period}: cycles cannot be numbered exactly`,
      );
  }
  const push = (b: Birth): void => {
    if (b.time > after && b.time <= upTo) out.push(b);
  };
  for (let k = first; k <= last; k++) {
    const base = start + k * period;
    if (base > upTo) break;
    if (count > 1 && base + period === base)
      throw new ParticleError(
        "particle.time-unresolvable",
        `the period of emitter '${e.variantId}' is below the precision of time ${base}`,
      );
    // a burst shares one instant and gate: it is taken or skipped as a whole, and its ordinals
    // are counted either way
    let slot = 0;
    for (const burst of e.bursts) {
      const first = slot;
      slot += burst.count;
      const time = base + burst.t;
      if (!(time > after && time <= upTo) || !gateAt(e, burst.t)) continue;
      for (let i = 0; i < burst.count; i++)
        out.push({
          cycle: k,
          stream: "burst",
          ordinal: first + i,
          time,
          local: burst.t,
        });
    }
    if (cycle.total === 0) continue;
    const lo = Math.max(
      1,
      Math.floor(countAt(cycle, Math.max(0, after - base))) - 1,
    );
    const hi = Math.min(
      cycle.total,
      Math.floor(countAt(cycle, Math.min(e.duration, upTo - base))) + 2,
    );
    for (let n = lo; n <= hi; n++) {
      const local = crossing(cycle, n);
      push({
        cycle: k,
        stream: "rate",
        ordinal: n,
        time: base + local,
        local,
      });
    }
  }
  return out;
}

/**
 * The end of everything an emitter instance can ever show (a conservative review bound, not a
 * forced death), or null when it repeats without bound. 0 when it emits nothing.
 */
export function emitterHorizon(
  e: ResolvedEmitter,
  start: number,
  cycle: Cycle = cycleOf(e),
): number | null {
  const emits = cycle.total > 0 || e.bursts.some((b) => b.count > 0);
  if (!emits) return 0;
  if (e.repeat.count === "infinite") return null;
  const end =
    start +
    (e.repeat.count - 1) * (e.repeat.period ?? 0) +
    e.duration +
    e.lifetime.max;
  if (!Number.isFinite(end))
    throw new ParticleError(
      "particle.unrepresentable",
      `the end of emitter '${e.variantId}' is beyond the range of a time value`,
    );
  return end;
}
