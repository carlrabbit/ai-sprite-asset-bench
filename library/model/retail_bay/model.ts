import {
  choice,
  defineModel,
  type EffectInput,
  integer,
  type RegionInput,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

/**
 * Front is +Z; "double" mirrors the shelves to -Z around a central panel (gondola). Shelf i has
 * the volume `front_i` (and `rear_i`), U running left to right as seen from that side, V back.
 * The lowest shelf is the plinth; the top shelf is open above to `height_cm` + `headroom_cm`.
 */
export const retailBay = defineModel(
  {
    width_cm: integer({ default: 100, min: 40, max: 200 }),
    depth_cm: integer({
      default: 45,
      min: 20,
      max: 80,
      description: "Depth of one side including its panel.",
    }),
    height_cm: integer({ default: 160, min: 60, max: 260 }),
    tiers: integer({ default: 3, min: 1, max: 6 }),
    headroom_cm: integer({ default: 30, min: 0, max: 80 }),
    sides: choice(["single", "double"] as const, { default: "single" }),
    frame_color: string({ default: "#8E979C" }),
    panel_color: string({ default: "#D9DCD8" }),
    board_color: string({ default: "#C4C9C6" }),
    rail_color: string({ default: "#2F6B4A" }),
  },
  (p) => {
    const W = p.width_cm;
    const H = p.height_cm;
    const D = p.depth_cm;
    const double = p.sides === "double";
    const back = 3;
    const side = 3;
    const plinth = 12;
    const board = 3;
    const pitch = Math.floor((H - plinth) / p.tiers);
    const total = double ? 2 * D : D;
    const mid = double ? D - back : 0;
    const panel = double ? 2 * back : back;
    const inner = W - 2 * side;
    const sidesList = double
      ? (["front", "rear"] as const)
      : (["front"] as const);
    const shelfDepth = D - back;
    const zOf = (s: "front" | "rear") => (s === "front" ? mid + panel : 0);
    const tiers = Array.from({ length: p.tiers }, (_, i) => i);
    const bottom = (i: number) => plinth + i * pitch;
    const regions: RegionInput[] = [];
    const effects: EffectInput[] = [];
    for (const s of sidesList) {
      for (const i of tiers) {
        const top = i === p.tiers - 1;
        regions.push({
          id: `${s}_${i}`,
          kind: "box",
          role: "storage_volume",
          positionCm: [
            s === "front" ? side : W - side,
            bottom(i),
            s === "front" ? total : 0,
          ],
          frame: { up: "+y", front: s === "front" ? "+z" : "-z" },
          sizeCm: [
            inner,
            shelfDepth,
            top ? pitch + p.headroom_cm : pitch - board,
          ],
          support: true,
        });
        const id = `rail_${s}_${i}`;
        regions.push(
          faceRegion(
            id,
            s === "front" ? "front" : "back",
            [side, bottom(i) - board, s === "front" ? total - 3 : 0],
            [inner, board, 3],
          ),
        );
        effects.push(paint(id, p.rail_color));
        for (let u = 6; u + 7 <= inner; u += 18)
          effects.push(paint(id, "#F6F3E8", [u, 1, u + 7, 2]));
      }
      // end panels carry a printed header band, seen along the aisle
      for (const e of ["left", "right"] as const) {
        const id = `end_${s}_${e}`;
        regions.push(
          faceRegion(
            id,
            e,
            [e === "left" ? 0 : W - side, H - 18, zOf(s)],
            [side, 12, shelfDepth],
          ),
        );
        effects.push(paint(id, p.rail_color));
      }
    }
    return {
      pieces: [
        {
          key: "panel",
          minCm: [side, 0, mid],
          sizeCm: [inner, H, panel],
          material: p.panel_color,
        },
        ...[0, W - side].map((x, n) => ({
          key: `end_${n}`,
          minCm: [x, 0, 0] as const,
          sizeCm: [side, H, total] as const,
          material: p.frame_color,
        })),
        ...sidesList.flatMap((s) => [
          {
            key: `plinth_${s}`,
            minCm: [side, 0, zOf(s)] as const,
            sizeCm: [inner, plinth, shelfDepth] as const,
            material: p.frame_color,
          },
          ...tiers.slice(1).map((i) => ({
            key: `board_${s}_${i}`,
            minCm: [side, bottom(i) - board, zOf(s)] as const,
            sizeCm: [inner, board, shelfDepth] as const,
            material: p.board_color,
          })),
        ]),
      ],
      regions,
      effects,
    };
  },
);
