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
export const gondola = defineModel(
  {
    width_cm: integer({ default: 100, min: 80, max: 140 }),
    frame_color: string({ default: graphite }),
    board_color: string({ default: "#D1D1C4" }),
    rail_color: string({ default: rail }),
  },
  (p) => {
    const w = p.width_cm;
    const pieces: PieceInput[] = [
      box("plinth", [0, 0, 0], [w, 8, 90], p.frame_color),
      box("kick_front", [4, 8, 83], [w - 8, 7, 5], pine),
      box("kick_back", [4, 8, 2], [w - 8, 7, 5], pine),
      box("spine", [4, 8, 42], [w - 8, 147, 6], p.board_color),
      box("post_left", [0, 8, 40], [4, 152, 10], p.frame_color),
      box("post_right", [w - 4, 8, 40], [4, 152, 10], p.frame_color),
      box("top_cap", [4, 155, 39], [w - 8, 5, 12], pine),
    ];
    const regions: RegionInput[] = [];
    const effects: EffectInput[] = [];
    const levels = [15, 55, 95, 130];
    for (const [i, y] of levels.entries()) {
      const clear = (levels[i + 1] ?? 153) - y - 3;
      for (const front of [true, false]) {
        const k = (front ? "front" : "back") + i;
        pieces.push(
          box(
            `${k}_board`,
            [4, y, front ? 48 : 4],
            [w - 8, 3, 38],
            p.board_color,
          ),
          box(
            `${k}_edge`,
            [4, y + 3, front ? 84 : 4],
            [w - 8, 3, 2],
            p.rail_color,
          ),
          box(
            `${k}_bracket_l`,
            [4, y - 5, front ? 48 : 34],
            [5, 5, 8],
            p.frame_color,
          ),
          box(
            `${k}_bracket_r`,
            [w - 9, y - 5, front ? 48 : 34],
            [5, 5, 8],
            p.frame_color,
          ),
        );
        regions.push(
          support(
            k,
            front ? [4, y + 3, 83] : [w - 4, y + 3, 7],
            [w - 8, 33, clear],
            front ? "+z" : "-z",
          ),
        );
        // Price cards on the outside of real front edge rails.
        const id = `${k}_prices`;
        regions.push(
          front
            ? surface(id, [4, y + 3, 86], [w - 8, 3])
            : {
                ...surface(id, [w - 4, y + 3, 4], [w - 8, 3]),
                quarterTurns: [0, 2, 0],
              },
        );
        effects.push(stripe(id, cream, 8, 23));
      }
    }
    return { pieces, regions, effects };
  },
);
