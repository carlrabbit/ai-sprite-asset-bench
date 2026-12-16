import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "service_bin",
  pieces: [
    part("base", [3, 0, 3], [38, 5, 38], "#46594D"),
    part("body", [1, 5, 1], [42, 58, 42], "#60786D"),
    part("lid", [-1, 63, -1], [46, 6, 46], "#7F9282"),
    part("hinge", [4, 60, 0], [36, 7, 3], "#455E51"),
    part("handle_l", [13, 69, 21], [4, 5, 7], "#40574B"),
    part("handle_r", [27, 69, 21], [4, 5, 7], "#40574B"),
    part("handle", [13, 74, 21], [18, 4, 7], "#52705D"),
    part("front_emboss", [10, 15, 43], [24, 37, 1], "#6B8679"),
  ],
});
