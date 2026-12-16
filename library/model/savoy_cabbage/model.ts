import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "savoy_cabbage",
  pieces: [
    part("foot", [5, 0, 5], [10, 2, 9], "#556F42"),
    part("heart", [4, 2, 4], [12, 10, 11], "#8B9F59"),
    part("left_leaf", [0, 3, 5], [4, 6, 10], "#587945"),
    part("left_ridge", [2, 9, 6], [5, 4, 8], "#6C8A4C"),
    part("right_leaf", [16, 2, 4], [4, 6, 10], "#617E4C"),
    part("right_ridge", [14, 8, 5], [5, 4, 8], "#779752"),
    part("front_leaf", [5, 2, 15], [9, 7, 4], "#507342"),
    part("front_fold", [6, 9, 13], [8, 3, 5], "#729457"),
    part("back_leaf", [6, 3, 0], [9, 6, 4], "#647F47"),
    part("back_fold", [7, 9, 2], [8, 4, 5], "#91A35B"),
    part("crown_left", [5, 12, 7], [5, 3, 7], "#AAB974"),
    part("crown_right", [10, 12, 6], [5, 4, 6], "#9EC171"),
    part("pale_fold", [10, 16, 7], [3, 1, 4], "#C0C889"),
  ],
});
