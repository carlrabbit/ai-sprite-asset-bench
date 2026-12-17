import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

export const basketStack = defineModel(
  {
    count: integer({ default: 4, min: 1, max: 10 }),
    color: string({ default: "#C2452F" }),
  },
  (p) => {
    const pitch = 7;
    const top = 20 + (p.count - 1) * pitch;
    return {
      pieces: [
        ...Array.from({ length: p.count }, (_, i) => [
          {
            key: `body_${i}`,
            minCm: [3, i * pitch, 3] as const,
            sizeCm: [40, i === p.count - 1 ? 17 : 4, 28] as const,
            material: p.color,
          },
          {
            key: `rim_${i}`,
            minCm: [0, i * pitch + (i === p.count - 1 ? 17 : 4), 0] as const,
            sizeCm: [46, 3, 34] as const,
            material: "#8E2F20",
          },
        ]).flat(),
        {
          key: "post_left",
          minCm: [6, top, 16],
          sizeCm: [3, 10, 3],
          material: "#2E3133",
        },
        {
          key: "post_right",
          minCm: [37, top, 16],
          sizeCm: [3, 10, 3],
          material: "#2E3133",
        },
        {
          key: "grip",
          minCm: [6, top + 10, 16],
          sizeCm: [34, 3, 3],
          material: "#2E3133",
        },
      ],
    };
  },
);
