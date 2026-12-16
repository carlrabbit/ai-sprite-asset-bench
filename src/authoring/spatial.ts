// Exact integer-centimeter spatial kernel for physical authoring: quarter-turn frames, half-open
// boxes, lattice snapping and the single fit kernel shared by every placement operation.
// Pure and host independent. All coordinates are safe integers in centimeters unless stated.

export type V3 = readonly [number, number, number];
/** Row-major signed-permutation rotation (a proper quarter-turn rotation, determinant +1). */
export type Rot = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];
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

export const IDENTITY_ROT: Rot = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const IDENTITY_FRAME: Frame = { r: IDENTITY_ROT, t: [0, 0, 0] };

export const isSafeVec = (v: readonly number[]): boolean =>
  v.length === 3 && v.every((x) => Number.isSafeInteger(x));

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

const COS = [1, 0, -1, 0] as const;
const SIN = [0, 1, 0, -1] as const;
const mod4 = (q: number): number => ((q % 4) + 4) % 4;

/** Exact rotation for quarter-turn counts in the DSL's X, Y, Z order (matrix Rz*Ry*Rx). */
export function quarterRot(q: V3): Rot {
  const [qx, qy, qz] = [mod4(q[0]), mod4(q[1]), mod4(q[2])];
  const [cx, sx, cy, sy, cz, sz] = [
    COS[qx] as number,
    SIN[qx] as number,
    COS[qy] as number,
    SIN[qy] as number,
    COS[qz] as number,
    SIN[qz] as number,
  ];
  const rx: Rot = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const ry: Rot = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const rz: Rot = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return clean(mulRot(rz, mulRot(ry, rx)));
}
const clean = (r: Rot): Rot => r.map((x) => x || 0) as unknown as Rot;

// ---- named directions -----------------------------------------------------------------------------

const column = (up: V3, mid: V3, last: V3): Rot =>
  clean([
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

/** The signed axis names of the up (+Y) and front (+Z) of an exact rotation. */
export function facingOf(r: Rot, axes: string): { up: string; front: string } {
  const name = (c: number): string => {
    const i = [0, 1, 2].find((row) => r[row * 3 + c] !== 0) as number;
    return `${(r[i * 3 + c] as number) > 0 ? "+" : "-"}${axes[i]}`;
  };
  return { up: name(1), front: name(2) };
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

export function mulRot(a: Rot, b: Rot): Rot {
  const o: number[] = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++)
        s += (a[i * 3 + k] as number) * (b[k * 3 + j] as number);
      o.push(s);
    }
  return clean(o as unknown as Rot);
}
export const rotVec = (r: Rot, v: V3): V3 => [
  r[0] * v[0] + r[1] * v[1] + r[2] * v[2] || 0,
  r[3] * v[0] + r[4] * v[1] + r[5] * v[2] || 0,
  r[6] * v[0] + r[7] * v[1] + r[8] * v[2] || 0,
];
export const transposeRot = (r: Rot): Rot =>
  [r[0], r[3], r[6], r[1], r[4], r[7], r[2], r[5], r[8]] as unknown as Rot;

export const frameOf = (position: V3, quarterTurns: V3): Frame => ({
  r: quarterRot(quarterTurns),
  t: position,
});
/** a * b: b is expressed in a's frame (R = Ra*Rb, t = ta + Ra*tb). */
export const compose = (a: Frame, b: Frame): Frame => ({
  r: mulRot(a.r, b.r),
  t: add(a.t, rotVec(a.r, b.t)),
});
export const invert = (f: Frame): Frame => {
  const rt = transposeRot(f.r);
  return { r: rt, t: neg(rotVec(rt, f.t)) };
};
export const applyFrame = (f: Frame, p: V3): V3 => add(rotVec(f.r, p), f.t);

const ROT_KEY = (r: Rot): string => r.join(",");
let QUARTER_LOOKUP: Map<string, V3> | null = null;
/** Canonical quarter-turn counts (first in X,Y,Z lexicographic order) that produce `r`. */
export function rotToQuarterTurns(r: Rot): V3 {
  if (!QUARTER_LOOKUP) {
    QUARTER_LOOKUP = new Map();
    for (let x = 0; x < 4; x++)
      for (let y = 0; y < 4; y++)
        for (let z = 0; z < 4; z++) {
          const k = ROT_KEY(quarterRot([x, y, z]));
          if (!QUARTER_LOOKUP.has(k)) QUARTER_LOOKUP.set(k, [x, y, z]);
        }
  }
  const q = QUARTER_LOOKUP.get(ROT_KEY(r));
  if (!q)
    throw new SpatialError(
      "spatial.not-quarter-turn",
      `matrix [${r.join(", ")}] is not an axis-aligned proper quarter-turn rotation`,
    );
  return q;
}
/** Euler degrees for the DSL for canonical quarter-turn counts (3 turns are -90). */
export const eulerDegrees = (q: V3): V3 => [
  q[0] === 3 ? -90 : q[0] * 90,
  q[1] === 3 ? -90 : q[1] * 90,
  q[2] === 3 ? -90 : q[2] * 90,
];

// ---- boxes ------------------------------------------------------------------------------------

export const boxOf = (min: V3, size: V3): Box => {
  if (size.some((s) => !(s > 0)))
    throw new SpatialError(
      "spatial.empty-box",
      `box size must be positive on every axis; got [${size.join(", ")}]`,
    );
  return { min, max: add(min, size) };
};
export const sizeOf = (b: Box): V3 => sub(b.max, b.min);
export const boxVolume = (b: Box): number => {
  const s = sizeOf(b);
  return s[0] * s[1] * s[2];
};
export const translateBox = (b: Box, t: V3): Box => ({
  min: add(b.min, t),
  max: add(b.max, t),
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
/** Bounds of a box under a frame (exact for quarter-turn frames): min/max over transformed corners. */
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
/** Positive-volume overlap of half-open boxes: touching boundaries do not overlap. */
export const overlaps = (a: Box, b: Box): boolean =>
  a.min[0] < b.max[0] &&
  b.min[0] < a.max[0] &&
  a.min[1] < b.max[1] &&
  b.min[1] < a.max[1] &&
  a.min[2] < b.max[2] &&
  b.min[2] < a.max[2];
export const contains = (outer: Box, inner: Box): boolean =>
  outer.min[0] <= inner.min[0] &&
  outer.min[1] <= inner.min[1] &&
  outer.min[2] <= inner.min[2] &&
  inner.max[0] <= outer.max[0] &&
  inner.max[1] <= outer.max[1] &&
  inner.max[2] <= outer.max[2];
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

/** Smallest lattice coordinate >= v (origin-relative; correct for negatives). */
export function ceilLattice(v: number, origin: number, step: number): number {
  if (!(Number.isSafeInteger(step) && step > 0))
    throw new SpatialError(
      "spatial.bad-step",
      `lattice step must be a positive integer; got ${step}`,
    );
  return Math.ceil((v - origin) / step) * step + origin;
}
/** Largest lattice coordinate <= v. */
export function floorLattice(v: number, origin: number, step: number): number {
  if (!(Number.isSafeInteger(step) && step > 0))
    throw new SpatialError(
      "spatial.bad-step",
      `lattice step must be a positive integer; got ${step}`,
    );
  return Math.floor((v - origin) / step) * step + origin;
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

export const footprint = (c: FitCandidate): Box =>
  c.envelope ? unionBox(c.bounds, c.envelope) : c.bounds;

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
  const fp = footprint(candidate);
  for (let o = 0; o < orientations.length; o++) {
    const r = orientations[o] as Rot;
    const rotated = transformBox({ r, t: [0, 0, 0] }, fp);
    const want =
      typeof target === "function" ? target(sizeOf(rotated), o) : target;
    if (!want) {
      rejected?.(o, "alignment");
      continue;
    }
    const t = sub(want, rotated.min);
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
    const occupied = transformBox(frame, candidate.bounds);
    return { candidate: candidateIndex, frame, box, occupied, orientation: o };
  }
  return null;
}

/** Rotated footprint extents for one orientation (placement-independent). */
export const orientedSize = (c: FitCandidate, r: Rot): V3 =>
  sizeOf(transformBox({ r, t: [0, 0, 0] }, footprint(c)));

/** Default candidate orientation on a support face: up +W, front -V (a model standing, facing the region front). */
export const SUPPORT_ORIENTATION: Rot = modelRot([0, 0, 1], [0, -1, 0]);
