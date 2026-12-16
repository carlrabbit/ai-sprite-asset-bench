import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "market_planter",
  pieces: [
    part("foot", [5, 0, 5], [36, 4, 36], "#945B45"),
    part("pot", [3, 4, 3], [40, 24, 40], "#A66349"),
    part("soil", [5, 28, 5], [36, 2, 36], "#685D48"),
    part("rim_front", [0, 28, 42], [46, 6, 4], "#BE8260"),
    part("rim_back", [0, 28, 0], [46, 6, 4], "#BE8260"),
    part("rim_left", [0, 28, 4], [4, 6, 38], "#BE8260"),
    part("rim_right", [42, 28, 4], [4, 6, 38], "#BE8260"),
    part("trunk", [20, 30, 20], [6, 14, 6], "#72654C"),
    part("foliage_core", [11, 42, 10], [24, 22, 25], "#4A6D46"),
    part("foliage_left", [5, 45, 16], [6, 14, 15], "#5D8051"),
    part("foliage_front", [16, 49, 35], [17, 11, 6], "#55774B"),
    part("foliage_right", [35, 43, 16], [6, 14, 17], "#648451"),
    part("foliage_top", [15, 64, 15], [17, 8, 18], "#769452"),
  ],
});
