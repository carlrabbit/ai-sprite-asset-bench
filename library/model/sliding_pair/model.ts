import { defineModel, integer, string } from "ai-sprite-asset-bench/author";
export const asset = defineModel(
  {
    width_cm: integer({ default: 150, min: 120, max: 220 }),
    frame: string({ default: "#294B3F" }),
    glazing: string({ default: "#739489" }),
  },
  ({ width_cm: w, frame, glazing }) => {
    const leaf = Math.ceil(w / 2);
    return {
      pieces: [
        { key: "left_jamb", sizeCm: [7, 226, 20] as const, material: frame },
        {
          key: "right_jamb",
          minCm: [w - 7, 0, 0] as const,
          sizeCm: [7, 226, 20] as const,
          material: frame,
        },
        {
          key: "header",
          minCm: [0, 226, 0] as const,
          sizeCm: [w, 10, 20] as const,
          material: frame,
        },
        {
          key: "track",
          minCm: [-leaf, 225, 20] as const,
          sizeCm: [w + leaf * 2, 9, 7] as const,
          material: frame,
        },
        ...[-leaf, w].flatMap((x, i) => [
          {
            key: `bottom_${i}`,
            minCm: [x, 3, 21] as const,
            sizeCm: [leaf, 22, 6] as const,
            material: frame,
          },
          {
            key: `top_${i}`,
            minCm: [x, 213, 21] as const,
            sizeCm: [leaf, 12, 6] as const,
            material: frame,
          },
          {
            key: `leading_${i}`,
            minCm: [x, 25, 21] as const,
            sizeCm: [6, 188, 6] as const,
            material: frame,
          },
          {
            key: `trailing_${i}`,
            minCm: [x + leaf - 6, 25, 21] as const,
            sizeCm: [6, 188, 6] as const,
            material: frame,
          },
          {
            key: `recessed_glass_${i}`,
            minCm: [x + 6, 25, 22] as const,
            sizeCm: [leaf - 12, 188, 3] as const,
            material: glazing,
          },
          {
            key: `pull_${i}`,
            minCm: [x + (i === 0 ? leaf - 12 : 8), 96, 25] as const,
            sizeCm: [4, 25, 6] as const,
            material: "#C8B99A",
          },
        ]),
      ],
      regions: [
        {
          id: "clear_opening",
          kind: "box",
          role: "door_opening",
          positionCm: [7, 0, 0],
          sizeCm: [w - 14, 226, 20] as const,
        },
      ],
    };
  },
);
