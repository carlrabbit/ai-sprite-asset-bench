import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const oak = "#B98C52";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const support = (
  id: string,
  positionCm: Vec3,
  sizeCm: Vec3,
  front: "+z" | "-z" = "+z",
): RegionInput => ({
  id,
  kind: "box",
  role: "storage_volume",
  positionCm,
  sizeCm,
  support: true,
  frame: { up: "+y", front },
});
export const pallet = model({
  key: "pallet",
  pieces: [
    ...[0, 46, 92].map((x, i) =>
      box(`runner_${i}`, [x, 0, 0], [8, 8, 80], "#8C6A46"),
    ),
    ...[0, 17, 34, 51, 68].map((z, i) =>
      box(`deck_${i}`, [0, 8, z], [100, 6, 12], oak),
    ),
  ],
  regions: [support("load", [0, 14, 80], [100, 80, 95])],
});
// Pallet support is a load-bearing deck made of slats; stock boxes bridge slat gaps.
// 18 cm stepped wheels expressed in physical pieces; hub protrudes 1cm.
