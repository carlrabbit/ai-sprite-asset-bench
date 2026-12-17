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
const cream = "#E8DFC8";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const support = (
  id: string,
  positionCm: Vec3,
  sizeCm: Vec3,
  front: "+z" | "-z",
): RegionInput => ({
  id,
  kind: "box",
  role: "storage_volume",
  positionCm,
  sizeCm,
  support: true,
  frame: { up: "+y", front },
});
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
const stripe = (region: string, color: string): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "stripes", axis: "u", color, width_cm: 8, period_cm: 23 },
});

/**
 * Double-faced shelving gondola bay, 90 cm deep and 160 cm high. Four shelf levels, each exposed on
 * both sides with a named support region per side (front0..3 facing +Z, back0..3 facing -Z after the
 * bay is turned). Price cards sit on the outside of each edge rail; the colours are appearance only.
 */
export const gondola = defineModel(
  {
    width_cm: integer({
      default: 100,
      min: 80,
      max: 140,
      description: "Bay width along the aisle.",
    }),
    frame_color: string({
      default: "#303B3B",
      description: "Uprights and plinth.",
    }),
    board_color: string({
      default: "#D1D1C4",
      description: "Shelf boards and central spine.",
    }),
    rail_color: string({
      default: "#DDA34D",
      description: "Shelf edge rail.",
    }),
    price_color: string({
      default: cream,
      description: "Price card lettering colour.",
    }),
  },
  (p) => {
    const w = p.width_cm;
    const pieces: PieceInput[] = [
      b("plinth", [0, 0, 0], [w, 8, 90], p.frame_color),
      b("kick_front", [4, 8, 83], [w - 8, 7, 5], pine),
      b("kick_back", [4, 8, 2], [w - 8, 7, 5], pine),
      b("spine", [4, 8, 42], [w - 8, 147, 6], p.board_color),
      b("post_left", [0, 8, 40], [4, 152, 10], p.frame_color),
      b("post_right", [w - 4, 8, 40], [4, 152, 10], p.frame_color),
      b("top_cap", [4, 155, 39], [w - 8, 5, 12], pine),
    ];
    const regions: RegionInput[] = [];
    const effects: EffectInput[] = [];
    const levels = [15, 55, 95, 130];
    for (const [i, y] of levels.entries()) {
      const clear = (levels[i + 1] ?? 153) - y - 3;
      for (const front of [true, false]) {
        const k = (front ? "front" : "back") + i;
        pieces.push(
          b(
            `${k}_board`,
            [4, y, front ? 48 : 4],
            [w - 8, 3, 38],
            p.board_color,
          ),
          b(
            `${k}_edge`,
            [4, y + 3, front ? 84 : 4],
            [w - 8, 3, 2],
            p.rail_color,
          ),
          b(
            `${k}_bracket_l`,
            [4, y - 5, front ? 48 : 34],
            [5, 5, 8],
            p.frame_color,
          ),
          b(
            `${k}_bracket_r`,
            [w - 9, y - 5, front ? 48 : 34],
            [5, 5, 8],
            p.frame_color,
          ),
        );
        regions.push(
          front
            ? support(k, [4, y + 3, 83], [w - 8, 33, clear], "+z")
            : support(k, [w - 4, y + 3, 7], [w - 8, 33, clear], "-z"),
        );
        const id = `${k}_prices`;
        regions.push(
          front
            ? surface(id, [4, y + 3, 86], [w - 8, 3])
            : {
                ...surface(id, [w - 4, y + 3, 4], [w - 8, 3]),
                quarterTurns: [0, 2, 0],
              },
        );
        effects.push({ ...stripe(id, p.price_color) });
      }
    }
    return { pieces, regions, effects };
  },
);
