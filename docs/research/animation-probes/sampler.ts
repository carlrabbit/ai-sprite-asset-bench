// M0005 Step 1 research prototype (disposable, NOT product code): a host-independent DSL-time
// channel sampler for the candidate "B" / "C" architectures. It follows docs/specs/dsl-semantics.md
// §§5-6 and reuses the repository's pure math. Nothing here is imported by src/.
//
// It samples *definitions* (poses, tracks, clip clocks) into ordinary resolved poses, so the
// existing static planner (`planRealization`) and the existing native FK/IK path (`repose`) can
// evaluate them unchanged. It never reads the previous sample.

import type {
  ResolvedAnimation,
  ResolvedKey,
  ResolvedPose,
  ResolvedTrack,
  SpaceName,
} from "../../../src/dsl";
import {
  eulerMatrix,
  type Mat3,
  matQuat,
  type Quat,
  type Vec3,
} from "../../../src/dsl/math";
import { matrixToEuler } from "../../../src/realize/frames";

// ---- quaternion helpers (x, y, z, w) ------------------------------------------------------------

export function quatMat(q: Quat): Mat3 {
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

/** Shortest-path spherical interpolation. */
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
  /** `before`: composition time precedes the clip start (instance pose/rest applies). */
  readonly phase: "before" | "active";
  /** Clip-local time in [0, D]; meaningful when active. */
  readonly tau: number;
}

/** Loop wraps to [0, D); nonloop clamps to [0, D] with an exact terminal endpoint. */
export function clipClock(
  anim: Pick<ResolvedAnimation, "duration" | "loop">,
  start: number,
  t: number,
): ClipClock {
  const s = t - start;
  if (s < 0) return { phase: "before", tau: 0 };
  const D = anim.duration;
  if (anim.loop) return { phase: "active", tau: s - D * Math.floor(s / D) };
  return { phase: "active", tau: Math.min(s, D) };
}

// ---- track sampling -----------------------------------------------------------------------------

function bracket(keys: readonly ResolvedKey[], tau: number) {
  const first = keys[0] as ResolvedKey;
  const last = keys[keys.length - 1] as ResolvedKey;
  if (tau <= first.time) return { a: first, b: first, u: 0 };
  if (tau >= last.time) return { a: last, b: last, u: 0 };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i] as ResolvedKey;
    const b = keys[i + 1] as ResolvedKey;
    if (tau >= a.time && tau <= b.time)
      return { a, b, u: (tau - a.time) / (b.time - a.time) };
  }
  return { a: last, b: last, u: 0 };
}

/** Sample one track at a clip-local time: componentwise linear, shortest-path slerp for rotation, step holds previous. */
export function sampleTrack(track: ResolvedTrack, tau: number): Vec3 {
  const { a, b, u } = bracket(track.keys, tau);
  if (a === b || u === 0) return a.value;
  if (track.interpolation === "step") {
    // Hold the previous key's value until the next key's own time, where the next value applies.
    return tau >= b.time ? b.value : a.value;
  }
  if (track.property === "rotate") {
    const q = slerp(eulerQuat(a.value), eulerQuat(b.value), u);
    return matrixToEuler(quatMat(q));
  }
  return [
    a.value[0] + (b.value[0] - a.value[0]) * u,
    a.value[1] + (b.value[1] - a.value[1]) * u,
    a.value[2] + (b.value[2] - a.value[2]) * u,
  ];
}

// ---- instance sampling --------------------------------------------------------------------------

export interface SampledTarget {
  readonly space: SpaceName;
  readonly position: Vec3;
}
export interface InstanceSample {
  readonly rotate: Map<string, Vec3>;
  readonly translate: Map<string, Vec3>;
  readonly target: Map<string, SampledTarget>;
  readonly phase: "none" | "before" | "active";
  readonly tau: number | null;
}

/**
 * Channel precedence (spec §5): track > animation base pose > instance pose > rest, per channel
 * (bone property or chain target). Before clip start only the instance pose applies.
 */
export function sampleInstance(
  instancePose: ResolvedPose | null,
  clip: {
    anim: ResolvedAnimation;
    basePose: ResolvedPose | null;
    start: number;
  } | null,
  t: number,
): InstanceSample {
  const rotate = new Map<string, Vec3>();
  const translate = new Map<string, Vec3>();
  const target = new Map<string, SampledTarget>();
  const lay = (p: ResolvedPose | null) => {
    if (!p) return;
    for (const r of p.rotations) rotate.set(r.bone, r.value);
    for (const r of p.translations) translate.set(r.bone, r.value);
    for (const r of p.targets)
      target.set(r.chain, { space: r.space, position: r.position });
  };
  lay(instancePose);
  if (!clip) return { rotate, translate, target, phase: "none", tau: null };
  const clock = clipClock(clip.anim, clip.start, t);
  if (clock.phase === "before")
    return { rotate, translate, target, phase: "before", tau: null };
  lay(clip.basePose); // base pose replaces the instance pose channel by channel
  for (const tr of clip.anim.tracks) {
    const v = sampleTrack(tr, clock.tau);
    if (tr.property === "rotate") rotate.set(tr.target, v);
    else if (tr.property === "translate") translate.set(tr.target, v);
    else
      target.set(tr.target, {
        space: tr.space as SpaceName,
        position: v,
      });
  }
  return { rotate, translate, target, phase: "active", tau: clock.tau };
}

/** A resolved-pose-shaped object the existing planner accepts. */
export function toPose(
  id: string,
  contract: string,
  s: InstanceSample,
  overrideTargets: ReadonlyMap<string, SampledTarget> = new Map(),
): ResolvedPose {
  const targets = new Map(s.target);
  for (const [k, v] of overrideTargets) targets.set(k, v);
  return {
    kind: "pose",
    id,
    name: id,
    document: "probe",
    span: undefined as never,
    contract,
    rotations: [...s.rotate].map(([bone, value]) => ({ bone, value })),
    translations: [...s.translate].map(([bone, value]) => ({ bone, value })),
    targets: [...targets].map(([chain, v]) => ({
      chain,
      space: v.space,
      position: v.position,
    })),
  } as ResolvedPose;
}

// ---- events (analytic design; not host dependent) -----------------------------------------------

export interface EventOccurrence {
  readonly time: number;
  readonly name: string;
  readonly instance: string;
}

/**
 * Event occurrences of one clip placed at `start` inside the closed composition interval
 * [from, to]. Loop events at D coincide with 0 of the next iteration and are emitted once.
 * Declaration order is kept for simultaneous events (the resolved list is already stable-sorted).
 */
export function eventsIn(
  instance: string,
  anim: ResolvedAnimation,
  start: number,
  from: number,
  to: number,
): EventOccurrence[] {
  const out: EventOccurrence[] = [];
  const D = anim.duration;
  const iterations = anim.loop
    ? Math.max(0, Math.ceil((to - start) / D) + 1)
    : 1;
  for (let k = 0; k < iterations; k++) {
    for (const e of anim.events) {
      // A loop event at exactly D is the same instant as 0 of the next iteration: map it to 0.
      const local = anim.loop && e.time === D ? 0 : e.time;
      const time = start + k * D + local;
      if (time >= from && time <= to)
        out.push({ time, name: e.name, instance });
    }
  }
  // Stable sort keeps declaration order for simultaneous events; the same event is never emitted twice.
  const seen = new Set<string>();
  return out
    .sort((a, b) => a.time - b.time)
    .filter((o) => {
      const key = `${o.time}\u0000${o.name}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
