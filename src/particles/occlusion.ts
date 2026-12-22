// The exact nearest depth of an opaque image of solid boxes, on the image's own lattice. The
// colors come from the native renderer; this only answers how near each covered pixel is, so
// translucent particles can be composited between opaque surfaces.

import type { Vec3 } from "../domain/math";
import type { CameraBasis } from "../preview/camera";
import {
  hit,
  type OpaqueLayer,
  pixelPoint,
  pixelRect,
  type Slab,
  slabOf,
} from "./composite";
import { ParticleError } from "./types";

/** Coverage tolerance of rasterization against the analytic box, in pixels. */
const EDGE = 0.02;

/** A box given by its corners, ordered index = 4*x + 2*y + z (0 = low, 1 = high per axis). */
function slabOfCorners(c: readonly Vec3[], basis: CameraBasis): Slab {
  const at = (i: number): Vec3 => c[i] as Vec3;
  const sub = (a: Vec3, b: Vec3): Vec3 => [
    a[0] - b[0],
    a[1] - b[1],
    a[2] - b[2],
  ];
  const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const edges = [sub(at(4), at(0)), sub(at(2), at(0)), sub(at(1), at(0))];
  const half = edges.map((e) => Math.hypot(...e) / 2);
  const axes = edges.map((e, k) => {
    // a flat box still has a normal: that of the two other edges
    const v =
      (half[k] as number) > 0
        ? e
        : cross(edges[(k + 1) % 3] as Vec3, edges[(k + 2) % 3] as Vec3);
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l] as const;
  }) as [Vec3, Vec3, Vec3];
  const center = [0, 1, 2].map(
    (i) => ((at(0)[i] as number) + (at(7)[i] as number)) / 2,
  ) as unknown as Vec3;
  return slabOf(center, axes, half as unknown as Vec3, basis);
}

export function opaqueLayer(input: {
  readonly image: {
    readonly rgba: Uint8ClampedArray;
    readonly width: number;
    readonly height: number;
    readonly offset: readonly [number, number];
  };
  /** Corners of every box of the image, in the order `slabOfCorners` expects. */
  readonly boxes: readonly (readonly Vec3[])[];
  readonly basis: CameraBasis;
  readonly pixelsPerUnit: number;
}): OpaqueLayer {
  const { image, basis, pixelsPerUnit: ppu } = input;
  const { width, height, rgba } = image;
  const [ox, oy] = image.offset;
  const crop = { x: ox, y: oy, width, height };
  const depth = new Float64Array(width * height).fill(-Infinity);
  const covered = (i: number): boolean => rgba[i * 4 + 3] !== 0;
  const slabs = input.boxes.map((corners) => ({
    slab: slabOfCorners(corners, basis),
    rect: pixelRect(corners, basis, ppu, crop),
  }));
  const pass = (grow: number, only?: ReadonlySet<number>): void => {
    for (const { slab, rect } of slabs) {
      const [x0, y0, x1, y1] = rect;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = y * width + x;
          if (!covered(i) || (only && !only.has(i))) continue;
          const h = hit(slab, pixelPoint(basis, ppu, ox + x, oy + y), grow);
          if (h && h.d > (depth[i] as number)) depth[i] = h.d;
        }
    }
  };
  const missed = (): Set<number> => {
    const out = new Set<number>();
    for (let i = 0; i < depth.length; i++)
      if (covered(i) && depth[i] === -Infinity) out.add(i);
    return out;
  };
  pass(0);
  let rest = missed();
  if (rest.size > 0) {
    pass(EDGE / ppu, rest);
    rest = missed();
  }
  for (const i of rest) {
    // a rasterized edge pixel just outside its box takes the nearest neighbouring surface
    const x = i % width;
    const y = (i - x) / width;
    let edge = false;
    let best = -Infinity;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const n = ny * width + nx;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || !covered(n))
        edge = true;
      else best = Math.max(best, depth[n] as number);
    }
    if (!edge || best === -Infinity)
      throw new ParticleError(
        "preview.occlusion-mismatch",
        `the opaque context covers pixel (${ox + x}, ${oy + y}) where none of its boxes is; no depth can be given to it`,
      );
    depth[i] = best;
  }
  return { rgba, width, height, offset: image.offset, depth };
}
