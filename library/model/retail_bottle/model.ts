import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

export const retailBottle = defineModel(
  {
    height_cm: integer({ default: 24, min: 20, max: 30 }),
    body: string({ default: "#506641" }),
    cap: string({ default: "#DDD1B2" }),
    label: string({ default: "#CB9D58" }),
  },
  ({ height_cm: h, body, cap, label }) => ({
    pieces: [
      { key: "heel", minCm: [1, 0, 1], sizeCm: [6, 1, 6], material: body },
      { key: "body", minCm: [0, 1, 0], sizeCm: [8, h - 9, 8], material: body },
      {
        key: "shoulder",
        minCm: [1, h - 8, 1],
        sizeCm: [6, 2, 6],
        material: body,
      },
      { key: "neck", minCm: [2, h - 6, 2], sizeCm: [4, 4, 4], material: body },
      { key: "cap", minCm: [1, h - 2, 1], sizeCm: [6, 2, 6], material: cap },
    ],
    regions: [
      {
        id: "label",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [1, 4, 8],
        sizeCm: [6, 10],
        stepCm: 1,
      },
    ],
    effects: [
      {
        region: "label",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 0, 6, 10], color: label },
      },
      {
        region: "label",
        use: "detailing.pattern",
        parameters: {
          kind: "rows",
          rows: [
            "======",
            "......",
            "..++..",
            ".+@@+.",
            ".+@@+.",
            ".++++.",
            "..++..",
            "......",
            "......",
            "======",
          ],
          symbols: { "=": "#DCD4AE", "+": "#F9E8BF", "@": "#627A50" },
        },
      },
    ],
  }),
);
