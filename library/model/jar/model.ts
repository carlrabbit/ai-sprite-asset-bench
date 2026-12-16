import {
  defineModel,
  geometry,
  slices,
  slot,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

const GLASS = `
  ..GGGGG..
  .GGGGGGG.
  GGGGGGGGG
  GGGGGGGGG
  GGGGGGGGG
  GGGGGGGGG
  GGGGGGGGG
  .GGGGGGG.
  ..GGGGG..
`;
const LID = `
  .........
  ..LLLLL..
  .LLLLLLL.
  .LLLLLLL.
  .LLLLLLL.
  .LLLLLLL.
  .LLLLLLL.
  ..LLLLL..
  .........
`;
const shape = geometry({
  key: "jar_shape",
  size: [9, 13, 9],
  cellCm: 1,
  palette: { G: slot("contents"), L: slot("lid") },
  operations: [slices("y", [0, 10], GLASS), slices("y", [11, 12], LID)],
});

export const jar = defineModel(
  {
    contents_color: string({ default: "#A8323C" }),
    lid_color: string({ default: "#C9B27A" }),
    label_color: string({ default: "#F4EFE2" }),
  },
  (p) => ({
    materials: { contents: p.contents_color, lid: p.lid_color },
    geometry: [shape],
    regions: [faceRegion("label", "front", [2, 2, 0], [5, 6, 9])],
    effects: [
      paint("label", p.label_color),
      paint("label", p.contents_color, [1, 2, 4, 3]),
    ],
  }),
);
