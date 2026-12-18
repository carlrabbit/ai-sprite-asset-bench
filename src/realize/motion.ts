// Pure continuous-time motion semantics (DSL semantics §§5-6): clip clocks, channel precedence,
// key interpolation and event occurrences. No host, no solver. Every function evaluates absolute
// time from the immutable definitions; nothing here reads a previous sample.

import {
  eulerMatrix,
  type Mat3,
  matQuat,
  type Quat,
  quatPower,
  type Vec3,
} from "../domain/math";
import type {
  ResolvedAnimation,
  ResolvedConstraint,
  ResolvedKey,
  ResolvedPose,
  ResolvedTrack,
  SpaceName,
} from "../domain/model";
import { EDITOR_MAX_STRING_LENGTH } from "../domain/representation";
import { matrixToEuler } from "./frames";

/**
 * Numerical policy. Time is never snapped, rounded to a grid or compared through an epsilon:
 * every comparison is exact, so distinct representable times always stay distinct, at any scale,
 * and an approximate check can never override an exact result.
 *
 * Boundaries that exist in the authored data (clip end, keys, loop seams, event times) are
 * *reconstructed in scene time* with the same expression everywhere, `start + k*D + x`, and the
 * requested scene time is compared with that representable value. The reconstruction is the one
 * place rounding enters: three periods of 0.1 s after a 0.2 s start reconstruct to the same double
 * as `0.2 + 0.1*3`, so the decimal seam is recognised; a request one ulp away is a different
 * instant. The local time itself (`t - start`, `s - k*D`) is only a value to interpolate with;
 * it never decides a boundary.
 *
 * Unavoidable ambiguity: a computed boundary is a rounded double, so two authored boundaries closer
 * than the spacing of doubles at the scene time reconstruct to the same value and cannot be told
 * apart (a clip shorter than the spacing at its start ends where it starts). When a loop's period
 * is not resolvable at the magnitude of the time (the quotient exceeds 2^50) the iteration index
 * and phase would be falsely precise; such requests are refused by `timeProblem` and the pure
 * functions throw `MotionRangeError`; they never return an invalid or non-finite value.
 */
/** Largest representable loop quotient (iteration count) treated as exact. */
/** Length of a value's JSON form, in the units of the editor's string limit. */
const jsonChars = (value: unknown): number => JSON.stringify(value).length;

export const MAX_ITERATIONS = 2 ** 50;

export class MotionRangeError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

// ---- quaternions (x, y, z, w) -------------------------------------------------------------------

export function quatMatrix(q: Quat): Mat3 {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
}

/** Shortest-path spherical interpolation between two unit quaternions. */
export function slerp(a: Quat, b: Quat, u: number): Quat {
  let [bx, by, bz, bw] = b;
  let dot = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.999999) {
    const q: [number, number, number, number] = [
      a[0] + (bx - a[0]) * u,
      a[1] + (by - a[1]) * u,
      a[2] + (bz - a[2]) * u,
      a[3] + (bw - a[3]) * u,
    ];
    const l = Math.hypot(...q);
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }
  const th = Math.acos(dot);
  const s = Math.sin(th);
  const wa = Math.sin((1 - u) * th) / s;
  const wb = Math.sin(u * th) / s;
  return [
    a[0] * wa + bx * wb,
    a[1] * wa + by * wb,
    a[2] * wa + bz * wb,
    a[3] * wa + bw * wb,
  ];
}

const eulerQuat = (e: Vec3): Quat => matQuat(eulerMatrix(e));

// ---- clip clock ---------------------------------------------------------------------------------

export interface ClipClock {
  /** `before`: the composition time precedes the clip start, so instance pose/rest applies. */
  readonly phase: "before" | "active";
  /** Clip-local time in [0, D] (loop: [0, D)); 0 while before. */
  readonly localTime: number;
  /** Zero-based loop iteration (always 0 for a non-looping clip). */
  readonly iteration: number;
  /** A non-looping clip has reached its last instant and holds the terminal pose. */
  readonly holding: boolean;
  /**
   * Position of the requested scene time relative to a clip-local boundary `x` (a key time): the
   * sign of `t - (start + k*D + x)` compared exactly (see the numerical policy).
   */
  readonly compare: (x: number) => number;
}

/** Canonical scene time of the start of loop iteration `k` (the one expression every seam uses). */
const seamTime = (start: number, k: number, D: number): number => start + k * D;
/**
 * Scene time of clip-local boundary `x` in iteration `k`. The end of an iteration (`x === D`) is
 * the seam of the next one, so an end event and a start event share one timestamp.
 */
const boundaryTime = (
  start: number,
  k: number,
  D: number,
  x: number,
): number => (x === D ? seamTime(start, k + 1, D) : seamTime(start, k, D) + x);

/** Why a looping clip cannot be evaluated at `t` (unresolvable iteration), or null. */
export function loopProblem(
  clip: { readonly duration: number; readonly loop: boolean },
  start: number,
  t: number,
): string | null {
  if (!clip.loop || t < start) return null;
  const q = (t - start) / clip.duration;
  if (!Number.isFinite(q) || q > MAX_ITERATIONS)
    return `time ${t} is ${Number.isFinite(q) ? "more than 2^50" : "an unrepresentable number of"} loop periods (period ${clip.duration} s) after the clip start ${start}: the loop phase cannot be resolved at this magnitude`;
  return null;
}

/**
 * Clip-local time for a composition time. A looping clip wraps to [0, D), a non-looping clip
 * clamps to [0, D] with an exact terminal endpoint; before the start only the instance pose
 * applies. The start, the clip end and the loop seams are recognised by comparing `t` with the
 * reconstructed scene-time boundary exactly (see the numerical policy), never with a window.
 */
export function clipClock(
  clip: { readonly duration: number; readonly loop: boolean },
  start: number,
  t: number,
): ClipClock {
  if (t < start)
    return {
      phase: "before",
      localTime: 0,
      iteration: 0,
      holding: false,
      compare: () => -1,
    };
  const D = clip.duration;
  const s = t - start;
  const compareAt = (k: number) => (x: number) => {
    const b = boundaryTime(start, k, D, x);
    return t < b ? -1 : t > b ? 1 : 0;
  };
  if (clip.loop) {
    const problem = loopProblem(clip, start, t);
    if (problem)
      throw new MotionRangeError("motion.time-unresolvable", problem);
    // The iteration is the one whose reconstructed scene-time interval [seam(k), seam(k+1))
    // contains t; the quotient is only the starting estimate (it can be off by one near a seam).
    let k = Math.floor(s / D);
    // A rounded estimate is off by at most a step or two; more means the reconstructed seams of
    // this magnitude cannot separate the iterations (the period is below the spacing of doubles).
    let steps = 0;
    const unresolved = () =>
      new MotionRangeError(
        "motion.time-unresolvable",
        `time ${t} cannot be placed in a loop iteration: the ${D} s period is below the spacing of representable scene times near the clip start ${start}`,
      );
    while (t < seamTime(start, k, D)) {
      k -= 1;
      if (++steps > 4) throw unresolved();
    }
    while (t >= seamTime(start, k + 1, D)) {
      k += 1;
      if (++steps > 4) throw unresolved();
    }
    const local =
      t === seamTime(start, k, D) ? 0 : Math.min(Math.max(s - k * D, 0), D);
    return {
      phase: "active",
      localTime: local,
      iteration: k,
      holding: false,
      compare: compareAt(k),
    };
  }
  const end = t >= start + D;
  return {
    phase: "active",
    localTime: end ? D : s,
    iteration: 0,
    holding: end,
    compare: compareAt(0),
  };
}

// ---- track sampling -----------------------------------------------------------------------------

/** The keys around a sample: `b` is null when one key value applies exactly (hold, key, step). */
function segmentAt(
  track: ResolvedTrack,
  tau: number,
  compare: (x: number) => number,
): { a: ResolvedKey; b: ResolvedKey | null; u: number } {
  const keys = track.keys as readonly ResolvedKey[];
  const first = keys[0] as ResolvedKey;
  const last = keys[keys.length - 1] as ResolvedKey;
  if (compare(first.time) <= 0) return { a: first, b: null, u: 0 };
  if (compare(last.time) >= 0) return { a: last, b: null, u: 0 };
  let a = first;
  let b = last;
  for (let i = 0; i < keys.length - 1; i++) {
    const ka = keys[i] as ResolvedKey;
    const kb = keys[i + 1] as ResolvedKey;
    const c = compare(kb.time);
    if (c < 0) {
      a = ka;
      b = kb;
      break;
    }
    if (c === 0) return { a: kb, b: null, u: 0 }; // on a key (step is exact here)
  }
  if (track.interpolation === "step") return { a, b: null, u: 0 };
  return { a, b, u: (tau - a.time) / (b.time - a.time) };
}

/** Shortest quaternion path between two Euler rotations. */
const slerpEuler = (a: Vec3, b: Vec3, u: number): Quat =>
  slerp(eulerQuat(a), eulerQuat(b), u);

/**
 * Key value of a track at clip-local time `tau`: first/last hold, step exact at the key time.
 * `compare(x)` orders the sample relative to the key time `x` (default: exact `tau` against `x`;
 * the clip clock supplies the reconstructed scene-time comparison, see the numerical policy).
 * A rotate track with a `fraction` yields that power of the interpolated rotation.
 */
export function sampleTrack(
  track: ResolvedTrack,
  tau: number,
  compare: (x: number) => number = (x) => Math.sign(tau - x),
): Vec3 {
  const { a, b, u } = segmentAt(track, tau, compare);
  if (track.property === "rotate") {
    if (track.fraction !== undefined) {
      const q = b ? slerpEuler(a.value, b.value, u) : eulerQuat(a.value);
      return matrixToEuler(quatMatrix(quatPower(q, track.fraction)));
    }
    return b
      ? matrixToEuler(quatMatrix(slerpEuler(a.value, b.value, u)))
      : a.value;
  }
  if (!b) return a.value;
  return [
    a.value[0] + (b.value[0] - a.value[0]) * u,
    a.value[1] + (b.value[1] - a.value[1]) * u,
    a.value[2] + (b.value[2] - a.value[2]) * u,
  ];
}

/** Orientation channel of an oriented target track, sampled with the position's timing. */
export function sampleOrientation(
  track: ResolvedTrack,
  tau: number,
  compare: (x: number) => number = (x) => Math.sign(tau - x),
): Vec3 | undefined {
  const { a, b, u } = segmentAt(track, tau, compare);
  if (a.orientation === undefined) return undefined;
  if (!b) return a.orientation;
  return matrixToEuler(
    quatMatrix(slerpEuler(a.orientation, b.orientation as Vec3, u)),
  );
}

// ---- channels -----------------------------------------------------------------------------------

export interface TargetChannel {
  readonly space: SpaceName;
  readonly position: Vec3;
  readonly orientation?: Vec3;
  readonly anchor?: string;
  /** Where the winning value came from (diagnostics, metadata). */
  readonly source: "pose" | "base" | "track";
}

/** Pose-shaped data the planner consumes (a resolved pose or one sampled at a time). */
export interface PoseData {
  readonly rotations: readonly { bone: string; value: Vec3 }[];
  readonly translations: readonly { bone: string; value: Vec3 }[];
  readonly targets: readonly {
    chain: string;
    space: SpaceName;
    position: Vec3;
    orientation?: Vec3;
    anchor?: string;
    source?: "pose" | "base" | "track";
  }[];
}

export interface ClipInput {
  readonly animation: ResolvedAnimation;
  /** The clip's base pose (already resolved), or null. */
  readonly basePose: ResolvedPose | null;
  readonly start: number;
}

export interface InstanceSample {
  readonly pose: PoseData;
  readonly clock: ClipClock | null;
}

/**
 * Channel precedence per bone property / chain target: track > clip base pose > instance pose >
 * rest (rest = absent). Replacement, never blending. Before the clip starts only the instance
 * pose applies. Declaration order of channels is the sorted bone/chain name order of the sources
 * so the result never depends on map iteration accidents.
 */
export function sampleInstance(
  instancePose: ResolvedPose | null,
  clip: ClipInput | null,
  t: number,
): InstanceSample {
  const rotations = new Map<string, Vec3>();
  const translations = new Map<string, Vec3>();
  const targets = new Map<string, TargetChannel>();
  const lay = (p: ResolvedPose | null, source: "pose" | "base"): void => {
    if (!p) return;
    for (const r of p.rotations) rotations.set(r.bone, r.value);
    for (const r of p.translations) translations.set(r.bone, r.value);
    // a target is atomic: the whole value (space, position, orientation, anchor) is replaced
    for (const r of p.targets)
      targets.set(r.chain, {
        space: r.space,
        position: r.position,
        ...(r.orientation !== undefined ? { orientation: r.orientation } : {}),
        ...(r.anchor !== undefined ? { anchor: r.anchor } : {}),
        source,
      });
  };
  lay(instancePose, "pose");
  if (!clip)
    return { pose: toPoseData(rotations, translations, targets), clock: null };
  const clock = clipClock(clip.animation, clip.start, t);
  if (clock.phase === "before")
    return { pose: toPoseData(rotations, translations, targets), clock };
  lay(clip.basePose, "base");
  for (const tr of clip.animation.tracks) {
    const v = sampleTrack(tr, clock.localTime, clock.compare);
    const orientation =
      tr.property === "target"
        ? sampleOrientation(tr, clock.localTime, clock.compare)
        : undefined;
    if (tr.property === "rotate") rotations.set(tr.target, v);
    else if (tr.property === "translate") translations.set(tr.target, v);
    else
      targets.set(tr.target, {
        space: tr.space as SpaceName,
        position: v,
        ...(orientation !== undefined ? { orientation } : {}),
        ...(tr.anchor !== undefined ? { anchor: tr.anchor } : {}),
        source: "track",
      });
  }
  return { pose: toPoseData(rotations, translations, targets), clock };
}

function toPoseData(
  rotations: Map<string, Vec3>,
  translations: Map<string, Vec3>,
  targets: Map<string, TargetChannel>,
): PoseData {
  return {
    rotations: [...rotations].map(([bone, value]) => ({ bone, value })),
    translations: [...translations].map(([bone, value]) => ({ bone, value })),
    targets: [...targets].map(([chain, v]) => ({
      chain,
      space: v.space,
      position: v.position,
      ...(v.orientation !== undefined ? { orientation: v.orientation } : {}),
      ...(v.anchor !== undefined ? { anchor: v.anchor } : {}),
      source: v.source,
    })),
  };
}

// ---- constraints --------------------------------------------------------------------------------

/** Indexes of the constraints active at `t` (inclusive interval), declaration order. */
export function activeConstraints(
  constraints: readonly ResolvedConstraint[],
  t: number,
): number[] {
  const out: number[] = [];
  constraints.forEach((c, i) => {
    if (c.start <= t && t <= c.end) out.push(i);
  });
  return out;
}

// ---- time domain --------------------------------------------------------------------------------

export interface TimeDomain {
  readonly kind: "asset" | "composition";
  /** Standalone: the clip duration; composition: the composition duration. */
  readonly duration: number;
  /** Composition times are limited to [0, duration]; a standalone clip accepts any finite time >= 0. */
  readonly bounded: boolean;
  /** Looping clips whose phase must stay resolvable at the requested time. */
  readonly loops?: readonly {
    readonly duration: number;
    readonly start: number;
  }[];
}

/** `null` when the time is valid, otherwise why not. The end of a composition is valid exactly. */
export function timeProblem(domain: TimeDomain, t: unknown): string | null {
  if (typeof t !== "number" || !Number.isFinite(t))
    return `time must be a finite number of seconds (got ${String(t)})`;
  if (t < 0) return `time must not be negative (got ${t})`;
  if (domain.bounded && t > domain.duration)
    return `time ${t} is beyond the composition duration ${domain.duration} (valid: 0..${domain.duration})`;
  for (const l of domain.loops ?? []) {
    const problem = loopProblem(
      { duration: l.duration, loop: true },
      l.start,
      t,
    );
    if (problem) return problem;
  }
  return null;
}

// ---- events -------------------------------------------------------------------------------------

export interface EventOccurrence {
  /** Composition seconds (standalone: clip seconds). */
  readonly time: number;
  readonly instance: string;
  readonly animation: string;
  readonly name: string;
  readonly payload: string | null;
  /** Zero-based loop iteration the occurrence belongs to. */
  readonly iteration: number;
  /** Index into the animation's declaration-ordered event list. */
  readonly declaration: number;
}

/**
 * Occurrences of one clip's events inside the closed composition interval [from, to] (an
 * occurrence exactly at an endpoint is included). Pure and independent of seek history.
 *
 * The iteration range is computed arithmetically from the interval, never by walking the history,
 * and is validated before anything is enumerated: an unresolvable range or one with more than
 * `capacity` occurrences throws `MotionRangeError` (a clip without events never iterates).
 *
 * Ordering within a clip: time, then loop iteration, then declaration order, so distinct
 * declarations at one instant keep their authored order. For a looping clip an event at
 * exactly D that matches (name and payload, one to one in declaration order) an event at 0 is the
 * same boundary occurrence: it is represented once, by the next iteration's time-0 event, and
 * never emitted twice. Unmatched events at D and every other declaration keep their own
 * occurrence. A non-looping clip emits an event at D once, at its end.
 */
export function eventOccurrences(
  instance: string,
  animation: ResolvedAnimation,
  start: number,
  from: number,
  to: number,
  maxChars = EDITOR_MAX_STRING_LENGTH,
): EventOccurrence[] {
  const D = animation.duration;
  const list = animation.events;
  if (list.length === 0 || to < from) return [];
  const dropped = new Set<number>();
  if (animation.loop) {
    const zeros = list.map((e, i) => ({ e, i })).filter((x) => x.e.time === 0);
    const used = new Set<number>();
    list.forEach((e, i) => {
      if (e.time !== D) return;
      const match = zeros.find(
        (z) =>
          !used.has(z.i) && z.e.name === e.name && z.e.payload === e.payload,
      );
      if (match) {
        used.add(match.i);
        dropped.add(i);
      }
    });
  }
  let first = 0;
  let last = 0;
  if (animation.loop) {
    // k such that start + k*D + e in [from, to] for some e in [0, D].
    const lo = (from - start) / D - 1;
    const hi = (to - start) / D;
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi > MAX_ITERATIONS)
      throw new MotionRangeError(
        "motion.events-unresolvable",
        `the event interval [${from}, ${to}] is more than 2^50 loop periods (${D} s) after the clip start ${start}: occurrence times cannot be resolved at this magnitude; request an interval nearer the start`,
      );
    first = Math.max(0, Math.floor(lo) - 1);
    last = Math.floor(hi) + 1;
  }
  // Authored names and payloads have no length bound, so the count alone does not bound the bytes
  // the occurrences serialize to. Estimate them (exact JSON length of the strings, a fixed allowance for
  // the numeric fields) before anything is allocated.
  const fixed = 128 + jsonChars(instance) + jsonChars(animation.id);
  let perPeriod = 0;
  list.forEach((e, i) => {
    if (!dropped.has(i))
      perPeriod += fixed + jsonChars(e.name) + jsonChars(e.payload);
  });
  const estimate = (last - first + 1) * perPeriod;
  if (estimate > maxChars)
    throw new MotionRangeError(
      "motion.events-too-many",
      `the event interval [${from}, ${to}] of '${animation.id}' would serialize to about ${estimate} characters of occurrences, more than the remaining ${Math.max(0, maxChars)} of one response; request a narrower interval`,
    );
  const out: EventOccurrence[] = [];
  for (let k = first; k <= last; k++) {
    list.forEach((e, i) => {
      if (dropped.has(i)) return;
      const time = boundaryTime(start, k, D, e.time);
      if (time < from || time > to) return; // closed interval, exact (reconstructed time)
      out.push({
        time,
        instance,
        animation: animation.id,
        name: e.name,
        payload: e.payload,
        iteration: k,
        declaration: i,
      });
    });
  }
  return out.sort(
    (a, b) =>
      a.time - b.time ||
      a.iteration - b.iteration ||
      a.declaration - b.declaration,
  );
}

/**
 * Event occurrences of every clip of a scene in [from, to], in one deterministic order: time,
 * then the instance's declaration order, then loop iteration, then declaration order within the
 * clip. Seeking or rendering never "executes" events; this is the whole definition.
 */
export function sceneEvents(
  clips: readonly {
    readonly instance: string;
    readonly animation: ResolvedAnimation;
    readonly start: number;
  }[],
  from: number,
  to: number,
  maxChars = EDITOR_MAX_STRING_LENGTH,
): EventOccurrence[] {
  const rank = new Map(clips.map((c, i) => [c.instance, i]));
  const all: EventOccurrence[] = [];
  let bytes = 0;
  for (const c of clips) {
    const got = eventOccurrences(
      c.instance,
      c.animation,
      c.start,
      from,
      to,
      maxChars - bytes,
    );
    for (const o of got)
      bytes +=
        128 +
        jsonChars(o.instance) +
        jsonChars(o.animation) +
        jsonChars(o.name) +
        jsonChars(o.payload);
    all.push(...got);
  }
  return all.sort(
    (a, b) =>
      a.time - b.time ||
      (rank.get(a.instance) as number) - (rank.get(b.instance) as number) ||
      a.iteration - b.iteration ||
      a.declaration - b.declaration,
  );
}
