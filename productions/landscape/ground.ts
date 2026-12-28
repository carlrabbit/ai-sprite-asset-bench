// Ground and material transitions. Tiles are centred on their origin, upper datum y = 0 with a
// 50 cm foundation below. A boundary crosses tile edges exactly at their midpoints and wanders by at
// most 30 cm inside, so every straight, corner and homogeneous tile shares the same edge
// signatures. Rotated configurations are separate assets (`_r90` ...), turned about +Y.

import { model, physicalAsset } from "ai-sprite-asset-bench/author";
import { component, frame, Mass, noise, support } from "./kit";

export type GroundKind = "earth" | "sand" | "basalt" | "grass" | "gravel";

export type Turn = 0 | 1 | 2 | 3;

/**
 * Turns a cell (x,z) of a tile centred on the origin by quarter turns of positive yaw about +Y
 * (+X goes to -Z, +Z goes to +X), matching the consumer's yaw sign.
 */
export const turnCell = (x: number, z: number, t: Turn): [number, number] => {
  let [a, b] = [x, z];
  for (let i = 0; i < t; i++) [a, b] = [b, -a - 1];
  return [a, b];
};

export type Boundary =
  | { readonly form: "uniform" }
  /** b where x < 0: boundary crosses the z = -100 and z = +100 edges at their midpoints. */
  | { readonly form: "straight" }
  /** b in the quadrant x < 0, z < 0: boundary crosses two adjacent edges at midpoints. */
  | { readonly form: "corner" };

/** Ragged boundary offset in cells at position `i` (cells from an edge), zero near edges. */
const ragged = (i: number, n: number, seed: number): number => {
  const d = Math.min(i, n - 1 - i);
  if (d < 2) return 0;
  const coarse = noise(Math.floor(i / 3), seed) - 0.5;
  const fine = noise(i, seed, 7) - 0.5;
  const reach = Math.min(d - 1, 3);
  const value = Math.round(coarse * 6 + fine * 2.4);
  return Math.max(-reach, Math.min(reach, value));
};

export interface TileSpec {
  readonly name: string;
  readonly a: GroundKind;
  readonly b?: GroundKind;
  readonly boundary?: Boundary["form"];
  readonly turn?: Turn;
  readonly sizeCm?: 200 | 400 | 800;
  /** [x, z] of this tile's origin in the material fields, cm (see `Mass.build`). */
  readonly phaseCm?: readonly [number, number];
  /** Selects another interior shape of the boundary; edge crossings are unaffected. */
  readonly interior?: number;
  /**
   * [x, z] shift of the cells away from the asset origin, cm. Only the disposable raster control
   * uses it (`seams_control.ts`); delivered tiles are centred on their origin.
   */
  readonly shiftCm?: readonly [number, number];
}

export function groundAsset(spec: TileSpec) {
  const size = spec.sizeCm ?? 200;
  const n = size / 10;
  const half = n / 2;
  const form = spec.boundary ?? "uniform";
  const turn = spec.turn ?? 0;
  const interior = (spec.interior ?? 0) * 14;
  const [sx, sz] = spec.shiftCm ?? [0, 0];
  const mass = new Mass();
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++) {
      // Canonical (untouched) cell coordinates, then turned.
      const cx = i - half;
      const cz = k - half;
      let other = false;
      if (form === "straight") other = cx < ragged(k, n, 3 + interior);
      else if (form === "corner") {
        const xa = k < half ? ragged(k, half, 5 + interior) : 0;
        const za = i < half ? ragged(i, half, 9 + interior) : 0;
        other = cx < xa && cz < za;
      }
      const kind = other ? (spec.b ?? spec.a) : spec.a;
      const [x, z] = turnCell(cx, cz, turn);
      for (let y = -5; y < 0; y++)
        mass.set(
          x + sx / 10,
          y,
          z + sz / 10,
          y === -1 ? kind : "soilFace",
          y === -1 ? kind : "soilFace",
        );
    }
  // Exposed soil faces are layered: a darker seam near the base.
  const built = mass.build(
    "g",
    (facing, [, y], finish) =>
      facing !== "top" && y <= -4 ? "soilFaceDark" : finish,
    spec.phaseCm,
  );
  const h = size / 2;
  return physicalAsset({
    key: spec.name,
    model: model({
      key: spec.name,
      children: [component(spec.name, "ground", built)],
      regions: [
        support("top", sx - h, sx + h, 0, sz - h, sz + h),
        frame("north", [sx + 0, 0, sz + -h]),
        frame("south", [sx + 0, 0, sz + h]),
        frame("west", [sx + -h, 0, sz + 0]),
        frame("east", [sx + h, 0, sz + 0]),
      ],
    }),
  });
}
