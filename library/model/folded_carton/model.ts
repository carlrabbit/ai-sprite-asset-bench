import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

export const foldedCarton = defineModel(
  {
    width_cm: integer({ default: 14, min: 10, max: 45 }),
    height_cm: integer({ default: 23, min: 16, max: 40 }),
    depth_cm: integer({ default: 9, min: 6, max: 35 }),
    board: string({ default: "#D4B385" }),
    print: string({ default: "#7D4739" }),
  },
  ({ width_cm: w, height_cm: h, depth_cm: d, board, print }) => ({
    pieces: [
      { key: "body", sizeCm: [w, h - 2, d], material: board },
      {
        key: "fold",
        minCm: [1, h - 2, 1],
        sizeCm: [w - 2, 1, d - 2],
        material: board,
      },
      {
        key: "seam",
        minCm: [1, h - 1, Math.floor(d / 2)],
        sizeCm: [w - 2, 1, 2],
        material: board,
      },
    ],
    regions: [
      {
        id: "print",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [1, 2, d],
        sizeCm: [w - 2, h - 5],
        stepCm: 1,
      },
    ],
    effects: [
      {
        region: "print",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 1, w - 2, 4], color: print },
      },
      {
        region: "print",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [1, 6, w - 3, 11], color: print },
      },
      {
        region: "print",
        use: "detailing.pattern",
        parameters: {
          kind: "rows",
          origin_cm: [Math.floor((w - 7) / 2), 6],
          rows: ["..+..", ".+++.", "+++++", ".+++.", "..+.."],
          symbols: { "+": "#F5E7BA" },
        },
      },
      {
        region: "print",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          rect_cm: [2, 0, w - 4, 1],
          width_cm: 1,
          period_cm: 2,
          color: "#726654",
        },
      },
    ],
  }),
);
