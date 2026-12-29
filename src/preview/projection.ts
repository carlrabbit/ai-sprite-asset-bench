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
//
// One rule for validation and search: a supplied profile is compatible when every residual, as
// computed in doubles, is at most the tolerance. The tolerance applies to pixel residuals only,
// never to parameter bounds. That is a numerical statement; that an *exact* real profile with those
// integer steps exists is a separate proof (`exactProfileProven`).

import { cameraBasis, project, type Vec3 } from "./camera";

export const DEFAULT_TOLERANCE_PX = 1e-9;
/** A larger tolerance would turn the search into an approximation and is refused. */
export const MAX_TOLERANCE_PX = 1e-6;
/** Integer combinations one search may visit before it is refused (never silently cut short). */
export const MAX_COMBINATIONS = 20_000_000;
/**
 * Bound on the rounding error of one projected component, in units of eps times its magnitude
 * (degree conversion, trigonometry, two or three products and a sum).
 */
const ROUNDING_ULPS = 8;
/** Below this a double times a basis component can lose precision (subnormal intermediates). */
const SMALLEST = 2 ** -1022 / Number.EPSILON;
/** A rounded exact solution missing by at most this many tolerances is refined within the bounds. */
const REFINE_FACTOR = 1000;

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
   * Proven in integer arithmetic: an exact real profile (scale and elevation at this azimuth) has
   * precisely these integer steps. It does not say that the supplied doubles are that profile, nor
   * that it lies within any search bounds. False means not proven, not disproven: the proof covers
   * diagonal azimuths, equal horizontal intervals and (with Y) whole micrometres only.
   */
  readonly exactProfileProven: boolean;
}

export interface SearchCandidate extends Validation {
  /** candidate - desired; azimuth as the shortest signed angle. */
  readonly deviation: Profile;
  /** Root sum of squares of the deviations, each as a fraction of its allowed deviation. */
  readonly score: number;
}

export interface SearchResult {
  /**
   * `found`: at least one validated candidate. `none`: it is established that no profile within
   * the bounds meets the tolerance. `inconclusive`: no candidate was found, but the search cannot
   * rule one out. A request that cannot be searched at all throws instead.
   */
  readonly status: "found" | "none" | "inconclusive";
  /**
   * True only when the candidates are established to be all there is: every parameter fixed, where
   * the search is the validation of that one profile. With a free parameter the numerical search
   * can miss feasible integer step sets, whether or not it found others.
   */
  readonly complete: boolean;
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
/** The request is valid but outside what this implementation can decide; not an empty result. */
export class ProjectionUnsupportedError extends ProjectionError {
  constructor(message: string) {
    super(`unsupported: ${message}`);
  }
}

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
const lengths = (i: Intervals): number[] =>
  i.y === undefined ? [i.x, i.z] : [i.x, i.z, i.y];

/** Largest projected length (pixels) whose rounding error stays below the tolerance. */
const largestPixels = (tolerance: number): number =>
  tolerance / (ROUNDING_ULPS * Number.EPSILON);

function checkRepresentable(
  pixelsPerUnit: number,
  intervals: Intervals,
  tolerance: number,
): void {
  const g = lengths(intervals);
  if (Math.min(pixelsPerUnit, ...g) < SMALLEST)
    throw new ProjectionUnsupportedError(
      `scale and intervals below ${SMALLEST} lose floating point precision`,
    );
  const longest = pixelsPerUnit * Math.max(...g);
  if (!(longest <= largestPixels(tolerance)))
    throw new ProjectionUnsupportedError(
      `a step of ${longest} px cannot be resolved to ${tolerance} px in double precision (limit ${largestPixels(tolerance)} px)`,
    );
  if (!(pixelsPerUnit * Math.min(...g) > 2 * tolerance))
    throw new ProjectionUnsupportedError(
      "a step not longer than twice the tolerance cannot be told from no displacement",
    );
}

function axis(
  p: Profile,
  interval: number,
  direction: Vec3,
  tolerance: number,
): AxisFacts {
  const q = project(
    [direction[0] * interval, direction[1] * interval, direction[2] * interval],
    [0, 0, 0],
    cameraBasis(wrap(p.azimuth), p.elevation),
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

/** The interval as whole micrometres, only when it is exactly the double nearest that many. */
const micrometres = (v: number): bigint | null => {
  const n = Math.round(v * 1e6);
  return Number.isSafeInteger(n) && n > 0 && n / 1e6 === v ? BigInt(n) : null;
};

/**
 * At a diagonal azimuth and equal horizontal intervals g the steps are (±a, ±b) and (0, c) with
 * c^2 g^2 = 2 v^2 (a^2 - b^2). Holding in integers proves an exact profile with these steps exists.
 */
function proven(p: Profile, i: Intervals, axes: Validation["axes"]): boolean {
  if (wrap(p.azimuth) % 90 !== 45 || i.x !== i.z) return false;
  const [a, b] = axes.x.integer.map((n) => BigInt(Math.abs(n))) as [
    bigint,
    bigint,
  ];
  if (a === 0n || b > a) return false;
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
  checkRepresentable(profile.pixelsPerUnit, intervals, tolerancePx);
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
      maxResidualPx === 0
        ? null
        : Math.min(Number.MAX_SAFE_INTEGER, Math.floor(0.5 / maxResidualPx)),
    exactProfileProven: compatible && proven(profile, intervals, axes),
  };
}

/** The desired value itself when the derived one differs only by rounding of the derivation. */
const settle = (value: number, desired: number): number =>
  Math.abs(value - desired) <= 1e-12 * Math.max(1, Math.abs(desired))
    ? desired
    : value;

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

/** Projected components (X x,y; Z x,y; Y x,y) and their derivatives by P, E and A (degrees). */
function model(
  p: Profile,
  intervals: Intervals,
): { value: number[]; jacobian: [number, number, number][] } {
  const basis = cameraBasis(p.azimuth, 0);
  const [cA, sA] = [basis.R[0], -basis.R[2]];
  const [cE, sE] = [Math.cos(p.elevation * RAD), Math.sin(p.elevation * RAD)];
  const P = p.pixelsPerUnit;
  const { x, z, y } = intervals;
  const value = [x * P * cA, x * P * sE * sA, -z * P * sA, z * P * sE * cA];
  const jacobian: [number, number, number][] = [
    [x * cA, 0, -x * P * sA * RAD],
    [x * sE * sA, x * P * cE * sA * RAD, x * P * sE * cA * RAD],
    [-z * sA, 0, -z * P * cA * RAD],
    [z * sE * cA, z * P * cE * cA * RAD, -z * P * sE * sA * RAD],
  ];
  if (y !== undefined) {
    value.push(0, -y * P * cE);
    jacobian.push([0, 0, 0], [-y * cE, y * P * sE * RAD, 0]);
  }
  return { value, jacobian };
}

/** Solution of a small square system, or null when it is singular. */
function solve(rows: number[][]): number[] | null {
  const n = rows.length;
  const m = rows.map((r) => [...r]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++)
      if (Math.abs(m[r]?.[c] ?? 0) > Math.abs(m[best]?.[c] ?? 0)) best = r;
    const pivot = m[best] as number[];
    if (Math.abs(pivot[c] as number) < 1e-12) return null;
    m[best] = m[c] as number[];
    m[c] = pivot;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const row = m[r] as number[];
      const f = (row[c] as number) / (pivot[c] as number);
      for (let k = c; k <= n; k++)
        row[k] = (row[k] as number) - f * (pivot[k] as number);
    }
  }
  return m.map((row, i) => (row[n] as number) / (row[i] as number));
}

/** Smallest t with every row a.d - b <= t * w, by enumerating the vertices of this small program. */
function minimize(
  rows: readonly { a: number[]; w: number; b: number }[],
  unknowns: number,
): number[] | null {
  let best: number[] | null = null;
  const chosen: number[][] = [];
  const visit = (from: number) => {
    if (chosen.length === unknowns + 1) {
      const z = solve(chosen);
      if (!z || (best && (z[unknowns] as number) >= (best[unknowns] as number)))
        return;
      const feasible = rows.every(
        (r) =>
          r.a.reduce((sum, a, k) => sum + a * (z[k] as number), 0) -
            r.w * (z[unknowns] as number) <=
          r.b + 1e-12 * (1 + Math.abs(r.b)),
      );
      if (feasible) best = z;
      return;
    }
    for (let i = from; i < rows.length; i++) {
      const r = rows[i] as (typeof rows)[number];
      chosen.push([...r.a, -r.w, r.b]);
      visit(i + 1);
      chosen.pop();
    }
  };
  visit(0);
  return best;
}

interface Bounds {
  readonly ppu: readonly [number, number];
  readonly elevation: readonly [number, number];
  readonly azimuth: number;
  readonly turn: number;
}

/**
 * A profile within the bounds that validates with exactly the integer steps `target`, starting at
 * `start` (already within the bounds); null when none is reached. Sequential linear min-max of the
 * residuals over the free parameters. The corrections are of the order of the tolerance, where the
 * linearization error is far below it.
 */
function fit(
  start: Profile,
  target: readonly number[],
  bounds: Bounds,
  intervals: Intervals,
  tolerance: number,
): Validation | null {
  let p = start;
  for (let round = 0; ; round++) {
    const { value, jacobian } = model(p, intervals);
    const residual = value.map((v, i) => v - (target[i] as number));
    const worst = Math.max(...residual.map(Math.abs));
    if (worst <= tolerance * 2) {
      const check = validateProfile(p, intervals, tolerance);
      const got = [check.axes.x, check.axes.z, check.axes.y].flatMap(
        (a) => a?.integer ?? [],
      );
      if (check.compatible && got.every((v, i) => v === target[i]))
        return check;
    }
    if (round === 6 || !(worst <= tolerance * REFINE_FACTOR)) return null;

    const offset = angle(p.azimuth, bounds.azimuth);
    const room: [number, number][] = [
      [bounds.ppu[0] - p.pixelsPerUnit, bounds.ppu[1] - p.pixelsPerUnit],
      [bounds.elevation[0] - p.elevation, bounds.elevation[1] - p.elevation],
      [-bounds.turn - offset, bounds.turn - offset],
    ];
    // Unknowns are in pixels (parameter times its largest derivative).
    const free = [0, 1, 2].flatMap((k) => {
      const scale = Math.max(...jacobian.map((j) => Math.abs(j[k] as number)));
      const [lo, hi] = room[k] as [number, number];
      return hi > lo && scale > 1e-9 ? [{ k, scale, lo, hi }] : [];
    });
    if (!free.length) return null;
    const rows = jacobian.flatMap((j, i) => {
      const a = free.map((f) => (j[f.k] as number) / f.scale);
      const r = residual[i] as number;
      return [
        { a, w: 1, b: -r },
        { a: a.map((v) => -v), w: 1, b: r },
      ];
    });
    free.forEach((f, n) => {
      const unit = free.map((_, i) => (i === n ? 1 : 0));
      const trust = 4 * worst;
      rows.push(
        { a: unit, w: 0, b: Math.max(0, Math.min(trust, f.hi * f.scale)) },
        {
          a: unit.map((v) => -v),
          w: 0,
          b: Math.max(0, Math.min(trust, -f.lo * f.scale)),
        },
      );
    });
    const z = minimize(rows, free.length);
    if (!z) return null;
    const d = [0, 0, 0];
    free.forEach((f, n) => {
      d[f.k] = (z[n] as number) / f.scale;
    });
    p = {
      pixelsPerUnit: clamp(
        p.pixelsPerUnit + (d[0] as number),
        ...(bounds.ppu as [number, number]),
      ),
      elevation: clamp(
        p.elevation + (d[1] as number),
        ...(bounds.elevation as [number, number]),
      ),
      azimuth: d[2] ? wrap(p.azimuth + (d[2] as number)) : p.azimuth,
    };
  }
}

/**
 * Candidates, one per set of integer steps that a profile within the bounds realizes to the
 * tolerance. The horizontal pixel components are enumerated as integers over everything the bounds
 * and tolerance allow, then the vertical screen component of one horizontal step. Each candidate is
 * the exact solution for those integers where it lies within the bounds; otherwise (a bound or an
 * interval makes it miss) the free parameters are refined within the bounds. Every candidate passes
 * validateProfile.
 *
 * None of the eliminations on the way is proven to be safe for a free parameter (widened integer
 * ranges, rounding of the dependent components, clamping, the far-from-an-integer prefilter which
 * is weak near a pole, and the local refinement), so such a search is never reported complete.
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
  // The largest scale must be representable; the smallest is clipped to what can be.
  const top = pixelsPerUnit.desired + pixelsPerUnit.deviation;
  checkRepresentable(top, intervals, tolerance);
  const floor = Math.max(
    SMALLEST,
    (2.5 * tolerance) / Math.min(...lengths(intervals)),
  );
  const ppu = [
    Math.min(
      top,
      Math.max(pixelsPerUnit.desired - pixelsPerUnit.deviation, floor),
    ),
    top,
  ] as const;
  const range = [
    Math.max(-90, elevation.desired - elevation.deviation),
    Math.min(90, elevation.desired + elevation.deviation),
  ] as const;
  const turn = Math.min(180, azimuth.deviation);
  const bounds: Bounds = {
    ppu,
    elevation: range,
    azimuth: wrap(azimuth.desired),
    turn,
  };
  const result = (
    candidates: readonly SearchCandidate[],
    complete: boolean,
  ): SearchResult => ({
    status: candidates.length ? "found" : complete ? "none" : "inconclusive",
    complete,
    bounds: {
      pixelsPerUnit: bounds.ppu,
      elevation: range,
      azimuth: { desired: bounds.azimuth, deviation: turn },
    },
    intervals,
    tolerancePx: tolerance,
    candidates,
  });
  // With every parameter fixed there is one profile to decide, and validation decides it.
  if ([pixelsPerUnit, elevation, azimuth].every((a) => a.deviation === 0)) {
    const check = validateProfile(
      {
        pixelsPerUnit: pixelsPerUnit.desired,
        elevation: clean(elevation.desired),
        azimuth: bounds.azimuth,
      },
      intervals,
      tolerance,
    );
    const deviation = { pixelsPerUnit: 0, elevation: 0, azimuth: 0 };
    return result(
      check.compatible ? [{ ...check, deviation, score: 0 }] : [],
      true,
    );
  }
  const sines = [Math.sin(range[0] * RAD), Math.sin(range[1] * RAD)] as const;
  const near = tolerance * REFINE_FACTOR;
  const nearInteger = (v: number) => Math.abs(v - Math.round(v)) <= near;

  let visited = 0;
  const spend = (n: number) => {
    visited += Math.max(0, n);
    if (!(visited <= MAX_COMBINATIONS))
      throw new ProjectionUnsupportedError(
        `the bounds allow more than ${MAX_COMBINATIONS} integer combinations; narrow the scale or azimuth deviation, or shorten the intervals`,
      );
  };
  /** Integers within the tolerance (and refinement reach) of [lo, hi]. */
  const integers = (lo: number, hi: number): [number, number] => [
    Math.ceil(lo - near),
    Math.floor(hi + near),
  ];

  // Horizontal pixel components (a1 of the X step, a2 of the Z step) with their scale and azimuth.
  const horizontal: { p: number; a: number; a1: number; a2: number }[] = [];
  const consider = (a1: number, a2: number, p: number, derived: number) => {
    const scale = clamp(settle(p, pixelsPerUnit.desired), ...bounds.ppu);
    const offset = angle(derived, azimuth.desired);
    const a =
      turn === 0
        ? bounds.azimuth
        : Math.abs(offset) <= turn
          ? derived
          : wrap(azimuth.desired + clamp(offset, -turn, turn));
    // Unmoved values reproduce (a1, a2) exactly; only a fixed or clamped one needs the check.
    if (turn === 0 || scale !== p || a !== derived) {
      const basis = cameraBasis(a, 0);
      const x = intervals.x * scale * basis.R[0];
      const z = intervals.z * scale * basis.R[2];
      if (Math.abs(x - a1) > near || Math.abs(z - a2) > near) return;
    }
    horizontal.push({ p: scale, a, a1, a2 });
  };
  if (turn === 0) {
    const basis = cameraBasis(bounds.azimuth, 0);
    const [cos, sin] = [basis.R[0], -basis.R[2]];
    const alongX = Math.abs(cos) * intervals.x >= Math.abs(sin) * intervals.z;
    // The larger component is enumerated; it fixes the scale and the other one.
    const factor = alongX ? intervals.x * cos : -intervals.z * sin;
    const ends = [bounds.ppu[0] * factor, bounds.ppu[1] * factor] as const;
    const [from, to] = integers(Math.min(...ends), Math.max(...ends));
    spend(to - from + 1);
    for (let n = from; n <= to; n++) {
      const p = clamp(n / factor, ...bounds.ppu);
      const a1 = alongX ? n : clean(Math.round(intervals.x * p * cos));
      const a2 = alongX ? clean(Math.round(-intervals.z * p * sin)) : n;
      consider(a1, a2, n / factor, bounds.azimuth);
    }
  } else {
    const [n1, n2] = [
      Math.floor(ppu[1] * intervals.x + near),
      Math.floor(ppu[1] * intervals.z + near),
    ];
    spend((2 * n1 + 1) * (2 * n2 + 1));
    const slack = (2 * near) / Math.min(intervals.x, intervals.z);
    for (let a1 = -n1; a1 <= n1; a1++)
      for (let a2 = -n2; a2 <= n2; a2++) {
        const u = a1 / intervals.x; // P cos A
        const w = -a2 / intervals.z; // P sin A
        const p = Math.hypot(u, w);
        // Cheap rejection of the many pairs far outside the scale bounds.
        if ((a1 || a2) && p >= ppu[0] - slack && p <= ppu[1] + slack)
          consider(a1, a2, p, wrap(Math.atan2(w, u) / RAD));
      }
  }

  const found = new Map<string, SearchCandidate>();
  for (const h of horizontal) {
    const basis = cameraBasis(h.a, 0);
    const [cos, sin] = [basis.R[0], -basis.R[2]];
    // b = factor * sin E for the horizontal step with the larger vertical screen component.
    const bx = intervals.x * h.p * sin;
    const bz = intervals.z * h.p * cos;
    const alongX = Math.abs(bx) >= Math.abs(bz);
    const factor = alongX ? bx : bz;
    const ends = [sines[0] * factor, sines[1] * factor] as const;
    const [from, to] = integers(Math.min(...ends), Math.max(...ends));
    spend(to - from + 1);
    for (let b = from; b <= to; b++) {
      const ratio = b / factor;
      const s =
        Math.abs(Math.abs(ratio) - 1) < 1e-12 ? Math.sign(ratio) : ratio;
      const derived = Math.asin(clamp(s, -1, 1)) / RAD;
      const e = clean(clamp(settle(derived, elevation.desired), ...range));
      const other = (alongX ? bz : bx) * Math.sin(e * RAD);
      const rise =
        intervals.y === undefined ? 0 : -intervals.y * h.p * Math.cos(e * RAD);
      // Far from every integer: no refinement within reach can make it compatible.
      if (!nearInteger(other) || !nearInteger(rise)) continue;
      const o = clean(Math.round(other));
      const target = [
        h.a1,
        alongX ? b : o,
        h.a2,
        alongX ? o : b,
        ...(intervals.y === undefined ? [] : [0, clean(Math.round(rise))]),
      ];
      const key = target.join();
      if (found.has(key)) continue;
      const check = fit(
        { pixelsPerUnit: h.p, elevation: e, azimuth: h.a },
        target,
        bounds,
        intervals,
        tolerance,
      );
      if (!check) continue;
      const got = check.profile;
      const deviation: Profile = {
        pixelsPerUnit: clean(got.pixelsPerUnit - pixelsPerUnit.desired),
        elevation: clean(got.elevation - elevation.desired),
        azimuth: clean(angle(got.azimuth, azimuth.desired)),
      };
      const share = (d: number, allowed: number) =>
        allowed > 0 ? d / allowed : 0;
      const score = Math.hypot(
        share(deviation.pixelsPerUnit, pixelsPerUnit.deviation),
        share(deviation.elevation, elevation.deviation),
        share(deviation.azimuth, turn),
      );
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
  return result(candidates, false);
}
