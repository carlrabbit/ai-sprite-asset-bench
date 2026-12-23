// Conservative binary coverage of convex polygons on a unit cell lattice. A cell is set exactly
// when it shares positive area with a polygon; contact along an edge or at a corner is not
// coverage. Coordinates are in lattice units (cell (i, k) is [i, i+1] x [k, k+1]). Pure.
//
// Numerical policy. Coordinates arrive with a small uncertainty, so a value that should lie on a
// grid line may sit beside it. A coordinate within that uncertainty of a grid line is moved onto
// the line; every other coordinate is used as it is and the overlap test is then exact. Nothing
// is eroded: an overlap deeper than the uncertainty is always covered, however narrow. Limits:
// overlap or polygon width at or below the uncertainty is indistinguishable from contact and
// covers nothing. A nearly grid-parallel edge amplifies the uncertainty of where it crosses the
// line by its run over rise.

import { MAX_BUFFER_BYTES } from "../domain/representation";

export type P2 = readonly [number, number];

/**
 * Uncertainty of an authored or evaluated position, meters: lowering records bone-local positions
 * and angles rounded to 1e-9, and manifests state positions to 1e-9.
 */
export const SPATIAL_RESOLUTION_METERS = 2e-9;
/** Double precision arithmetic of transforms and projections, relative to the coordinate. */
const ARITHMETIC_ULPS = 64 * Number.EPSILON;

const toleranceAt = (v: number, uncertainty: number): number =>
  uncertainty + ARITHMETIC_ULPS * Math.abs(v);

/** The grid line `v` is indistinguishable from, else `v` itself. */
export function snapToLattice(v: number, uncertainty: number): number {
  const line = Math.round(v);
  return Math.abs(v - line) <= toleranceAt(v, uncertainty) ? line : v;
}

export class RasterRangeError extends Error {}

const cross = (o: P2, a: P2, b: P2): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Convex hull (monotone chain), counterclockwise in (x, y), without repeated points. */
export function convexHull(points: readonly P2[]): P2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly P2[]): P2[] => {
    const out: P2[] = [];
    for (const p of list) {
      while (
        out.length >= 2 &&
        cross(out[out.length - 2] as P2, out[out.length - 1] as P2, p) <= 0
      )
        out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Whether a hull has area: its narrowest width exceeds the uncertainty. */
function solid(hull: readonly P2[], uncertainty: number): boolean {
  if (hull.length < 3) return false;
  const tolerance = Math.max(
    ...hull.map(([x, y]) =>
      toleranceAt(Math.max(Math.abs(x), Math.abs(y)), uncertainty),
    ),
  );
  return hull.every((a, i) => {
    const b = hull[(i + 1) % hull.length] as P2;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length <= tolerance) return true;
    return hull.some((p) => cross(a, b, p) / length > tolerance);
  });
}

/** x extent of the hull within the horizontal strip [y0, y1], or null when it misses it. */
function stripExtent(
  hull: readonly P2[],
  y0: number,
  y1: number,
): [number, number] | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  const take = (x: number): void => {
    min = Math.min(min, x);
    max = Math.max(max, x);
  };
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i] as P2;
    const b = hull[(i + 1) % hull.length] as P2;
    if (a[1] >= y0 && a[1] <= y1) take(a[0]);
    for (const y of [y0, y1])
      if ((a[1] - y) * (b[1] - y) < 0)
        take(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
  }
  return min <= max ? [min, max] : null;
}

/** A tightly cropped binary mask; `offset` is the lattice index of its top-left cell. */
export interface CellMask {
  readonly offset: readonly [number, number];
  readonly width: number;
  readonly height: number;
  /** Number of set cells. */
  readonly cells: number;
  /** width * height bytes, row major, 0 or 1. */
  readonly mask: Uint8Array;
}

export const EMPTY_MASK: CellMask = {
  offset: [0, 0],
  width: 0,
  height: 0,
  cells: 0,
  mask: new Uint8Array(0),
};

/**
 * The union of the convex hulls of each point set. Point sets without area contribute nothing.
 * `uncertainty` is that of the coordinates, in lattice units (default: unit cells of 1 m).
 * `maxBytes` bounds the RGBA image the mask becomes.
 */
export function rasterUnion(
  shapes: readonly (readonly P2[])[],
  uncertainty = SPATIAL_RESOLUTION_METERS,
  maxBytes = MAX_BUFFER_BYTES,
): CellMask {
  if (!(uncertainty < 0.25))
    throw new RasterRangeError(
      "the lattice is finer than the precision of the coordinates",
    );
  const snap = (v: number): number => snapToLattice(v, uncertainty);
  const hulls = shapes
    .map((points) => convexHull(points.map(([x, y]): P2 => [snap(x), snap(y)])))
    .filter((h) => solid(h, uncertainty));
  if (hulls.length === 0) return EMPTY_MASK;
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const h of hulls)
    for (const [x, y] of h) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  const left = Math.floor(x0);
  const top = Math.floor(y0);
  const width = Math.ceil(x1) - left;
  const height = Math.ceil(y1) - top;
  if (
    ![left, top, width, height].every(Number.isSafeInteger) ||
    width * height * 4 > maxBytes
  )
    throw new RasterRangeError(
      `the map needs ${width} x ${height} cells, more than one image buffer of ${maxBytes} bytes can hold`,
    );
  if (width <= 0 || height <= 0) return EMPTY_MASK;
  const full = new Uint8Array(width * height);
  let minI = width;
  let maxI = -1;
  let minK = height;
  let maxK = -1;
  for (const h of hulls) {
    const ys = h.map((p) => p[1]);
    const from = Math.floor(Math.min(...ys));
    const to = Math.ceil(Math.max(...ys));
    for (let k = from; k < to; k++) {
      // the row overlaps the hull's height with positive length, so the closed strip's x
      // extent is that of the open strip; crossings are snapped like vertices
      const extent = stripExtent(h, k, k + 1);
      if (!extent) continue;
      const i0 = Math.floor(snap(extent[0])) - left;
      const i1 = Math.ceil(snap(extent[1])) - left;
      if (i1 <= i0) continue;
      const row = k - top;
      full.fill(1, row * width + i0, row * width + i1);
      minI = Math.min(minI, i0);
      maxI = Math.max(maxI, i1 - 1);
      minK = Math.min(minK, row);
      maxK = Math.max(maxK, row);
    }
  }
  if (maxI < 0) return EMPTY_MASK;
  const w = maxI - minI + 1;
  const hgt = maxK - minK + 1;
  const mask = new Uint8Array(w * hgt);
  let cells = 0;
  for (let y = 0; y < hgt; y++) {
    const at = (y + minK) * width + minI;
    mask.set(full.subarray(at, at + w), y * w);
  }
  for (const v of mask) cells += v;
  return {
    offset: [left + minI, top + minK],
    width: w,
    height: hgt,
    cells,
    mask,
  };
}

/** The stored image of a mask: set cells opaque white, everything else zero. */
export function maskRgba(m: CellMask): Uint8Array {
  const rgba = new Uint8Array(m.width * m.height * 4);
  for (let i = 0; i < m.mask.length; i++)
    if (m.mask[i]) rgba.fill(255, i * 4, i * 4 + 4);
  return rgba;
}
