import {
  defineModel,
  type EffectInput,
  integer,
  type PieceInput,
  type RegionInput,
  string,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const graphite = "#303B3B";

const b = (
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
  sizeCm: [sizeCm[0], sizeCm[1]],
  stepCm: 1,
});

/**
 * Open-front refrigerated merchandiser, 70 cm deep and about 205 cm high: no door hides the stock. Kick
 * grille, hood with a printed fascia, dark control panel and five open tiers with price strips.
 * The hood wording and colours are the only appearance choices; the geometry does not change with them.
 */
export const openCooler = defineModel(
  {
    width_cm: integer({
      default: 120,
      min: 90,
      max: 150,
      description: "Cabinet width along the wall.",
    }),
    trim_color: string({ default: "#23594B", description: "Hood colour." }),
    interior_color: string({
      default: "#CCDCDD",
      description: "Back panel and shelves.",
    }),
    hood_text: string({
      default: "CHILLED",
      description: "Printed fascia wording on the hood.",
    }),
  },
  (p) => {
    const w = p.width_cm;
    const pieces: PieceInput[] = [
      b("base", [0, 0, 0], [w, 8, 70], graphite),
      b("compressor", [4, 8, 4], [w - 8, 15, 62], "#6C7878"),
      b("back", [5, 23, 0], [w - 10, 162, 10], p.interior_color),
      b("left_lower", [0, 8, 0], [5, 177, 70], "#929F9F"),
      b("right_lower", [w - 5, 8, 0], [5, 177, 70], "#929F9F"),
      b("left_top", [0, 185, 0], [5, 20, 60], "#929F9F"),
      b("right_top", [w - 5, 185, 0], [5, 20, 60], "#929F9F"),
      b("hood", [5, 185, 0], [w - 10, 20, 60], p.trim_color),
      b("diffuser", [8, 181, 12], [w - 16, 4, 38], "#F0F6E8"),
      b("front_bumper", [5, 23, 66], [w - 10, 5, 4], graphite),
      b("control", [w - 29, 190, 60], [21, 8, 2], graphite),
      b("control_display", [w - 27, 192, 62], [11, 4, 1], "#90C5B5"),
      b("control_light", [w - 13, 192, 62], [3, 3, 1], "#DDA34D"),
    ];
    const regions: RegionInput[] = [
      surface("grille", [8, 11, 66], [w - 16, 10]),
      surface("hood_print", [5, 185, 60], [w - 10, 20]),
    ];
    const effects: EffectInput[] = [
      {
        region: "grille",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "u",
          color: graphite,
          width_cm: 2,
          period_cm: 5,
        },
      },
      {
        region: "hood_print",
        use: "detailing.text",
        parameters: {
          text: p.hood_text,
          color: "#EDF3D9",
          origin_cm: [8, 5],
          scale: 1,
        },
      },
    ];
    const levels = [28, 65, 102, 139, 166];
    for (const [i, y] of levels.entries()) {
      pieces.push(
        b(`shelf_${i}`, [5, y, 10], [w - 10, 3, 52], p.interior_color),
        b(`shelf_lip_${i}`, [5, y + 3, 59], [w - 10, 3, 3], graphite),
      );
      regions.push(
        {
          id: `tier_${i}`,
          kind: "box",
          role: "storage_volume",
          positionCm: [5, y + 3, 58],
          sizeCm: [w - 10, 48, (levels[i + 1] ?? 181) - y - 3],
          support: true,
          frame: { up: "+y", front: "+z" },
        },
        surface(`price_${i}`, [5, y + 3, 62], [w - 10, 3]),
      );
      effects.push({
        region: `price_${i}`,
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "u",
          color: "#D7E5D9",
          width_cm: 8,
          period_cm: 22,
        },
      });
    }
    return { pieces, regions, effects };
  },
);
