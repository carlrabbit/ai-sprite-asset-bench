import { defineModel, string } from "ai-sprite-asset-bench/author";

/** Chilled meat or dairy tray, 18x5x12 cm: dark base lip and pale contents under a printed lid. */
export const chilledTray = defineModel(
  {
    contents: string({
      default: "#C88176",
      description: "Visible contents colour.",
    }),
  },
  (p) => ({
    pieces: [
      {
        key: "tray",
        minCm: [0, 0, 0],
        sizeCm: [18, 1, 12],
        material: "#353D3D",
      },
      {
        key: "contents",
        minCm: [1, 1, 1],
        sizeCm: [16, 3, 10],
        material: p.contents,
      },
      {
        key: "front_rim",
        minCm: [0, 1, 11],
        sizeCm: [18, 3, 1],
        material: "#353D3D",
      },
      {
        key: "back_rim",
        minCm: [0, 1, 0],
        sizeCm: [18, 3, 1],
        material: "#353D3D",
      },
      {
        key: "left_rim",
        minCm: [0, 1, 1],
        sizeCm: [1, 3, 10],
        material: "#353D3D",
      },
      {
        key: "right_rim",
        minCm: [17, 1, 1],
        sizeCm: [1, 3, 10],
        material: "#353D3D",
      },
    ],
    regions: [
      {
        id: "lid_print",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [1, 4, 11],
        sizeCm: [16, 10],
        stepCm: 1,
        frame: { up: "+y", front: "+z" },
      },
    ],
    effects: [
      {
        region: "lid_print",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [1, 1, 7, 5], color: "#E7DFCF" },
      },
      {
        region: "lid_print",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "u",
          width_cm: 1,
          period_cm: 2,
          rect_cm: [2, 2, 6, 4],
          color: "#5D5C52",
        },
      },
    ],
  }),
);
