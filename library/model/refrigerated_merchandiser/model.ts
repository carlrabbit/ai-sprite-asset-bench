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
export const cooler = defineModel(
  {
    width_cm: integer({ default: 120, min: 90, max: 150 }),
    trim_color: string({ default: pine }),
    interior_color: string({ default: "#CCDCDD" }),
  },
  (p) => {
    const w = p.width_cm;
    const pieces: PieceInput[] = [
      box("base", [0, 0, 0], [w, 8, 70], graphite),
      box("compressor", [4, 8, 4], [w - 8, 15, 62], "#6C7878"),
      box("back", [5, 23, 0], [w - 10, 162, 10], p.interior_color),
      box("left_lower", [0, 8, 0], [5, 177, 70], "#929F9F"),
      box("right_lower", [w - 5, 8, 0], [5, 177, 70], "#929F9F"),
      box("left_top", [0, 185, 0], [5, 20, 60], "#929F9F"),
      box("right_top", [w - 5, 185, 0], [5, 20, 60], "#929F9F"),
      box("hood", [5, 185, 0], [w - 10, 20, 60], p.trim_color),
      box("diffuser", [8, 181, 12], [w - 16, 4, 38], "#F0F6E8"),
      box("front_bumper", [5, 23, 66], [w - 10, 5, 4], graphite),
      box("control", [w - 29, 190, 60], [21, 8, 2], graphite),
      box("control_display", [w - 27, 192, 62], [11, 4, 1], "#90C5B5"),
      box("control_light", [w - 13, 192, 62], [3, 3, 1], "#DDA34D"),
    ];
    const regions: RegionInput[] = [
      surface("grille", [8, 11, 66], [w - 16, 10]),
      surface("hood_print", [5, 185, 60], [w - 10, 20]),
    ];
    const effects: EffectInput[] = [
      stripe("grille", graphite, 2, 5),
      {
        region: "hood_print",
        use: "detailing.text",
        parameters: {
          text: "CHILLED",
          color: "#EDF3D9",
          origin_cm: [8, 5],
          scale: 1,
        },
      },
    ];
    const levels = [28, 65, 102, 139, 166];
    for (const [i, y] of levels.entries()) {
      pieces.push(
        box(`shelf_${i}`, [5, y, 10], [w - 10, 3, 52], p.interior_color),
        box(`shelf_lip_${i}`, [5, y + 3, 59], [w - 10, 3, 3], graphite),
      );
      regions.push(
        support(
          `tier_${i}`,
          [5, y + 3, 58],
          [w - 10, 48, (levels[i + 1] ?? 181) - y - 3],
        ),
        surface(`price_${i}`, [5, y + 3, 62], [w - 10, 3]),
      );
      effects.push(stripe(`price_${i}`, "#D7E5D9", 8, 22));
    }
    return { pieces, regions, effects };
  },
);
