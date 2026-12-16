import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

/** Front +Z. */
export const bench = defineModel(
  {
    width_cm: integer({ default: 150, min: 90, max: 260 }),
    wood_color: string({ default: "#A0703F" }),
    metal_color: string({ default: "#2D3436" }),
  },
  (p) => {
    const W = p.width_cm;
    const slat = (key: string, y: number, z: number, h: number, d: number) => ({
      key,
      minCm: [0, y, z] as const,
      sizeCm: [W, h, d] as const,
      material: p.wood_color,
    });
    return {
      pieces: [
        ...[6, W - 12].flatMap((x, i) => [
          {
            key: `back_leg_${i}`,
            minCm: [x, 0, 0] as const,
            sizeCm: [6, 84, 5] as const,
            material: p.metal_color,
          },
          {
            key: `front_leg_${i}`,
            minCm: [x, 0, 40] as const,
            sizeCm: [6, 62, 5] as const,
            material: p.metal_color,
          },
          {
            key: `seat_bar_${i}`,
            minCm: [x, 36, 5] as const,
            sizeCm: [6, 6, 35] as const,
            material: p.metal_color,
          },
          {
            key: `arm_${i}`,
            minCm: [x, 62, 5] as const,
            sizeCm: [6, 3, 42] as const,
            material: p.wood_color,
          },
        ]),
        slat("seat_0", 42, 8, 4, 10),
        slat("seat_1", 42, 21, 4, 10),
        slat("seat_2", 42, 34, 4, 11),
        slat("back_0", 56, 5, 11, 3),
        slat("back_1", 71, 5, 11, 3),
      ],
    };
  },
);
