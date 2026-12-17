import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const graphite = "#303B3B";
const metal = "#A6B1B0";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
export const vent = model({
  key: "vent",
  pieces: [
    box("flashing", [0, 0, 0], [45, 3, 45], metal),
    box("stack", [8, 3, 8], [29, 106, 29], "#778580"),
    box("flange", [5, 109, 5], [35, 4, 35], graphite),
    ...(
      [
        [7, 7],
        [34, 7],
        [7, 34],
        [34, 34],
      ] as const
    ).map(([x, z], i) => box(`spacer_${i}`, [x, 113, z], [4, 9, 4], metal)),
    box("hood", [2, 122, 2], [41, 4, 41], "#A5ADAA"),
    box("hood_top", [7, 126, 7], [31, 4, 31], "#C1C7BE"),
  ],
});
