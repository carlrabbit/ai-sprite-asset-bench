import {
  defineModel,
  integer,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const graphite = "#303B3B";
const metal = "#A6B1B0";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });

/**
 * Storage rack, 190 cm high and 60 cm deep: four metal boards on posts, each a supported storage row
 * (tier_0..3, bottom to top). The width is configurable; the supports follow it.
 */
export const stockRack = defineModel(
  {
    width_cm: integer({
      default: 160,
      min: 100,
      max: 180,
      description: "Rack width along the wall.",
    }),
  },
  ({ width_cm: w }) => {
    const pieces: PieceInput[] = [];
    for (const [i, [x, z]] of (
      [
        [0, 0],
        [w - 4, 0],
        [0, 56],
        [w - 4, 56],
      ] as const
    ).entries())
      pieces.push(b(`post_${i}`, [x, 0, z], [4, 190, 4], graphite));
    const regions: RegionInput[] = [];
    const levels = [10, 58, 106, 154];
    for (const [i, y] of levels.entries()) {
      pieces.push(
        b(`board_${i}`, [4, y, 0], [w - 8, 4, 60], metal),
        b(`rail_${i}`, [4, y - 4, 56], [w - 8, 4, 4], graphite),
      );
      regions.push({
        id: `tier_${i}`,
        kind: "box",
        role: "storage_volume",
        positionCm: [4, y + 4, 55],
        sizeCm: [w - 8, 50, (levels[i + 1] ?? 190) - y - 4],
        support: true,
        frame: { up: "+y", front: "+z" },
      });
    }
    return { pieces, regions };
  },
);
