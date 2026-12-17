// Small motion-authoring vocabulary: ordinary TypeScript that generates the same explicit keys a
// source could write by hand. Time is in seconds, distances in meters, angles in degrees. Which
// joint moves how much is the source's choice; nothing here knows an anatomy.

import { eulerMatrix, matQuat } from "../domain/math";
import { compose, frameOf, invert, matrixToEuler } from "../realize/frames";
import { quatMatrix, slerp } from "../realize/motion";
import type { KeyInput, PoseKeyInput, Vec3 } from "./values";

const DEG = 180 / Math.PI;

/** Fraction of a cycle in [0, 1). */
export const cyclePhase = (p: number): number => ((p % 1) + 1) % 1;

/** Smoothstep easing of [0, 1]: zero slope at both ends; clamped outside. */
export const smoothstep = (u: number): number => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
};

const round = (v: number): number => Math.round(v * 1e9) / 1e9 || 0;
const tidy = (v: Vec3): [number, number, number] => [
  round(v[0]),
  round(v[1]),
  round(v[2]),
];

/** Sorted distinct values; values closer than a nanosecond are one. */
function distinct(values: readonly number[]): number[] {
  const out: number[] = [];
  for (const v of values.map(round).sort((a, b) => a - b))
    if (out.length === 0 || v - (out[out.length - 1] as number) > 1e-9)
      out.push(v);
  return out;
}

export interface Sampling {
  /** Regular intervals over the duration (at least 1). */
  readonly samples: number;
  /** Extra cycle phases that must be keys, e.g. contact transitions and extrema. */
  readonly breakpoints?: readonly number[];
}

/**
 * Keys of a periodic motion: `value` receives the cycle phase in [0, 1). Keys lie at the regular
 * samples and the breakpoints; the terminal key at `duration` repeats the first value exactly, so
 * the loop seam closes.
 */
export function periodicKeys(
  duration: number,
  sampling: Sampling,
  value: (phase: number) => Vec3,
): KeyInput[] {
  const n = sampling.samples;
  if (!(Number.isInteger(n) && n >= 1))
    throw new Error("periodicKeys needs a positive integer sample count");
  const phases = distinct([
    ...Array.from({ length: n }, (_, i) => i / n),
    ...(sampling.breakpoints ?? []).map(cyclePhase),
  ]).filter((p) => p < 1 - 1e-9);
  const keys = phases.map(
    (p): KeyInput => [round(p * duration), tidy(value(p))],
  );
  return [...keys, [duration, tidy(value(0))]];
}

/**
 * Keys along timed waypoints with smoothstep easing inside every segment, sampled at
 * `perSegment` intervals (the evaluator interpolates linearly between keys).
 */
export function easedKeys(
  waypoints: readonly KeyInput[],
  perSegment = 6,
): KeyInput[] {
  if (waypoints.length < 2) return waypoints.map(([t, v]) => [t, tidy(v)]);
  const out: KeyInput[] = [];
  for (let i = 1; i < waypoints.length; i++) {
    const [t0, a] = waypoints[i - 1] as KeyInput;
    const [t1, b] = waypoints[i] as KeyInput;
    if (!(t1 > t0))
      throw new Error("easedKeys needs strictly increasing times");
    const same = a.every((x, k) => x === b[k]);
    const steps = same ? 1 : Math.max(1, perSegment);
    for (let s = i === 1 ? 0 : 1; s <= steps; s++) {
      const u = smoothstep(s / steps);
      out.push([
        s === steps ? t1 : round(t0 + ((t1 - t0) * s) / steps),
        tidy([
          a[0] + (b[0] - a[0]) * u,
          a[1] + (b[1] - a[1]) * u,
          a[2] + (b[2] - a[2]) * u,
        ]),
      ]);
    }
  }
  return out;
}

/**
 * `easedKeys` for full-transform waypoints: smoothstep timing inside every segment, linear
 * position and shortest quaternion path between the waypoint rotations.
 */
export function easedPoseKeys(
  waypoints: readonly PoseKeyInput[],
  perSegment = 6,
): PoseKeyInput[] {
  const first = waypoints[0];
  if (!first) return [];
  const out: PoseKeyInput[] = [[first[0], tidy(first[1]), tidy(first[2])]];
  for (let i = 1; i < waypoints.length; i++) {
    const [t0, a, qa] = waypoints[i - 1] as PoseKeyInput;
    const [t1, b, qb] = waypoints[i] as PoseKeyInput;
    if (!(t1 > t0))
      throw new Error("easedPoseKeys needs strictly increasing times");
    const from = matQuat(eulerMatrix(qa));
    const to = matQuat(eulerMatrix(qb));
    const same =
      a.every((x, k) => x === b[k]) && qa.every((x, k) => x === qb[k]);
    const steps = same ? 1 : Math.max(1, perSegment);
    for (let s = 1; s <= steps; s++) {
      const u = smoothstep(s / steps);
      out.push([
        s === steps ? t1 : round(t0 + ((t1 - t0) * s) / steps),
        tidy([
          a[0] + (b[0] - a[0]) * u,
          a[1] + (b[1] - a[1]) * u,
          a[2] + (b[2] - a[2]) * u,
        ]),
        s === steps
          ? tidy(qb)
          : tidy(matrixToEuler(quatMatrix(slerp(from, to, u)))),
      ]);
    }
  }
  return out;
}

/** A rigid pose: position (m) and Euler degrees (fixed X, Y, Z), in some parent space. */
export interface Pose {
  readonly position: Vec3;
  readonly rotation: Vec3;
}

/** `child`, expressed in `parent`'s frame, expressed in `parent`'s space. */
export function composePose(parent: Pose, child: Pose): Pose {
  const f = compose(
    frameOf(parent.position, parent.rotation),
    frameOf(child.position, child.rotation),
  );
  return { position: tidy(f.t), rotation: tidy(matrixToEuler(f.r)) };
}

export function invertPose(pose: Pose): Pose {
  const f = invert(frameOf(pose.position, pose.rotation));
  return { position: tidy(f.t), rotation: tidy(matrixToEuler(f.r)) };
}

export interface Step {
  /** Fraction of the cycle the foot is on the ground. */
  readonly duty: number;
  /** Half the fore-aft stroke, meters. */
  readonly halfStroke: number;
  /** Peak swing clearance, meters. */
  readonly lift: number;
}

/**
 * Foot offset [dy, dz] from its neutral position at a foot phase. Stance (phase below `duty`)
 * stays on the ground and travels backward at constant speed; swing returns forward along a cubic
 * that matches the stance velocity at both ends, lifted by `lift * sin^2`.
 */
export function stepOffset(phase: number, step: Step): [number, number] {
  const { duty, halfStroke: a, lift } = step;
  const f = cyclePhase(phase);
  if (f < duty) return [0, a - (2 * a * f) / duty];
  const u = (f - duty) / (1 - duty);
  const u2 = u * u;
  const u3 = u2 * u;
  const tangent = (-2 * a * (1 - duty)) / duty;
  return [
    lift * Math.sin(Math.PI * u) ** 2,
    -a * (2 * u3 - 3 * u2 + 1) +
      tangent * (u3 - 2 * u2 + u) +
      a * (-2 * u3 + 3 * u2) +
      tangent * (u3 - u2),
  ];
}

/** Speed a locomoting actor would need for its planted feet to stay still, m/s. */
export const nominalSpeed = (step: Step, duration: number): number =>
  (2 * step.halfStroke) / (step.duty * duration);

/**
 * Cycle phases at which a foot with this phase offset lifts, lands and reaches mid stance or mid
 * swing: the breakpoints its target keys should include.
 */
export const stepBreakpoints = (duty: number, offset = 0): number[] =>
  [0, duty / 2, duty, (duty + 1) / 2].map((p) => cyclePhase(p - offset));

export type YZ = readonly [y: number, z: number];

/**
 * Middle joint of a two-segment limb in the sagittal (YZ) plane, bending toward `bend` * +Z. An
 * end farther than the segments reach is answered with the straight limb toward it.
 */
export function twoBoneJoint(
  root: YZ,
  end: YZ,
  upper: number,
  lower: number,
  bend: 1 | -1 = 1,
): YZ {
  const dy = end[0] - root[0];
  const dz = end[1] - root[1];
  const d = Math.hypot(dy, dz);
  if (!(d > 0)) throw new Error("twoBoneJoint needs distinct root and end");
  const uy = dy / d;
  const uz = dz / d;
  const a = Math.min(upper, (upper * upper - lower * lower + d * d) / (2 * d));
  const b = Math.sqrt(Math.max(0, upper * upper - a * a));
  // the perpendicular whose Z has the requested sign (for a mostly vertical limb)
  const flip = (-uy >= 0 ? 1 : -1) * bend;
  return [root[0] + a * uy + b * flip * uz, root[1] + a * uz - b * flip * uy];
}

/**
 * Rotation about +X (degrees) that turns the rest direction of a segment into its direction from
 * `from` to `to` in the YZ plane.
 */
export function pitchBetween(rest: YZ, from: YZ, to: YZ): number {
  const angle = (y: number, z: number): number => Math.atan2(-z, -y);
  const a = angle(to[0] - from[0], to[1] - from[1]) - angle(rest[0], rest[1]);
  return round(Math.atan2(Math.sin(a), Math.cos(a)) * DEG);
}
