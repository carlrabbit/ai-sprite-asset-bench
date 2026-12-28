// M0028-A4 join checks: the review compositions, a terraced arrangement of connected modules at
// different 50 cm origin heights around negative coordinates, and the lattice subset of each.

import { cameraBasis, project } from "../../src/preview/camera";
import { COMPOSITIONS, type Composition, type Placement } from "./compositions";
import { AZIMUTH, ELEVATION, PIXELS_PER_METRE } from "./view";

/** 4 m modules half a metre thick: neighbours 0.5 m apart in height still meet. */
const TERRACES: readonly Placement[] = [
  ...[
    [0, 0.5, 1, 0.5],
    [-0.5, 0, 0.5, 0],
    [-1, -0.5, 0, -0.5],
  ].flatMap((row, k) =>
    row.map((y, i): Placement => {
      const id = (i + k) % 2 ? "ground_earth_400" : "pad_400";
      return [id, -8 + 4 * i, y, -6 + 4 * k];
    }),
  ),
  // Free objects standing on those supports at positions off the placement interval.
  ["tree_dryland", -5.23, 0.5, -6.41],
  ["boulder_medium", -0.87, 1, -5.67],
  ["shrub_dry_a", 3.11, 0.5, -6.93],
  ["grass_dry_a", -7.77, -0.5, -2.09],
  ["boulder_small", -3.31, 0, -1.83],
  ["grass_dry_b", 0.19, 0.5, -2.71],
  ["shrub_dry_b", -5.59, -0.5, 1.77],
  ["grass_dry_a", 2.93, -0.5, 1.29],
];

export const LEVELS: Composition = {
  name: "levels",
  brief: "connected modules at heights -1 to 1 m in 50 cm steps, free objects",
  placements: TERRACES,
};

/** True when the origin projects to whole pixels under the common view. */
export function onLattice([, x, y, z]: Placement): boolean {
  const p = project(
    [x, y, z],
    [0, 0, 0],
    cameraBasis(AZIMUTH, ELEVATION),
    PIXELS_PER_METRE,
  );
  return (
    Math.abs(p.x - Math.round(p.x)) < 1e-6 &&
    Math.abs(p.y - Math.round(p.y)) < 1e-6
  );
}

export interface JoinScene {
  /** `<composition>` or `<composition>_grid` (its lattice placements only). */
  readonly key: string;
  readonly placements: readonly Placement[];
}

export const JOIN_SCENES: readonly JoinScene[] = [
  ...COMPOSITIONS,
  LEVELS,
].flatMap((c) => [
  { key: c.name, placements: c.placements },
  { key: `${c.name}_grid`, placements: c.placements.filter(onLattice) },
]);
