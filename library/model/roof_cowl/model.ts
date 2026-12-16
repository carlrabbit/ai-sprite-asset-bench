import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "roof_cowl",
  pieces: [
    part("flashing", [0, 0, 0], [46, 3, 46], "#8B9584"),
    part("flue", [9, 3, 9], [28, 38, 28], "#A7A99A"),
    part("collar", [6, 41, 6], [34, 4, 34], "#647369"),
    ...(
      [
        [8, 8],
        [33, 8],
        [8, 33],
        [33, 33],
      ] as const
    ).map(([x, z], i) =>
      part(`hood_post_${i}`, [x, 45, z], [5, 10, 5], "#788B82"),
    ),
    part("screen", [12, 45, 12], [22, 3, 22], "#3D524A"),
    part("hood", [2, 55, 2], [42, 5, 42], "#84988D"),
    part("hood_crown", [6, 60, 6], [34, 3, 34], "#ACB7A4"),
  ],
});
