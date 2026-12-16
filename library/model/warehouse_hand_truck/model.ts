import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "warehouse_hand_truck",
  pieces: [
    ...[0, 44].flatMap((x, i) => [
      part(`tire_core_${i}`, [x, 4, 3], [8, 16, 19], "#38423E"),
      part(`tire_foot_${i}`, [x, 0, 7], [8, 4, 11], "#38423E"),
      part(`tire_crown_${i}`, [x, 20, 7], [8, 4, 11], "#38423E"),
      part(`hub_${i}`, [i === 0 ? -1 : 52, 9, 9], [1, 8, 8], "#9BA69D"),
    ]),
    part("axle", [8, 10, 11], [36, 4, 5], "#929F94"),
    ...[9, 38].map((x) =>
      part(`rail_${x}`, [x, 11, 13], [5, 87, 5], "#A46B48"),
    ),
    ...[35, 61, 90].map((y) =>
      part(`brace_${y}`, [14, y, 14], [24, 4, 4], "#A46B48"),
    ),
    part("toe_plate", [8, 5, 18], [36, 4, 26], "#AE805D"),
    part("grip", [9, 98, 13], [34, 6, 6], "#3E4F48"),
  ],
});
