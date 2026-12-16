import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const graphite = "#303B3B";
const oak = "#B98C52";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
export const bench = model({
  key: "bench",
  pieces: [
    ...[8, 132].flatMap((x, i) => [
      box(`foot_${i}`, [x, 0, 3], [10, 8, 42], graphite),
      box(`seat_support_${i}`, [x, 8, 8], [10, 34, 32], graphite),
      box(`back_support_${i}`, [x, 42, 4], [10, 44, 6], graphite),
    ]),
    ...[7, 19, 31].map((z, i) =>
      box(`seat_${i}`, [0, 42, z], [150, 5, 10], oak),
    ),
    ...[55, 69].map((y, i) => box(`back_${i}`, [0, y, 5], [150, 10, 5], oak)),
    box("arm_l", [5, 47, 10], [5, 18, 30], graphite),
    box("arm_r", [140, 47, 10], [5, 18, 30], graphite),
  ],
});
