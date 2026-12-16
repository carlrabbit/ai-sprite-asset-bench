import { fill, geometry, model } from "ai-sprite-asset-bench/author";

const potatoShape = geometry({
  key: "potato_shape",
  size: [8, 6, 10],
  cellCm: 1,
  operations: [
    fill("#AB8153", { from: [2, 0, 2], to: [5, 0, 7] }),
    fill("#C09C68", { from: [1, 1, 1], to: [6, 4, 8] }),
    fill("#B28C5A", { from: [0, 2, 2], to: [7, 3, 7] }),
    fill("#BFA16D", { from: [2, 1, 0], to: [5, 3, 9] }),
    fill("#CCAD77", { from: [2, 5, 3], to: [5, 5, 7] }),
  ],
});
export const potato = model({ key: "potato", geometry: [potatoShape] });
// Broad layered leaves around compact pale heart; stepped tiers leave distinct lobes.
