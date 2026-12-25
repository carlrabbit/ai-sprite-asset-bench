// Independent depth oracle: rays through pixel centers of the common lattice against the cuboids'
// exact corners (slab test), written apart from the product's renderer. The ray parameter is the
// physical camera-axis depth: larger is nearer.

import type { Xyz } from "./spatial-oracle";

export interface RayBox {
  readonly owner: string;
  /** Eight corners, ordered by (x, y, z) bits with x the most significant. */
  readonly corners: readonly Xyz[];
}

export interface ViewBasis {
  readonly R: Xyz;
  readonly U: Xyz;
  readonly C: Xyz;
}

const dot = (a: Xyz, b: Xyz): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Xyz, b: Xyz): Xyz => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Nearest depth of every owner hit through the center of lattice pixel (x, y). */
export function depthsAt(
  boxes: readonly RayBox[],
  basis: ViewBasis,
  pixelsPerUnit: number,
  x: number,
  y: number,
): Map<string, number> {
  const sx = (x + 0.5) / pixelsPerUnit;
  const sy = (y + 0.5) / pixelsPerUnit;
  const origin: Xyz = [
    sx * basis.R[0] - sy * basis.U[0],
    sx * basis.R[1] - sy * basis.U[1],
    sx * basis.R[2] - sy * basis.U[2],
  ];
  const out = new Map<string, number>();
  for (const box of boxes) {
    const at = box.corners[0] as Xyz;
    let near = Number.POSITIVE_INFINITY;
    let far = Number.NEGATIVE_INFINITY;
    for (const k of [4, 2, 1]) {
      const edge = sub(box.corners[k] as Xyz, at);
      const length = dot(edge, edge);
      const u0 = dot(sub(origin, at), edge) / length;
      const slope = dot(basis.C, edge) / length;
      if (Math.abs(slope) < 1e-12) {
        if (u0 < 0 || u0 > 1) near = Number.NEGATIVE_INFINITY;
        continue;
      }
      const a = (0 - u0) / slope;
      const b = (1 - u0) / slope;
      near = Math.min(near, Math.max(a, b));
      far = Math.max(far, Math.min(a, b));
    }
    if (near < far || !Number.isFinite(near)) continue;
    const have = out.get(box.owner);
    if (have === undefined || near > have) out.set(box.owner, near);
  }
  return out;
}
