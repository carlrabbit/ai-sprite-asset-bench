import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });

/**
 * Euro-style timber pallet, 100x80x14 cm: three runners and five top slats with visible fork voids.
 * The load region is a real supported volume on the deck, so stacked goods rest on the slats.
 */
export const pallet = model({
  key: "pallet",
  pieces: [
    ...[0, 46, 92].map((x, i) =>
      b(`runner_${i}`, [x, 0, 0], [8, 8, 80], "#8C6A46"),
    ),
    ...[0, 17, 34, 51, 68].map((z, i) =>
      b(`deck_${i}`, [0, 8, z], [100, 6, 12], "#B98C52"),
    ),
  ],
  regions: [
    {
      id: "load",
      kind: "box",
      role: "storage_volume",
      positionCm: [0, 14, 80],
      sizeCm: [100, 80, 95],
      support: true,
      frame: { up: "+y", front: "+z" },
    } as RegionInput,
  ],
});
