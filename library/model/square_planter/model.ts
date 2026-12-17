import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
export const planter = model({
  key: "planter",
  pieces: [
    box("foot", [5, 0, 5], [45, 4, 45], "#8B7355"),
    box("base", [0, 4, 0], [55, 4, 55], "#A68864"),
    box("left", [0, 8, 0], [4, 30, 55], "#A68864"),
    box("right", [51, 8, 0], [4, 30, 55], "#A68864"),
    box("back", [4, 8, 0], [47, 30, 4], "#A68864"),
    box("front", [4, 8, 51], [47, 30, 4], "#A68864"),
    box("rim_l", [0, 38, 0], [5, 4, 55], "#C09D73"),
    box("rim_r", [50, 38, 0], [5, 4, 55], "#C09D73"),
    box("rim_b", [5, 38, 0], [45, 4, 5], "#C09D73"),
    box("rim_f", [5, 38, 50], [45, 4, 5], "#C09D73"),
    box("soil", [4, 8, 4], [47, 28, 47], "#584B39"),
    ...(
      [
        [10, 11, 18],
        [31, 13, 28],
        [20, 32, 22],
      ] as const
    ).flatMap(([x, z, h], i) => [
      box(`stem_${i}`, [x, 36, z], [3, h, 3], "#416746"),
      box(`leaf_a_${i}`, [x - 5, 44, z - 3], [12, 7, 10], "#5E8B50"),
      box(`leaf_b_${i}`, [x - 2, 49, z], [10, 6, 12], "#7FA05D"),
      box(`leaf_c_${i}`, [x, 36 + h, z - 3], [8, 5, 8], "#A2B574"),
    ]),
  ],
});
