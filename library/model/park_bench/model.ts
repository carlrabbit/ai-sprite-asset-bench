import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "park_bench",
  pieces: [
    ...[13, 131].flatMap((x) => [
      part(`foot_front_${x}`, [x, 0, 39], [10, 37, 7], "#42574F"),
      part(`foot_rear_${x}`, [x, 0, 6], [10, 37, 7], "#42574F"),
      part(`base_${x}`, [x, 33, 4], [10, 8, 44], "#42574F"),
      part(`back_support_${x}`, [x, 41, 3], [8, 36, 7], "#42574F"),
      part(`arm_post_${x}`, [x, 41, 34], [7, 15, 6], "#42574F"),
      part(`arm_${x}`, [x, 56, 4], [7, 5, 41], "#536A5D"),
    ]),
    ...[4, 18, 32].map((z) =>
      part(`seat_${z}`, [0, 41, z], [154, 5, 12], "#B98957"),
    ),
    ...[51, 65].map((y) =>
      part(`back_${y}`, [0, y, 10], [154, 12, 4], "#B98957"),
    ),
  ],
});
