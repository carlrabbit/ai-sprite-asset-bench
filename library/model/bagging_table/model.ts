import {
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const graphite = "#303B3B";
const oak = "#B98C52";
const metal = "#A6B1B0";
const _rail = "#DDA34D";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
export const bagging = model({
  key: "bagging",
  pieces: [
    box("leg1", [3, 0, 3], [6, 88, 6], graphite),
    box("leg2", [61, 0, 3], [6, 88, 6], graphite),
    box("leg3", [3, 0, 46], [6, 88, 6], graphite),
    box("leg4", [61, 0, 46], [6, 88, 6], graphite),
    box("shelf", [9, 23, 9], [52, 3, 37], oak),
    box("top", [0, 88, 0], [70, 4, 55], oak),
    box("rail", [0, 92, 0], [70, 4, 3], metal),
  ],
});
