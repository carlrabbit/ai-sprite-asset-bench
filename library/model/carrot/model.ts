import { fill, geometry, model } from "ai-sprite-asset-bench/author";

/** Carrot, 23 cm tapered root (tip +Z) with a three-part green stalk; green stalk is real geometry. */
const carrotShape = geometry({
  key: "carrot_shape",
  size: [8, 6, 23],
  cellCm: 1,
  operations: [
    fill("#D9823B", { from: [2, 0, 5], to: [5, 3, 11] }),
    fill("#E59746", { from: [2, 0, 12], to: [4, 2, 17] }),
    fill("#C97035", { from: [3, 1, 18], to: [4, 2, 21] }),
    fill("#C97035", { from: [3, 1, 22], to: [3, 1, 22] }),
    fill("#4E7847", { from: [3, 1, 0], to: [4, 2, 5] }),
    fill("#638C4C", { from: [1, 2, 1], to: [2, 3, 5] }),
    fill("#3D6F40", { from: [5, 2, 2], to: [6, 4, 5] }),
  ],
});

export const carrot = model({ key: "carrot", geometry: [carrotShape] });
