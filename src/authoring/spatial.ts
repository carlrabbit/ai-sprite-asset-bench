// Spatial kernel for physical authoring: rigid frames over arbitrary rotations, half-open boxes,
// occupied extents, lattice snapping and the single fit kernel shared by every placement
// operation. Pure and host independent. Authored coordinates are integer centimeters; derived
// ones (rotated translations, boxes and points) may be fractional.

import {
  eulerMatrix,
  exactAxes,
  IDENTITY,
  type Mat3,
  mulMat,
  mulVec,
} from "../domain/math";
import { matrixToEuler, transpose } from "../realize/frames";

export type V3 = readonly [number, number, number];
/** Row-major proper rotation matrix (orthonormal, determinant +1). */
export type Rot = Mat3;
/** Rigid frame T*R: p -> r*p + t. */
export interface Frame {
  readonly r: Rot;
  readonly t: V3;
}
/** Half-open axis-aligned box [min, max). */
export interface Box {
  readonly min: V3;
  readonly max: V3;
}

export class SpatialError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SpatialError";
  }
}

export const IDENTITY_ROT: Rot = IDENTITY;
export const IDENTITY_FRAME: Frame = { r: IDENTITY_ROT, t: [0, 0, 0] };

export const isSafeVec = (v: readonly number[]): boolean =>
  v.length === 3 && v.every((x) => Number.isSafeInteger(x));

// ---- derived-coordinate tolerance ---------------------------------------------------------------

/** How far two derived centimeter values of this magnitude may differ by round-off alone. */
export const tolerance = (...operands: readonly number[]): number =>
  Math.max(1e-7, 32 * Number.EPSILON * Math.max(1, ...operands.map(Math.abs)));

/**
 * A derived coordinate: an integer it cannot be told apart from is that integer, everything else
 * is kept as computed. Never rounds a general rotated position.
 */
export function snapCm(v: number): number {
  const tol = tolerance(v);
  if (!(tol < 0.5))
    throw new SpatialError(
      "spatial.unrepresentable",
      `coordinate ${v} cm is too large to resolve centimeters in double precision`,
    );
  const n = Math.round(v);
  return Math.abs(v - n) <= tol ? n || 0 : v;
}
const snapVec = (v: V3): V3 => [snapCm(v[0]), snapCm(v[1]), snapCm(v[2])];

export function requireInt(v: unknown, what: string): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v))
    throw new SpatialError(
      "spatial.not-integer",
      `${what} must be a safe integer number of centimeters; got ${JSON.stringify(v)}`,
    );
  return v;
}
export function requireVec(v: unknown, what: string): V3 {
  if (!Array.isArray(v) || v.length !== 3)
    throw new SpatialError(
      "spatial.bad-vector",
      `${what} must be [x, y, z]; got ${JSON.stringify(v)}`,
    );
  return [
    requireInt(v[0], `${what}[0]`),
    requireInt(v[1], `${what}[1]`),
    requireInt(v[2], `${what}[2]`),
  ];
}

export function requireAngles(v: unknown, what: string): V3 {
  if (
    !Array.isArray(v) ||
    v.length !== 3 ||
    !v.every((x) => typeof x === "number" && Number.isFinite(x))
  )
    throw new SpatialError(
      "spatial.bad-rotation",
      `${what} must be [x, y, z] finite Euler degrees; got ${Array.isArray(v) ? `[${v.join(", ")}]` : JSON.stringify(v)}`,
    );
  return [v[0] || 0, v[1] || 0, v[2] || 0];
}

export const add = (a: V3, b: V3): V3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const sub = (a: V3, b: V3): V3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const neg = (a: V3): V3 => [-a[0] || 0, -a[1] || 0, -a[2] || 0];

/** Rotation for Euler degrees: fixed X, then Y, then Z (matrix Rz*Ry*Rx). */
export const rotationOf = (degrees: V3): Rot => exactAxes(eulerMatrix(degrees));

/** Every column is a signed axis: boxes stay boxes under it. */
export const isCardinal = (r: Rot): boolean =>
  r.every((x) => x === 0 || x === 1 || x === -1);

// ---- named directions -----------------------------------------------------------------------------

const column = (up: V3, mid: V3, last: V3): Rot =>
  exactAxes([
    up[0],
    mid[0],
    last[0],
    up[1],
    mid[1],
    last[1],
    up[2],
    mid[2],
    last[2],
  ]);
const crossV = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1] || 0,
  a[2] * b[0] - a[0] * b[2] || 0,
  a[0] * b[1] - a[1] * b[0] || 0,
];

/** Parse "+x" / "-w" style signed axis names; `axes` lists the three axis letters of the frame. */
export function directionVec(v: unknown, axes: string, what: string): V3 {
  const m = typeof v === "string" ? /^([+-])([a-z])$/.exec(v) : null;
  const axis = m ? axes.indexOf(m[2] as string) : -1;
  if (!m || axis < 0)
    throw new SpatialError(
      "spatial.bad-orientation",
      `${what} must be one of ${[...axes].flatMap((a) => [`+${a}`, `-${a}`]).join(", ")}; got ${JSON.stringify(v)}`,
    );
  const out: [number, number, number] = [0, 0, 0];
  out[axis] = m[1] === "-" ? -1 : 1;
  return out;
}

export function upFront(
  v: unknown,
  axes: string,
  what: string,
): { up: V3; front: V3 } {
  const keys =
    typeof v === "object" && v !== null && !Array.isArray(v)
      ? Object.keys(v)
      : [];
  if (keys.length !== 2 || !keys.includes("up") || !keys.includes("front"))
    throw new SpatialError(
      "spatial.bad-orientation",
      `${what} must be {up, front}; got ${JSON.stringify(v)}`,
    );
  const o = v as { up: unknown; front: unknown };
  const up = directionVec(o.up, axes, `${what}.up`);
  const front = directionVec(o.front, axes, `${what}.front`);
  if (up.some((x, i) => x !== 0 && front[i] !== 0))
    throw new SpatialError(
      "spatial.bad-orientation",
      `${what}: up and front must be perpendicular`,
    );
  return { up, front };
}

const axisName = (v: V3, axes: string): string => {
  const i = v.findIndex((x) => x !== 0);
  return isAxis(v)
    ? `${(v[i] as number) > 0 ? "+" : "-"}${axes[i]}`
    : `(${v.map((x) => Math.round(x * 1e3) / 1e3 || 0).join(", ")})`;
};
const isAxis = (v: V3): boolean =>
  v.filter((x) => x !== 0).length === 1 &&
  v.every((x) => x === 0 || x === 1 || x === -1);

/**
 * The directions of the up (+Y) and front (+Z) of a rotation: a signed axis name when they lie on
 * one, otherwise the direction vector (never a rounded cardinal label).
 */
export function facingOf(r: Rot, axes: string): { up: string; front: string } {
  const column = (c: number): V3 => [
    r[c] as number,
    r[3 + c] as number,
    r[6 + c] as number,
  ];
  return { up: axisName(column(1), axes), front: axisName(column(2), axes) };
}
/**
 * Orientation of a model (right +X, up +Y, front +Z) whose up and front point along the given
 * directions of the parent frame: columns (right, up, front), right = up x front.
 */
export const modelRot = (up: V3, front: V3): Rot =>
  column(crossV(up, front), up, front);
/**
 * Frame of a region facing that way in its parent: +U right, +V back (-front), +W up, so a floor
 * with up +y and front +z has U along +x and V along -z.
 */
export const regionRot = (up: V3, front: V3): Rot =>
  column(crossV(up, front), neg(front), up);

export const mulRot = (a: Rot, b: Rot): Rot => exactAxes(mulMat(a, b));
export const rotVec = (r: Rot, v: V3): V3 =>
  mulVec(r, v).map((x) => x || 0) as unknown as V3;
export const transposeRot = (r: Rot): Rot => transpose(r);

export const frameOf = (position: V3, degrees: V3): Frame => ({
  r: rotationOf(degrees),
  t: position,
});
/** a * b: b is expressed in a's frame (R = Ra*Rb, t = ta + Ra*tb). */
export const compose = (a: Frame, b: Frame): Frame => ({
  r: mulRot(a.r, b.r),
  t: snapVec(add(a.t, rotVec(a.r, b.t))),
});
export const invert = (f: Frame): Frame => {
  const rt = transposeRot(f.r);
  return { r: rt, t: snapVec(neg(rotVec(rt, f.t))) };
};
export const applyFrame = (f: Frame, p: V3): V3 =>
  snapVec(add(rotVec(f.r, p), f.t));

let CARDINAL: Map<string, V3> | null = null;
/**
 * Euler degrees of a rotation. Signed-axis rotations give exact whole angles (the first in X,Y,Z
 * order, -90 rather than 270); others are solved from the matrix.
 */
export function eulerOf(r: Rot): V3 {
  if (!isCardinal(r)) return matrixToEuler(r);
  if (!CARDINAL) {
    CARDINAL = new Map();
    for (const x of [0, 90, 180, -90])
      for (const y of [0, 90, 180, -90])
        for (const z of [0, 90, 180, -90]) {
          const k = rotationOf([x, y, z]).join(",");
          if (!CARDINAL.has(k)) CARDINAL.set(k, [x, y, z]);
        }
  }
  const found = CARDINAL.get(r.join(","));
  if (!found)
    throw new SpatialError(
      "spatial.bad-rotation",
      `matrix [${r.join(", ")}] is not a proper rotation`,
    );
  return found;
}

// ---- boxes ------------------------------------------------------------------------------------

export const boxOf = (min: V3, size: V3): Box => {
  if (size.some((s) => !(s > 0)))
    throw new SpatialError(
      "spatial.empty-box",
      `box size must be positive on every axis; got [${size.join(", ")}]`,
    );
  return { min, max: add(min, size) };
};
export const sizeOf = (b: Box): V3 => snapVec(sub(b.max, b.min));
export const boxVolume = (b: Box): number => {
  const s = sizeOf(b);
  return s[0] * s[1] * s[2];
};
export const translateBox = (b: Box, t: V3): Box => ({
  min: snapVec(add(b.min, t)),
  max: snapVec(add(b.max, t)),
});
export const unionBox = (a: Box, b: Box): Box => ({
  min: [
    Math.min(a.min[0], b.min[0]),
    Math.min(a.min[1], b.min[1]),
    Math.min(a.min[2], b.min[2]),
  ],
  max: [
    Math.max(a.max[0], b.max[0]),
    Math.max(a.max[1], b.max[1]),
    Math.max(a.max[2], b.max[2]),
  ],
});
/** Bounds of one box under a rigid frame: min/max over its transformed corners. */
export function transformBox(f: Frame, b: Box): Box {
  let min: V3 = [Infinity, Infinity, Infinity];
  let max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const x of [b.min[0], b.max[0]])
    for (const y of [b.min[1], b.max[1]])
      for (const z of [b.min[2], b.max[2]]) {
        const p = applyFrame(f, [x, y, z]);
        min = [
          Math.min(min[0], p[0]),
          Math.min(min[1], p[1]),
          Math.min(min[2], p[2]),
        ];
        max = [
          Math.max(max[0], p[0]),
          Math.max(max[1], p[1]),
          Math.max(max[2], p[2]),
        ];
      }
  return { min, max };
}

// ---- occupied extents -------------------------------------------------------------------------

/**
 * Occupied geometry of a component in its own frame: actual solid boxes plus child geometry under
 * child frames. `bounds` is the exact occupied AABB in this frame.
 */
export interface Shape {
  readonly boxes: readonly Box[];
  readonly children: readonly {
    readonly frame: Frame;
    readonly shape: Shape;
  }[];
  readonly bounds: Box | null;
}

const joined = (a: Box | null, b: Box | null): Box | null =>
  a && b ? unionBox(a, b) : (a ?? b);

/**
 * Exact occupied AABB under a frame. A signed-axis frame carries the known AABB exactly; any other
 * rotation is evaluated from the actual boxes under the complete composed frames, never by
 * rotating an intermediate AABB (which would inflate sparse or nested geometry).
 */
export function occupiedBounds(shape: Shape, frame: Frame): Box | null {
  if (!shape.bounds) return null;
  if (isCardinal(frame.r)) return transformBox(frame, shape.bounds);
  let out: Box | null = null;
  for (const b of shape.boxes) out = joined(out, transformBox(frame, b));
  for (const c of shape.children)
    out = joined(out, occupiedBounds(c.shape, compose(frame, c.frame)));
  return out;
}

export function shapeOf(
  boxes: readonly Box[],
  children: Shape["children"] = [],
): Shape {
  let bounds: Box | null = null;
  for (const b of boxes) bounds = joined(bounds, b);
  for (const c of children)
    bounds = joined(bounds, occupiedBounds(c.shape, c.frame));
  return { boxes, children, bounds };
}

/** Positive-volume overlap of half-open boxes: touching (within round-off) does not overlap. */
export const overlaps = (a: Box, b: Box): boolean =>
  [0, 1, 2].every((i) => {
    const [lo, hi] = [a.min[i] as number, a.max[i] as number];
    const [from, to] = [b.min[i] as number, b.max[i] as number];
    const tol = tolerance(lo, hi, from, to);
    return lo < to - tol && from < hi - tol;
  });
export const contains = (outer: Box, inner: Box): boolean =>
  [0, 1, 2].every((i) => {
    const [lo, hi] = [outer.min[i] as number, outer.max[i] as number];
    const [from, to] = [inner.min[i] as number, inner.max[i] as number];
    const tol = tolerance(lo, hi, from, to);
    return lo <= from + tol && to <= hi + tol;
  });
/** Half-open membership: no tolerance widens either side. */
export const containsPoint = (b: Box, p: V3): boolean =>
  p[0] >= b.min[0] &&
  p[0] < b.max[0] &&
  p[1] >= b.min[1] &&
  p[1] < b.max[1] &&
  p[2] >= b.min[2] &&
  p[2] < b.max[2];
export const boxesEqual = (a: Box, b: Box): boolean =>
  a.min.every((x, i) => x === b.min[i]) &&
  a.max.every((x, i) => x === b.max[i]);

// ---- lattice ------------------------------------------------------------------------------------

const latticeStep = (step: number): void => {
  if (!(Number.isSafeInteger(step) && step > 0))
    throw new SpatialError(
      "spatial.bad-step",
      `lattice step must be a positive integer; got ${step}`,
    );
};
/** The lattice coordinate that differs from `v` by round-off only, if any. */
function onLattice(v: number, origin: number, step: number): number | null {
  const at = Math.round((v - origin) / step) * step + origin;
  return Math.abs(at - v) <= tolerance(v, origin) ? at : null;
}
/** Smallest lattice coordinate >= v (origin-relative; correct for negatives). */
export function ceilLattice(v: number, origin: number, step: number): number {
  latticeStep(step);
  return (
    onLattice(v, origin, step) ?? Math.ceil((v - origin) / step) * step + origin
  );
}
/** Largest lattice coordinate <= v. */
export function floorLattice(v: number, origin: number, step: number): number {
  latticeStep(step);
  return (
    onLattice(v, origin, step) ??
    Math.floor((v - origin) / step) * step + origin
  );
}

/** Shrink a box by per-face insets [-x,+x,-y,+y,-z,+z]; null when any axis inverts or collapses. */
export function inset(
  b: Box,
  i: readonly [number, number, number, number, number, number],
): Box | null {
  const min: V3 = [b.min[0] + i[0], b.min[1] + i[2], b.min[2] + i[4]];
  const max: V3 = [b.max[0] - i[1], b.max[1] - i[3], b.max[2] - i[5]];
  return min[0] < max[0] && min[1] < max[1] && min[2] < max[2]
    ? { min, max }
    : null;
}

/** Logical subdivision of [lo, hi) into `count` equal slots with `gap` between; remainder reported, not hidden. */
export function subdivide(
  lo: number,
  hi: number,
  count: number,
  gap = 0,
): { slots: { lo: number; hi: number }[]; remainder: number } {
  if (
    !(Number.isSafeInteger(count) && count > 0) ||
    !(Number.isSafeInteger(gap) && gap >= 0)
  )
    throw new SpatialError(
      "spatial.bad-subdivision",
      "count must be a positive integer and gap a non-negative integer",
    );
  const usable = hi - lo - gap * (count - 1);
  if (usable < count)
    throw new SpatialError(
      "spatial.bad-subdivision",
      `cannot subdivide ${hi - lo} cm into ${count} slots with gap ${gap}`,
    );
  const each = Math.floor(usable / count);
  const remainder = usable - each * count;
  const slots: { lo: number; hi: number }[] = [];
  let at = lo;
  for (let i = 0; i < count; i++) {
    slots.push({ lo: at, hi: at + each });
    at += each + gap;
  }
  return { slots, remainder };
}

/** Frame aligning a source attachment frame onto a destination frame: Tdest * inverse(Tsource). */
export const alignFrames = (dest: Frame, source: Frame): Frame =>
  compose(dest, invert(source));

// ---- fit kernel ----------------------------------------------------------------------------------

export interface FitCandidate {
  /** Candidate-local occupied bounds. */
  readonly bounds: Box;
  /** Optional conservative envelope; the fitted footprint is the union with the occupied bounds. */
  readonly envelope?: Box;
  /**
   * Actual occupied geometry. When present, extents under a rotation come from its boxes; without
   * it `bounds` is taken to be solid.
   */
  readonly shape?: Shape;
}
export interface FitRegion {
  /** Allocated domain in region-local U, V, W (W is up from the support face). */
  readonly domain: Box;
  /** Lattice origin and per-axis step for U and V (and W if given). */
  readonly origin: V3;
  readonly step: V3;
  /** W coordinate the placed footprint base sits on. */
  readonly supportW: number;
}
export interface Placement {
  /** Index of the candidate in the supplied list. */
  readonly candidate: number;
  /** Candidate-local -> region-local frame (rotation from the chosen orientation). */
  readonly frame: Frame;
  /** Placed footprint (occupied union envelope) in region-local coordinates. */
  readonly box: Box;
  /** Placed occupied bounds in region-local coordinates. */
  readonly occupied: Box;
  readonly orientation: number;
}

interface Extents {
  readonly footprint: Box;
  readonly occupied: Box;
}
const extentCache = new WeakMap<FitCandidate, Map<string, Extents>>();

/** Occupied and reserved extents of a candidate rotated about its pivot (computed once each). */
export function orientedExtents(c: FitCandidate, r: Rot): Extents {
  let byRotation = extentCache.get(c);
  if (!byRotation) {
    byRotation = new Map();
    extentCache.set(c, byRotation);
  }
  const key = r.join(",");
  let found = byRotation.get(key);
  if (!found) {
    const turn: Frame = { r, t: [0, 0, 0] };
    const occupied =
      (c.shape && occupiedBounds(c.shape, turn)) ??
      transformBox(turn, c.bounds);
    found = {
      occupied,
      footprint: c.envelope
        ? unionBox(occupied, transformBox(turn, c.envelope))
        : occupied,
    };
    byRotation.set(key, found);
  }
  return found;
}

/**
 * Try one slot: for each authored orientation in order, rotate the footprint, translate its
 * minimum to `target` and accept the first placement that is contained in the domain and
 * positively separated from every reserved box. No resizing, no silent rounding of pivots.
 */
export type TargetFn = (size: V3, orientation: number) => V3 | null;

export function tryAt(
  candidate: FitCandidate,
  candidateIndex: number,
  orientations: readonly Rot[],
  target: V3 | TargetFn,
  domain: Box,
  reserved: readonly Box[],
  rejected?: (
    orientation: number,
    why: "alignment" | "outside" | "overlap",
    blocker?: number,
  ) => void,
): Placement | null {
  for (let o = 0; o < orientations.length; o++) {
    const r = orientations[o] as Rot;
    const { footprint: rotated, occupied } = orientedExtents(candidate, r);
    const want =
      typeof target === "function" ? target(sizeOf(rotated), o) : target;
    if (!want) {
      rejected?.(o, "alignment");
      continue;
    }
    const t = snapVec(sub(want, rotated.min));
    const frame: Frame = { r, t };
    const box = translateBox(rotated, t);
    if (!contains(domain, box)) {
      rejected?.(o, "outside");
      continue;
    }
    const blocker = reserved.findIndex((x) => overlaps(box, x));
    if (blocker >= 0) {
      rejected?.(o, "overlap", blocker);
      continue;
    }
    return {
      candidate: candidateIndex,
      frame,
      box,
      occupied: translateBox(occupied, t),
      orientation: o,
    };
  }
  return null;
}

/** Rotated footprint extents for one orientation (placement-independent). */
export const orientedSize = (c: FitCandidate, r: Rot): V3 =>
  sizeOf(orientedExtents(c, r).footprint);

/** Default candidate orientation on a support face: up +W, front -V (a model standing, facing the region front). */
export const SUPPORT_ORIENTATION: Rot = modelRot([0, 0, 1], [0, -1, 0]);
