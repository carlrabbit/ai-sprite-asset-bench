import { defineModel, integer, string } from "ai-sprite-asset-bench/author";
import { faceRegion, lettering, paint, textCells } from "../shared/faces";

/** Front +Z: a low front deck `front_deck` and a raised rear deck `rear_deck`. */
export const produceStand = defineModel(
  {
    width_cm: integer({ default: 160, min: 80, max: 300 }),
    tier_depth_cm: integer({ default: 42, min: 36, max: 80 }),
    front_height_cm: integer({ default: 62, min: 30, max: 90 }),
    step_cm: integer({ default: 22, min: 0, max: 40 }),
    wood_color: string({ default: "#8C6238" }),
    board_color: string({ default: "#34403A" }),
    sign: string({ default: "FRUIT" }),
  },
  (p) => {
    const W = p.width_cm;
    const d = p.tier_depth_cm;
    const low = p.front_height_cm;
    const high = low + p.step_cm;
    const text = textCells(p.sign, 2);
    const deck = (id: string, y: number, z: number) => ({
      id,
      kind: "box" as const,
      role: "display_volume",
      positionCm: [0, y, z] as const,
      frame: { up: "+y", front: "+z" } as const,
      sizeCm: [W, d, 60] as const,
      support: true,
    });
    return {
      pieces: [
        ...[2, W - 8].flatMap((x, i) =>
          [2, 2 * d - 8].map((z, k) => ({
            key: `leg_${i}_${k}`,
            minCm: [x, 0, z] as const,
            sizeCm: [6, low - 6, 6] as const,
            material: p.wood_color,
          })),
        ),
        {
          key: "front_top",
          minCm: [0, low - 6, d],
          sizeCm: [W, 6, d],
          material: p.wood_color,
        },
        {
          key: "rear_base",
          minCm: [0, low - 6, 0],
          sizeCm: [W, p.step_cm + 1, d],
          material: p.wood_color,
        },
        {
          key: "rear_top",
          minCm: [0, high - 5, 0],
          sizeCm: [W, 5, d],
          material: p.wood_color,
        },
        {
          key: "fascia",
          minCm: [8, low - 36, 2 * d - 6],
          sizeCm: [W - 16, 30, 4],
          material: p.board_color,
        },
      ],
      regions: [
        deck("front_deck", low, 2 * d),
        deck("rear_deck", high, d),
        faceRegion(
          "fascia",
          "front",
          [8, low - 36, 2 * d - 6],
          [W - 16, 30, 4],
        ),
      ],
      effects: [
        paint("fascia", "#C9A46A", [0, 0, W - 16, 2]),
        paint("fascia", "#C9A46A", [0, 28, W - 16, 30]),
        ...(text + 8 <= W - 16
          ? [
              lettering(
                "fascia",
                p.sign,
                [Math.floor((W - 16 - text) / 2), 8],
                "#F3EDDA",
                2,
              ),
            ]
          : []),
      ],
    };
  },
);
