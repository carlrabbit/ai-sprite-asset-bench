// Pure continuous-time motion semantics (DSL semantics §§5-6): clip clocks, channel precedence,
// key interpolation and event occurrences. No host, no solver. Every function evaluates absolute
// time from the immutable definitions; nothing here reads a previous sample.

import {
  eulerMatrix,
  type Mat3,
  matQuat,
  type Quat,
  type Vec3,
} from "../dsl/math";
import type {
  ResolvedAnimation,
  ResolvedConstraint,
  ResolvedKey,
  ResolvedPose,
  ResolvedTrack,
  SpaceName,
} from "../dsl/model";
import { matrixToEuler } from "./frames";

/**
 * Numerical policy. Authored times (keys, starts, durations, constraint and request times) are
 * compared exactly: there is no absolute snap window, frame grid or minimum time resolution, so
 * distinct representable times always stay distinct, at any scale.
 *
 * Only *computed* quantities carry arithmetic error: a clip-local time `t - start`, a loop phase
 * `s - k*D`, an occurrence time `start + k*D + e`. For these the comparison slack is the rounding
 * error of the operation itself, `ROUNDING * EPSILON * (magnitude of the operands)`, which scales
 * with the numbers involved (about 1e-16 s near 0.5 s, 1e-11 s near 1e5 s) and vanishes as the
 * operands shrink. A computed value within that slack of an intended boundary is the boundary
 * (so `0.5 - 0.2` is the key authored at 0.3 and three periods of 0.1 after a 0.2 s start are a
 * seam); a value farther away is a genuinely different instant.
 *
 * Unavoidable limit: when a loop's period is not resolvable at the magnitude of the time (the
 * quotient exceeds 2^50, i.e. the time's own spacing approaches the period) the iteration index and
 * phase would be falsely precise. Such requests are refused by `timeProblem` and the pure
 * functions throw `MotionRangeError`; they never return an invalid or non-finite value.
 */
const ROUNDING = 8;
/** Largest representable loop quotient (iteration count) treated as exact. */
export const MAX_ITERATIONS = 2 ** 50;
const slackOf = (...magnitudes: number[]): number =>
  ROUNDING * Number.EPSILON * Math.max(...magnitudes.map(Math.abs));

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
  /** Rounding slack of the computed local time (see the numerical policy); 0 for exact values. */
  readonly slack: number;
}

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
 * applies. `t < start` is an exact comparison; the loop seam and the clip end are recognised
 * within the rounding slack of the computed difference only (see the numerical policy).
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
      slack: 0,
    };
  const D = clip.duration;
  const s = t - start;
  const slack = slackOf(t, start);
  if (clip.loop) {
    const problem = loopProblem(clip, start, t);
    if (problem)
      throw new MotionRangeError("motion.time-unresolvable", problem);
    let k = Math.floor(s / D);
    let local = s - k * D;
    const seam = slackOf(s, k * D);
    if (local < 0) {
      k -= 1;
      local += D;
    }
    if (local >= D - seam) {
      k += 1;
      local = 0;
    } else if (local <= seam) local = 0;
    return {
      phase: "active",
      localTime: Math.max(local, 0),
      iteration: k,
      holding: false,
      slack: Math.max(slack, seam),
    };
  }
  const end = s >= D - slack;
  return {
    phase: "active",
    localTime: end ? D : s,
    iteration: 0,
    holding: end,
    slack,
  };
}

// ---- track sampling -----------------------------------------------------------------------------

/**
 * Key value of a track at clip-local time `tau`: first/last hold, step exact at the key time.
 * `slack` is the rounding slack of a *computed* `tau` (from the clock); authored times compared
 * with an exact `tau` use 0.
 */
export function sampleTrack(
  track: ResolvedTrack,
  tau: number,
  slack = 0,
): Vec3 {
  const keys = track.keys as readonly ResolvedKey[];
  const first = keys[0] as ResolvedKey;
  const last = keys[keys.length - 1] as ResolvedKey;
  if (tau <= first.time + slack) return first.value;
  if (tau >= last.time - slack) return last.value;
  let a = first;
  let b = last;
  for (let i = 0; i < keys.length - 1; i++) {
    const ka = keys[i] as ResolvedKey;
    const kb = keys[i + 1] as ResolvedKey;
    if (tau < kb.time - slack) {
      a = ka;
      b = kb;
      break;
    }
    if (tau <= kb.time + slack) return kb.value; // on a key (step is exact here)
  }
  if (track.interpolation === "step") return a.value;
  const u = (tau - a.time) / (b.time - a.time);
  if (track.property === "rotate") {
    const q = slerp(eulerQuat(a.value), eulerQuat(b.value), u);
    return matrixToEuler(quatMatrix(q));
  }
  return [
    a.value[0] + (b.value[0] - a.value[0]) * u,
    a.value[1] + (b.value[1] - a.value[1]) * u,
    a.value[2] + (b.value[2] - a.value[2]) * u,
  ];
}

// ---- channels -----------------------------------------------------------------------------------

export interface TargetChannel {
  readonly space: SpaceName;
  readonly position: Vec3;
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
    for (const r of p.targets)
      targets.set(r.chain, { space: r.space, position: r.position, source });
  };
  lay(instancePose, "pose");
  if (!clip)
    return { pose: toPoseData(rotations, translations, targets), clock: null };
  const clock = clipClock(clip.animation, clip.start, t);
  if (clock.phase === "before")
    return { pose: toPoseData(rotations, translations, targets), clock };
  lay(clip.basePose, "base");
  for (const tr of clip.animation.tracks) {
    const v = sampleTrack(tr, clock.localTime, clock.slack);
    if (tr.property === "rotate") rotations.set(tr.target, v);
    else if (tr.property === "translate") translations.set(tr.target, v);
    else
      targets.set(tr.target, {
        space: tr.space as SpaceName,
        position: v,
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
 * Largest number of occurrences one request may return: every occurrence is bounded by 1 KiB of
 * the bridge's 128 MiB frame budget (name, payload, instance and animation ids included for any
 * realistic authored text). A larger interval is refused with a request to narrow it; nothing is
 * truncated.
 */
export const MAX_EVENT_OCCURRENCES = 128 * 1024;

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
  capacity = MAX_EVENT_OCCURRENCES,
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
  const perIteration = list.length - dropped.size;
  const count = (last - first + 1) * perIteration;
  if (count > capacity)
    throw new MotionRangeError(
      "motion.events-too-many",
      `the event interval [${from}, ${to}] of '${animation.id}' can hold up to ${count} occurrences, more than the ${capacity} one response can carry; request a narrower interval`,
    );
  const out: EventOccurrence[] = [];
  for (let k = first; k <= last; k++) {
    list.forEach((e, i) => {
      if (dropped.has(i)) return;
      const time = start + k * D + e.time;
      const slack = slackOf(time, start, k * D);
      if (time < from - slack || time > to + slack) return;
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
  capacity = MAX_EVENT_OCCURRENCES,
): EventOccurrence[] {
  const rank = new Map(clips.map((c, i) => [c.instance, i]));
  const all: EventOccurrence[] = [];
  for (const c of clips) {
    all.push(
      ...eventOccurrences(
        c.instance,
        c.animation,
        c.start,
        from,
        to,
        capacity - all.length,
      ),
    );
  }
  return all.sort(
    (a, b) =>
      a.time - b.time ||
      (rank.get(a.instance) as number) - (rank.get(b.instance) as number) ||
      a.iteration - b.iteration ||
      a.declaration - b.declaration,
  );
}
