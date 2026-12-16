import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "roof_condenser",
  pieces: [
    part("rail_l", [4, 0, 3], [12, 9, 68], "#505B53"),
    part("rail_r", [86, 0, 3], [12, 9, 68], "#505B53"),
    part("case", [0, 9, 0], [100, 48, 70], "#A9ADA0"),
    part("seam_cap", [-1, 57, -1], [102, 4, 73], "#C7C6B3"),
    part("recessed_intake", [7, 16, 70], [61, 34, 1], "#3E504C"),
    ...Array.from({ length: 8 }, (_, i) =>
      part(`intake_louver_${i}`, [8, 17 + i * 4, 71], [59, 2, 2], "#7E9187"),
    ),
    part("access_panel", [72, 15, 70], [25, 37, 2], "#899C90"),
    part("access_pull", [78, 31, 72], [11, 4, 2], "#515B53"),
    part("fan_well", [25, 61, 12], [48, 2, 43], "#47534D"),
    part("shroud_left", [21, 61, 14], [4, 5, 39], "#9DACA0"),
    part("shroud_right", [73, 61, 14], [4, 5, 39], "#9DACA0"),
    part("shroud_back", [25, 61, 10], [48, 5, 4], "#9DACA0"),
    part("shroud_front", [25, 61, 53], [48, 5, 4], "#9DACA0"),
    part("hub", [45, 63, 29], [8, 3, 8], "#B3B7A7"),
    part("blade_fore", [48, 63, 18], [5, 1, 29], "#73867B"),
    part("blade_cross", [31, 63, 32], [35, 1, 4], "#73867B"),
    ...[18, 26, 34, 42, 50].map((z) =>
      part(`guard_${z}`, [25, 66, z], [48, 1, 1], "#ACB6A3"),
    ),
  ],
});
