import {
  defineModel,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

/** Cross-sections along the loaf's length (X): columns Z, rows from top to bottom. */
const PROFILE = `
  ...CCCCCC...
  .CCCCCCCCCC.
  CCCCCCCCCCCC
  CCCCCCCCCCCC
  CCCCCCCCCCCC
  CCCCCCCCCCCC
  CCCCCCCCCCCC
  CCCCCCCCCCCC
  CCCCCCCCCCCC
  CCCCCCCCCCCC
  .CCCCCCCCCC.
`;
const SCORE = PROFILE.replace("...CCCCCC...", "...SSSSSS...").replace(
  ".CCCCCCCCCC.",
  ".CSSSSSSSSC.",
);
const END = `
  ............
  ...CCCCCC...
  .CCCCCCCCCC.
  .CCCCCCCCCC.
  .CCCCCCCCCC.
  .CCCCCCCCCC.
  .CCCCCCCCCC.
  .CCCCCCCCCC.
  .CCCCCCCCCC.
  .CCCCCCCCCC.
  ............
`;
const shape = geometry({
  key: "loaf_shape",
  size: [26, 11, 12],
  cellCm: 1,
  palette: { C: slot("crust"), S: slot("crumb") },
  operations: [
    slices("x", [1, 24], PROFILE),
    slices("x", 0, END),
    slices("x", 25, END),
    slices("x", [6, 7], SCORE),
    slices("x", [12, 13], SCORE),
    slices("x", [18, 19], SCORE),
  ],
});

export const breadLoaf = defineModel(
  {
    crust_color: string({ default: "#B7772F" }),
    crumb_color: string({ default: "#E8C98E" }),
  },
  (p) => ({
    materials: { crust: p.crust_color, crumb: p.crumb_color },
    geometry: [shape],
  }),
);
