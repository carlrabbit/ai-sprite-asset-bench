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
const rail = "#DDA34D";
const cream = "#E8DFC8";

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
 * Wall bay, 100 cm wide, 50 cm deep and 190 cm high: back panel, base kick, five boards with price rails.
 * Each board is a named storage tier (tier_0..4) on the front face.
 */
export const wallBay = defineModel(
  {
    width_cm: integer({
      default: 100,
      min: 75,
      max: 140,
      description: "Bay width along the wall.",
    }),
    frame_color: string({ default: graphite, description: "Side frames." }),
    board_color: string({
      default: "#D6D1C1",
      description: "Back panel and boards.",
    }),
    price_color: string({
      default: cream,
      description: "Price card lettering colour.",
    }),
  },
  (p) => {
    const w = p.width_cm;
    const pieces: PieceInput[] = [
      b("back", [4, 0, 0], [w - 8, 190, 4], p.board_color),
      b("left", [0, 0, 0], [4, 190, 50], p.frame_color),
      b("right", [w - 4, 0, 0], [4, 190, 50], p.frame_color),
      b("kick", [4, 0, 4], [w - 8, 12, 46], pine),
      b("header", [4, 183, 4], [w - 8, 7, 46], pine),
    ];
    const regions: RegionInput[] = [];
    const effects: EffectInput[] = [];
    const levels = [15, 55, 95, 130, 165];
    const support = (
      id: string,
      positionCm: Vec3,
      sizeCm: Vec3,
    ): RegionInput => ({
      id,
      kind: "box",
      role: "storage_volume",
      positionCm,
      sizeCm,
      support: true,
      frame: { up: "+y", front: "+z" },
    });
    for (const [i, y] of levels.entries()) {
      pieces.push(
        b(`board_${i}`, [4, y, 4], [w - 8, 3, 46], p.board_color),
        b(`rail_${i}`, [4, y + 3, 47], [w - 8, 3, 3], rail),
      );
      regions.push(
        support(
          `tier_${i}`,
          [4, y + 3, 46],
          [w - 8, 42, (levels[i + 1] ?? 183) - y - 3],
        ),
        surface(`price_${i}`, [4, y + 3, 50], [w - 8, 3]),
      );
      effects.push({
        region: `price_${i}`,
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "u",
          color: p.price_color,
          width_cm: 8,
          period_cm: 20,
        },
      });
    }
    return { pieces, regions, effects };
  },
);
