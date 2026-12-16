import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });

/** Outdoor timber bench, 150 cm: three seat slats, two backrest rails, metal-look feet and arm rests. */
export const bench = model({
  key: "bench",
  pieces: [
    ...([8, 132] as const).flatMap((x, i) => [
      b(`foot_${i}`, [x, 0, 3], [10, 8, 42], "#303B3B"),
      b(`seat_support_${i}`, [x, 8, 8], [10, 34, 32], "#303B3B"),
      b(`back_support_${i}`, [x, 42, 4], [10, 44, 6], "#303B3B"),
    ]),
    ...[7, 19, 31].map((z, i) =>
      b(`seat_${i}`, [0, 42, z], [150, 5, 10], "#B98C52"),
    ),
    ...[55, 69].map((y, i) =>
      b(`back_${i}`, [0, y, 5], [150, 10, 5], "#B98C52"),
    ),
    b("arm_l", [5, 47, 10], [5, 18, 30], "#303B3B"),
    b("arm_r", [140, 47, 10], [5, 18, 30], "#303B3B"),
  ],
});
