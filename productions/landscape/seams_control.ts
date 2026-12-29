// Disposable raster control of M0028-A1, never published: the four earth tiles of one 4 x 4 m block
// with their geometry authored in place around a shared origin. Their sprites therefore share one
// pixel lattice, which no independent placement of the delivered tiles can.

import { groundAsset } from "./ground";

/** Tile centres of the block in cm, in the order of the delivered variants a..d. */
export const BLOCK = {
  a: [-100, -100],
  b: [100, -100],
  c: [-100, 100],
  d: [100, 100],
} as const;

export const ASSETS = Object.entries(BLOCK).map(([variant, shiftCm]) =>
  groundAsset({
    name: `control_${variant}`,
    a: "earth",
    // The block phase: every cell shows what the delivered variant shows at its placement.
    phaseCm: [100, 100],
    shiftCm,
  }),
);
