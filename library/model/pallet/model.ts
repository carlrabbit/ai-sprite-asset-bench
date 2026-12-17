import { model } from "ai-sprite-asset-bench/author";

const WOOD = "#A98456";
const BLOCK = "#8A6A43";
const board = (
  key: string,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
) => ({
  key,
  minCm: [x, y, z] as const,
  sizeCm: [w, 3, d] as const,
  material: WOOD,
});

export const pallet = model({
  key: "pallet",
  pieces: [
    ...[0, 36, 72].map((z, i) => board(`skid_${i}`, 0, 0, z, 120, 8)),
    ...[0, 54, 108].flatMap((x, i) =>
      [0, 36, 72].map((z, k) => ({
        key: `block_${i}_${k}`,
        minCm: [x, 3, z] as const,
        sizeCm: [12, 8, 8] as const,
        material: BLOCK,
      })),
    ),
    ...[0, 26, 52, 78, 104].map((x, i) => board(`deck_${i}`, x, 11, 0, 16, 80)),
  ],
  regions: [
    {
      id: "deck",
      kind: "box",
      role: "cargo_volume",
      positionCm: [0, 14, 80],
      frame: { up: "+y", front: "+z" },
      sizeCm: [120, 80, 150],
      support: true,
    },
  ],
});
