import { fill, geometry, model } from "ai-sprite-asset-bench/author";

/** Lettuce head, 14x12x14 cm: layered green lobes around a compact pale heart. No solid cube. */
const lettuceShape = geometry({
  key: "lettuce_shape",
  size: [14, 12, 14],
  cellCm: 1,
  operations: [
    fill("#416F46", { from: [3, 0, 3], to: [10, 2, 10] }),
    fill("#527E49", { from: [1, 3, 3], to: [12, 5, 10] }),
    fill("#608C50", { from: [3, 3, 1], to: [10, 5, 12] }),
    fill("#497744", { from: [0, 5, 4], to: [4, 7, 9] }),
    fill("#78A35D", { from: [9, 5, 3], to: [13, 8, 8] }),
    fill("#658F4B", { from: [4, 5, 9], to: [10, 8, 13] }),
    fill("#7CA85C", { from: [3, 5, 0], to: [8, 8, 4] }),
    fill("#94B56A", { from: [3, 6, 3], to: [10, 9, 10] }),
    fill("#B0C983", { from: [5, 10, 4], to: [8, 11, 9] }),
  ],
});

export const lettuce = model({ key: "lettuce", geometry: [lettuceShape] });
