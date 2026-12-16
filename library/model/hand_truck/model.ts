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
export const handTruck = model({
  key: "hand_truck",
  pieces: [
    box("toe_plate", [5, 4, 14], [35, 3, 28], metal),
    box("upright_l", [7, 12, 10], [4, 91, 4], graphite),
    box("upright_r", [34, 12, 10], [4, 91, 4], graphite),
    box("handle", [7, 103, 10], [31, 5, 4], graphite),
    box("grip_l", [7, 103, 14], [4, 5, 10], "#536D60"),
    box("grip_r", [34, 103, 14], [4, 5, 10], "#536D60"),
    box("cross_low", [11, 27, 10], [23, 4, 4], metal),
    box("cross_high", [11, 76, 10], [23, 4, 4], metal),
    box("axle", [0, 7, 10], [45, 4, 4], metal),
    ...[0, 39].flatMap((x, i) => [
      box(`wheel_${i}_center`, [x, 2, 6], [6, 14, 12], graphite),
      box(`wheel_${i}_lower`, [x, 0, 8], [6, 2, 8], graphite),
      box(`wheel_${i}_upper`, [x, 16, 8], [6, 2, 8], graphite),
      box(`wheel_${i}_front`, [x, 4, 18], [6, 10, 2], graphite),
      box(`wheel_${i}_back`, [x, 4, 4], [6, 10, 2], graphite),
      box(`wheel_${i}_hub`, [i === 0 ? -1 : 45, 6, 9], [1, 6, 6], metal),
    ]),
  ],
});
