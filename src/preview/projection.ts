// Lattice projection math for the orthographic production contract: which scale, elevation and
// azimuth make placement steps of a given length land on whole pixels. Pure; uses the camera basis
// of production itself (camera.ts). Consumer documentation: docs/PROJECTION.md.
//
// One step of length g along world X or Z, or v along +Y, projects to (pixels, x right, y down)
//   X: (gx P cos A,   gx P sin E sin A)
//   Z: (-gz P sin A,  gz P sin E cos A)
//   Y: (0,           -v  P cos E)
// A profile is lattice compatible for a step when both components are integers. That is a fact
// about where sprite origins land; it says nothing about how any geometry rasterizes.

import { cameraBasis, project, type Vec3 } from "./camera";

export const DEFAULT_TOLERANCE_PX = 1e-9;
/** A larger tolerance would turn the search into an approximation and is refused. */
export const MAX_TOLERANCE_PX = 1e-6;
/** Integer combinations one search may visit before it is refused (never silently cut short). */
export const MAX_COMBINATIONS = 20_000_000;

/** Placement intervals in metres. `y` is absent when no vertical interval is required. */
export interface Intervals {
  readonly x: number;
  readonly z: number;
  readonly y?: number;
}

export interface Profile {
  readonly pixelsPerUnit: number;
  /** Degrees, [-90, 90]. */
  readonly elevation: number;
  /** Degrees; any finite value, reported in [0, 360). */
  readonly azimuth: number;
}

export interface Adjustable {
  readonly desired: number;
  /** Largest allowed |value - desired|; 0 fixes the parameter. */
  readonly deviation: number;
}

export interface SearchRequest {
  readonly pixelsPerUnit: Adjustable;
  readonly elevation: Adjustable;
  readonly azimuth: Adjustable;
  readonly intervals: Intervals;
  readonly tolerancePx?: number;
}

export interface AxisFacts {
  readonly interval: number;
  /** Projected step in pixels, x right and y down. */
  readonly vector: readonly [number, number];
  readonly integer: readonly [number, number];
  /** Signed distance of each component from its integer. */
  readonly residual: readonly [number, number];
  readonly compatible: boolean;
  /**
   * The lattice line along this step passes through pixel centres (both reduced components odd):
   * an edge lying on it is decided by the rasterizer's tie rule, separately in each sprite. Says
   * nothing about other edges, phases or geometry.
   */
  readonly centreTies: boolean;
}

export interface Validation {
  readonly profile: Profile;
  readonly tolerancePx: number;
  readonly compatible: boolean;
  readonly axes: {
    readonly x: AxisFacts;
    readonly z: AxisFacts;
    readonly y?: AxisFacts;
  };
  /** Largest absolute residual of the requested axes, pixels. */
  readonly maxResidualPx: number;
  /** Steps after which the residual could add up to half a pixel; null when it is exactly zero. */
  readonly stepsToHalfPixel: number | null;
  /**
   * `integer-identity`: compatibility is also proven in exact integer arithmetic (diagonal azimuth,
   * equal horizontal intervals, intervals of whole micrometres). `numeric`: to the tolerance only.
   */
  readonly evidence: "integer-identity" | "numeric";
}

export interface SearchCandidate extends Validation {
  /** candidate - desired; azimuth as the shortest signed angle. */
  readonly deviation: Profile;
  /** Root sum of squares of the deviations, each as a fraction of its allowed deviation. */
  readonly score: number;
}

export interface SearchResult {
  /** `none`: no lattice profile exists within the bounds, to the tolerance. */
  readonly status: "found" | "none";
  /** The bounds actually searched, after clipping to the domain. */
  readonly bounds: {
    readonly pixelsPerUnit: readonly [number, number];
    readonly elevation: readonly [number, number];
    readonly azimuth: { readonly desired: number; readonly deviation: number };
  };
  readonly intervals: Intervals;
  readonly tolerancePx: number;
  /** Ordered by score, then pixels per unit, elevation, azimuth. */
  readonly candidates: readonly SearchCandidate[];
}

export class ProjectionError extends Error {}

const RAD = Math.PI / 180;
const wrap = (a: number): number => ((a % 360) + 360) % 360;
/** Shortest signed angle from b to a, (-180, 180]. */
const angle = (a: number, b: number): number => {
  const d = wrap(a - b);
  return d > 180 ? d - 360 : d;
};
const clean = (v: number): number => (v === 0 ? 0 : v);

function finite(name: string, v: number): void {
  if (!Number.isFinite(v)) throw new ProjectionError(`${name} must be finite`);
}

function checkIntervals(i: Intervals): void {
  for (const [name, v] of [
    ["interval x", i.x],
    ["interval z", i.z],
    ...(i.y === undefined ? [] : [["interval y", i.y] as const]),
  ] as const) {
    finite(name, v);
    if (!(v > 0))
      throw new ProjectionError(`${name} must be positive (metres)`);
  }
}

function checkTolerance(t: number): void {
  if (!(t > 0 && t <= MAX_TOLERANCE_PX))
    throw new ProjectionError(
      `tolerance must be within (0, ${MAX_TOLERANCE_PX}] pixels`,
    );
}

function checkProfile(p: Profile): void {
  finite("pixelsPerUnit", p.pixelsPerUnit);
  finite("elevation", p.elevation);
  finite("azimuth", p.azimuth);
  if (!(p.pixelsPerUnit > 0))
    throw new ProjectionError("pixelsPerUnit must be positive");
  if (!(p.elevation >= -90 && p.elevation <= 90))
    throw new ProjectionError("elevation must be within [-90, 90] degrees");
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

function axis(
  p: Profile,
  interval: number,
  direction: Vec3,
  tolerance: number,
): AxisFacts {
  const q = project(
    [direction[0] * interval, direction[1] * interval, direction[2] * interval],
    [0, 0, 0],
    cameraBasis(p.azimuth, p.elevation),
    p.pixelsPerUnit,
  );
  const vector = [q.x, q.y] as const;
  const integer = [clean(Math.round(q.x)), clean(Math.round(q.y))] as const;
  const residual = [clean(q.x - integer[0]), clean(q.y - integer[1])] as const;
  const compatible = residual.every((r) => Math.abs(r) <= tolerance);
  let centreTies = false;
  if (compatible) {
    const [a, b] = [Math.abs(integer[0]), Math.abs(integer[1])];
    const d = gcd(a, b);
    centreTies = d > 0 && (a / d) % 2 === 1 && (b / d) % 2 === 1;
  }
  return { interval, vector, integer, residual, compatible, centreTies };
}

/** Whole micrometres, or null when the interval is not a whole number of them. */
const micrometres = (v: number): bigint | null => {
  const scaled = v * 1e6;
  const n = Math.round(scaled);
  return Math.abs(scaled - n) < 1e-6 && n > 0 ? BigInt(n) : null;
};

/**
 * At a diagonal azimuth and equal horizontal intervals g the steps are (±a, ±b) and (0, c) with
 * c^2 g^2 = 2 v^2 (a^2 - b^2). Holding in integers proves a profile with exactly these steps exists.
 */
function proven(p: Profile, i: Intervals, axes: Validation["axes"]): boolean {
  if (wrap(p.azimuth) % 90 !== 45 || i.x !== i.z) return false;
  const [a, b] = axes.x.integer.map((n) => BigInt(Math.abs(n))) as [
    bigint,
    bigint,
  ];
  if (b > a) return false;
  if (!axes.y || i.y === undefined) return true;
  const g = micrometres(i.x);
  const v = micrometres(i.y);
  if (g === null || v === null) return false;
  const c = BigInt(Math.abs(axes.y.integer[1]));
  return c * c * g * g === 2n * v * v * (a * a - b * b);
}

/** Projected placement steps of one profile and whether they are whole pixels. */
export function validateProfile(
  profile: Profile,
  intervals: Intervals,
  tolerancePx = DEFAULT_TOLERANCE_PX,
): Validation {
  checkProfile(profile);
  checkIntervals(intervals);
  checkTolerance(tolerancePx);
  const axes = {
    x: axis(profile, intervals.x, [1, 0, 0], tolerancePx),
    z: axis(profile, intervals.z, [0, 0, 1], tolerancePx),
    ...(intervals.y === undefined
      ? {}
      : { y: axis(profile, intervals.y, [0, 1, 0], tolerancePx) }),
  };
  const all = [axes.x, axes.z, ...(axes.y ? [axes.y] : [])];
  const compatible = all.every((a) => a.compatible);
  const maxResidualPx = Math.max(
    ...all.flatMap((a) => a.residual.map(Math.abs)),
  );
  return {
    profile: { ...profile, azimuth: wrap(profile.azimuth) },
    tolerancePx,
    compatible,
    axes,
    maxResidualPx,
    stepsToHalfPixel:
      maxResidualPx === 0 ? null : Math.floor(0.5 / maxResidualPx),
    evidence:
      compatible && proven(profile, intervals, axes)
        ? "integer-identity"
        : "numeric",
  };
}

/** The desired value itself when the derived one differs only by floating point noise. */
const settle = (value: number, desired: number): number =>
  Math.abs(value - desired) <= 1e-10 * Math.max(1, Math.abs(desired))
    ? desired
    : value;

/** Integers in [lo, hi], widened by floating point noise only. */
function integers(lo: number, hi: number): [number, number] {
  return [Math.ceil(lo - 1e-7), Math.floor(hi + 1e-7)];
}

/**
 * Every lattice compatible profile within the bounds. Exhaustive: the horizontal pixel steps are
 * enumerated as integers over everything the bounds allow, which determines scale and azimuth; the
 * vertical screen component of one horizontal step is enumerated the same way and determines the
 * elevation; each result is then verified with the production camera basis. At a fixed azimuth one
 * integer determines the other. Profiles with the same three values are one candidate.
 */
export function searchProfiles(request: SearchRequest): SearchResult {
  const { pixelsPerUnit, elevation, azimuth, intervals } = request;
  const tolerance = request.tolerancePx ?? DEFAULT_TOLERANCE_PX;
  checkTolerance(tolerance);
  checkIntervals(intervals);
  for (const [name, a] of [
    ["pixelsPerUnit", pixelsPerUnit],
    ["elevation", elevation],
    ["azimuth", azimuth],
  ] as const) {
    finite(name, a.desired);
    finite(`${name} deviation`, a.deviation);
    if (a.deviation < 0)
      throw new ProjectionError(`${name} deviation must not be negative`);
  }
  checkProfile({
    pixelsPerUnit: pixelsPerUnit.desired,
    elevation: elevation.desired,
    azimuth: azimuth.desired,
  });
  const ppu = [
    Math.max(pixelsPerUnit.desired - pixelsPerUnit.deviation, Number.MIN_VALUE),
    pixelsPerUnit.desired + pixelsPerUnit.deviation,
  ] as const;
  const range = [
    Math.max(-90, elevation.desired - elevation.deviation),
    Math.min(90, elevation.desired + elevation.deviation),
  ] as const;
  const turn = Math.min(180, azimuth.deviation);
  const sines = [Math.sin(range[0] * RAD), Math.sin(range[1] * RAD)] as const;
  const within = (value: number, lo: number, hi: number, slack: number) =>
    value >= lo - slack && value <= hi + slack;

  let visited = 0;
  const spend = (n: number) => {
    visited += Math.max(0, n);
    if (visited > MAX_COMBINATIONS)
      throw new ProjectionError(
        `the bounds allow more than ${MAX_COMBINATIONS} integer combinations; narrow the scale or azimuth deviation, or shorten the intervals`,
      );
  };

  // Horizontal pixel components (a1 of the X step, a2 of the Z step) with their scale and azimuth.
  const horizontal: { p: number; a: number }[] = [];
  const consider = (a1: number, a2: number) => {
    const u = a1 / intervals.x; // P cos A
    const w = -a2 / intervals.z; // P sin A
    const p = settle(Math.hypot(u, w), pixelsPerUnit.desired);
    if (!(p > 0) || !within(p, ppu[0], ppu[1], 1e-9)) return;
    const a = wrap(Math.atan2(w, u) / RAD);
    if (Math.abs(angle(a, azimuth.desired)) > turn + 1e-9) return;
    horizontal.push({ p, a });
  };
  if (turn === 0) {
    const basis = cameraBasis(azimuth.desired, 0);
    const [cos, sin] = [basis.R[0], -basis.R[2]];
    const alongX = Math.abs(cos) * intervals.x >= Math.abs(sin) * intervals.z;
    // The larger component is enumerated; it fixes the scale.
    const factor = alongX ? intervals.x * cos : -intervals.z * sin;
    const ends = [ppu[0] * factor, ppu[1] * factor] as const;
    const [from, to] = integers(Math.min(...ends), Math.max(...ends));
    spend(to - from + 1);
    for (let n = from; n <= to; n++) {
      const p = settle(n / factor, pixelsPerUnit.desired);
      if (!(p > 0) || !within(p, ppu[0], ppu[1], 1e-9)) continue;
      horizontal.push({ p, a: wrap(azimuth.desired) });
    }
  } else {
    const [n1, n2] = [
      Math.floor(ppu[1] * intervals.x + 1e-7),
      Math.floor(ppu[1] * intervals.z + 1e-7),
    ];
    spend((2 * n1 + 1) * (2 * n2 + 1));
    for (let a1 = -n1; a1 <= n1; a1++)
      for (let a2 = -n2; a2 <= n2; a2++) consider(a1, a2);
  }

  const found = new Map<string, SearchCandidate>();
  for (const h of horizontal) {
    const basis = cameraBasis(h.a, 0);
    const [cos, sin] = [basis.R[0], -basis.R[2]];
    // b = factor * sin E for the horizontal step with the larger vertical screen component.
    const bx = intervals.x * h.p * sin;
    const bz = intervals.z * h.p * cos;
    const factor = Math.abs(bx) >= Math.abs(bz) ? bx : bz;
    const ends = [sines[0] * factor, sines[1] * factor] as const;
    const [from, to] = integers(Math.min(...ends), Math.max(...ends));
    spend(to - from + 1);
    for (let b = from; b <= to; b++) {
      const s = b / factor;
      if (Math.abs(s) > 1 + 1e-12) continue;
      const derived = Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
      const e = clean(settle(derived, elevation.desired));
      if (!within(e, range[0], range[1], 1e-9)) continue;
      const check = validateProfile(
        { pixelsPerUnit: h.p, elevation: e, azimuth: h.a },
        intervals,
        tolerance,
      );
      if (!check.compatible) continue;
      const deviation: Profile = {
        pixelsPerUnit: clean(h.p - pixelsPerUnit.desired),
        elevation: clean(e - elevation.desired),
        azimuth: clean(angle(h.a, azimuth.desired)),
      };
      const share = (d: number, allowed: number) =>
        allowed > 0 ? d / allowed : 0;
      const score = Math.hypot(
        share(deviation.pixelsPerUnit, pixelsPerUnit.deviation),
        share(deviation.elevation, elevation.deviation),
        share(deviation.azimuth, turn),
      );
      const key = [h.p, e, h.a].map((v) => v.toFixed(9)).join();
      found.set(key, { ...check, deviation, score });
    }
  }
  const candidates = [...found.values()].sort(
    (a, b) =>
      // differences below the printed noise do not decide the order
      Math.round((a.score - b.score) * 1e9) ||
      a.profile.pixelsPerUnit - b.profile.pixelsPerUnit ||
      a.profile.elevation - b.profile.elevation ||
      a.profile.azimuth - b.profile.azimuth,
  );
  return {
    status: candidates.length ? "found" : "none",
    bounds: {
      pixelsPerUnit: ppu,
      elevation: range,
      azimuth: { desired: wrap(azimuth.desired), deviation: turn },
    },
    intervals,
    tolerancePx: tolerance,
    candidates,
  };
}
