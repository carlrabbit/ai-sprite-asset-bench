// Conservative binary coverage of convex polygons on a unit cell lattice. A cell is set exactly
// when it shares positive area with a polygon; contact along an edge or at a corner is not
// coverage. Coordinates are in cell units (cell (i, k) is [i, i+1] x [k, k+1]). Pure.

import { MAX_BUFFER_BYTES } from "../domain/representation";

export type P2 = readonly [number, number];

/**
 * Overlap narrower than this (in cells) is floating-point residue of transforms, not area: a
 * rectangle rotated onto a grid line must not spill into the neighboring cells.
 */
export const CELL_TOLERANCE = 1e-6;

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

/** Whether a hull has area: its narrowest width exceeds the tolerance. */
function solid(hull: readonly P2[], tolerance: number): boolean {
  if (hull.length < 3) return false;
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
 * `maxBytes` bounds the RGBA image the mask becomes.
 */
export function rasterUnion(
  shapes: readonly (readonly P2[])[],
  tolerance = CELL_TOLERANCE,
  maxBytes = MAX_BUFFER_BYTES,
): CellMask {
  const hulls = shapes.map(convexHull).filter((h) => solid(h, tolerance));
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
  const left = Math.floor(x0 + tolerance);
  const top = Math.floor(y0 + tolerance);
  const width = Math.ceil(x1 - tolerance) - left;
  const height = Math.ceil(y1 - tolerance) - top;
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
    const from = Math.floor(Math.min(...ys) + tolerance);
    const to = Math.ceil(Math.max(...ys) - tolerance);
    for (let k = from; k < to; k++) {
      const extent = stripExtent(h, k + tolerance, k + 1 - tolerance);
      if (!extent) continue;
      const i0 = Math.floor(extent[0] + tolerance) - left;
      const i1 = Math.ceil(extent[1] - tolerance) - left;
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
