import {
  defineModel,
  type EffectInput,
  integer,
  type PieceInput,
  type RegionInput,
  string,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const pine = "#23594B";
const graphite = "#303B3B";
const cream = "#E8DFC8";
const rail = "#DDA34D";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const surface = (
  id: string,
  positionCm: Vec3,
  sizeCm: readonly [number, number],
): RegionInput => ({
  id,
  kind: "planar_region",
  role: "exterior_surface",
  positionCm,
  sizeCm,
  stepCm: 1,
});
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
const stripe = (
  region: string,
  color: string,
  width_cm: number,
  period_cm: number,
): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "stripes", axis: "u", color, width_cm, period_cm },
});
export const wallBay = defineModel(
  {
    width_cm: integer({ default: 100, min: 75, max: 140 }),
    frame_color: string({ default: graphite }),
    board_color: string({ default: "#D6D1C1" }),
  },
  (p) => {
    const w = p.width_cm;
    const pieces: PieceInput[] = [
      box("back", [4, 0, 0], [w - 8, 190, 4], p.board_color),
      box("left", [0, 0, 0], [4, 190, 50], p.frame_color),
      box("right", [w - 4, 0, 0], [4, 190, 50], p.frame_color),
      box("kick", [4, 0, 4], [w - 8, 12, 46], pine),
      box("header", [4, 183, 4], [w - 8, 7, 46], pine),
    ];
    const regions: RegionInput[] = [],
      effects: EffectInput[] = [];
    const levels = [15, 55, 95, 130, 165];
    for (const [i, y] of levels.entries()) {
      pieces.push(
        box(`board_${i}`, [4, y, 4], [w - 8, 3, 46], p.board_color),
        box(`rail_${i}`, [4, y + 3, 47], [w - 8, 3, 3], rail),
      );
      regions.push(
        support(
          `tier_${i}`,
          [4, y + 3, 46],
          [w - 8, 42, (levels[i + 1] ?? 183) - y - 3],
        ),
        surface(`price_${i}`, [4, y + 3, 50], [w - 8, 3]),
      );
      effects.push(stripe(`price_${i}`, cream, 8, 20));
    }
    return { pieces, regions, effects };
  },
);
