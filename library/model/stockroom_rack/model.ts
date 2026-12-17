import {
  defineModel,
  integer,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const graphite = "#303B3B";
const metal = "#A6B1B0";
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
export const stockRack = defineModel(
  { width_cm: integer({ default: 160, min: 100, max: 180 }) },
  ({ width_cm: w }) => {
    const pieces: PieceInput[] = [];
    const posts = [
      [0, 0],
      [w - 4, 0],
      [0, 56],
      [w - 4, 56],
    ] as const;
    for (const [i, [x, z]] of posts.entries())
      pieces.push(box(`post_${i}`, [x, 0, z], [4, 190, 4], graphite));
    const regions: RegionInput[] = [];
    const levels = [10, 58, 106, 154];
    for (const [i, y] of levels.entries()) {
      pieces.push(
        box(`board_${i}`, [4, y, 0], [w - 8, 4, 60], metal),
        box(`rail_${i}`, [4, y - 4, 56], [w - 8, 4, 4], graphite),
      );
      regions.push(
        support(
          `tier_${i}`,
          [4, y + 4, 55],
          [w - 8, 50, (levels[i + 1] ?? 190) - y - 4],
        ),
      );
    }
    return { pieces, regions };
  },
);
