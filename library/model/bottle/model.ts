import {
  defineModel,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

/** Cross-sections seen from above; edit corners here. */
const BODY = `
  ..BBBB..
  .BBBBBB.
  BBBBBBBB
  BBBBBBBB
  BBBBBBBB
  BBBBBBBB
  .BBBBBB.
  ..BBBB..
`;
const SHOULDER = `
  ........
  ..BBBB..
  .BBBBBB.
  .BBBBBB.
  .BBBBBB.
  .BBBBBB.
  ..BBBB..
  ........
`;
const neck = (s: string) => `
  ........
  ........
  ........
  ...${s}${s}...
  ...${s}${s}...
  ........
  ........
  ........
`;
const shape = geometry({
  key: "bottle_shape",
  size: [8, 27, 8],
  cellCm: 1,
  palette: { B: slot("liquid"), N: slot("liquid"), C: slot("cap") },
  operations: [
    slices("y", [0, 17], BODY),
    slices("y", [18, 20], SHOULDER),
    slices("y", [21, 24], neck("N")),
    slices("y", [25, 26], neck("C")),
  ],
});

export const bottle = defineModel(
  {
    liquid_color: string({ default: "#4E8F5A" }),
    cap_color: string({ default: "#E8E4D8" }),
    label_color: string({ default: "#F2D04C" }),
    accent_color: string({ default: "#B23A30" }),
  },
  (p) => ({
    materials: { liquid: p.liquid_color, cap: p.cap_color },
    geometry: [shape],
    regions: [
      faceRegion("label", "front", [2, 5, 0], [4, 9, 8]),
      faceRegion("label_back", "back", [2, 5, 0], [4, 9, 8]),
    ],
    effects: [
      paint("label", p.label_color),
      paint("label", p.accent_color, [0, 3, 4, 5]),
      paint("label_back", p.label_color),
    ],
  }),
);
