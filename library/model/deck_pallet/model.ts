import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "deck_pallet",
  pieces: [
    ...[0, 44, 88].map((x) =>
      part(`runner_${x}`, [x, 0, 0], [12, 8, 80], "#765B42"),
    ),
    ...[0, 17, 34, 51, 68].map((z, i) =>
      part(`deck_${i}`, [0, 8, z], [100, 4, 12], i % 2 ? "#A57E54" : "#B89164"),
    ),
  ],
  regions: [
    {
      id: "load",
      kind: "box",
      role: "storage_volume",
      positionCm: [2, 12, 78],
      frame: { up: "+y", front: "+z" },
      sizeCm: [96, 76, 45],
      support: true,
    },
  ],
});
