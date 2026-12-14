// Pure camera basis and origin-relative pixel framing for the orthographic production contract
// (docs/specs/sprite-production.md, "Projection and registration"). Host independent: physical
// units in, integer pixel lattice out. No Blockbench units, no rendering.

export type Vec3 = readonly [number, number, number];

export interface CameraBasis {
  /** From the scene origin toward the camera. The camera looks along -C. */
  readonly C: Vec3;
  /** Screen right. */
  readonly R: Vec3;
  /** Screen up (C x R). */
  readonly U: Vec3;
}

/** sin/cos in degrees that are exact at multiples of 90 (no 6e-17 residue on the lattice). */
function exactTrig(deg: number): { sin: number; cos: number } {
  const r = ((deg % 360) + 360) % 360;
  if (r === 0) return { sin: 0, cos: 1 };
  if (r === 90) return { sin: 1, cos: 0 };
  if (r === 180) return { sin: 0, cos: -1 };
  if (r === 270) return { sin: -1, cos: 0 };
  const rad = (deg * Math.PI) / 180;
  return { sin: Math.sin(rad), cos: Math.cos(rad) };
}

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clean = (v: number): number => (v === 0 ? 0 : v); // no negative zero

/**
 * C = (sin a cos e, sin e, cos a cos e), R = (cos a, 0, -sin a), U = C x R. At e = +-90 C is the
 * exact pole vector and azimuth only rotates the image about the viewing axis.
 */
export function cameraBasis(
  azimuthDegrees: number,
  elevationDegrees: number,
): CameraBasis {
  const a = exactTrig(azimuthDegrees);
  const pole = Math.abs(elevationDegrees) === 90;
  const C: Vec3 = pole
    ? [0, Math.sign(elevationDegrees), 0]
    : (() => {
        const e = exactTrig(elevationDegrees);
        return [a.sin * e.cos, e.sin, a.cos * e.cos] as Vec3;
      })();
  const R: Vec3 = [a.cos, 0, -a.sin];
  const U = cross(C, R);
  const fix = (v: Vec3): Vec3 => [clean(v[0]), clean(v[1]), clean(v[2])];
  return { C: fix(C), R: fix(R), U: fix(U) };
}

/** Pixel position of world point P relative to origin O: x right, y down, physical units to pixels. */
export function project(
  p: Vec3,
  origin: Vec3,
  basis: CameraBasis,
  pixelsPerUnit: number,
): { x: number; y: number } {
  const d: Vec3 = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
  return {
    x: clean(dot(d, basis.R) * pixelsPerUnit),
    y: clean(-dot(d, basis.U) * pixelsPerUnit),
  };
}

/** Integer pixel rectangle on the origin-relative lattice; (x, y) is the top-left offset from the origin. */
export interface Crop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Coordinates this close to an integer are that integer (float noise from matrix products). */
export const LATTICE_EPSILON = 1e-4;

const snapFloor = (v: number): number => Math.floor(v + LATTICE_EPSILON);
const snapCeil = (v: number): number => Math.ceil(v - LATTICE_EPSILON);

/**
 * Crop bounds of projected points on the common lattice: floor of the minimum, ceil of the
 * maximum, plus an optional integer transparent padding on every side. No per-view fitting or
 * recentering: the same lattice (origin, scale) serves every view. Returns null when there is no
 * point, or a point is not finite; the caller decides how to report an empty preview.
 */
export function cropBounds(
  points: readonly Vec3[],
  origin: Vec3,
  basis: CameraBasis,
  pixelsPerUnit: number,
  padding = 0,
): Crop | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    const q = project(p, origin, basis, pixelsPerUnit);
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return null;
    minX = Math.min(minX, q.x);
    maxX = Math.max(maxX, q.x);
    minY = Math.min(minY, q.y);
    maxY = Math.max(maxY, q.y);
  }
  const x = snapFloor(minX) - padding;
  const y = snapFloor(minY) - padding;
  const width = snapCeil(maxX) + padding - x;
  const height = snapCeil(maxY) + padding - y;
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

export interface ViewSpec {
  readonly index: number;
  readonly name: string;
  readonly azimuth: number;
}

/**
 * Standardized orientation views: front, left, back, right at azimuth 0, 90, 180, 270 and
 * elevation 0, independent of any production profile.
 */
export const ORIENTATION_ELEVATION = 0;
export const ORIENTATION_VIEWS: readonly ViewSpec[] = [
  { index: 0, name: "front", azimuth: 0 },
  { index: 1, name: "left", azimuth: 90 },
  { index: 2, name: "back", azimuth: 180 },
  { index: 3, name: "right", azimuth: 270 },
];
/** Suggested inspection scale: not a product constraint. */
export const ORIENTATION_DEFAULT_PPU = 64;

/** Common depth range for a view: visibility near/far from the scene itself, not the profile's depth quantization. */
export function depthExtent(
  points: readonly Vec3[],
  origin: Vec3,
  basis: CameraBasis,
): { min: number; max: number } | null {
  if (points.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    const d = dot(
      [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]],
      basis.C,
    );
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  return { min, max };
}
