import { defineModel, string } from "ai-sprite-asset-bench/author";

/** A compact bottle with shouldered body, neck, cap and independent front/back label print. */
export const marketBottle = defineModel(
  {
    body_color: string({
      default: "#D79D45",
      description: "Bottle body material.",
    }),
    cap_color: string({ default: "#315C45", description: "Cap material." }),
    label_color: string({
      default: "#F1E8D0",
      description: "Printed front label.",
    }),
    mark: string({ default: "F", description: "Back maker mark." }),
  },
  (p) => ({
    pieces: [
      { key: "body", sizeCm: [8, 11, 8], material: p.body_color, cellCm: 1 },
      {
        key: "shoulder",
        minCm: [1, 11, 1],
        sizeCm: [6, 2, 6],
        material: p.body_color,
        cellCm: 1,
      },
      {
        key: "neck",
        minCm: [2, 13, 2],
        sizeCm: [4, 3, 4],
        material: p.body_color,
        cellCm: 1,
      },
      {
        key: "cap",
        minCm: [1, 16, 1],
        sizeCm: [6, 2, 6],
        material: p.cap_color,
        cellCm: 1,
      },
    ],
    regions: [
      {
        id: "label",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [1, 2, 8],
        sizeCm: [6, 7],
        stepCm: 1,
      },
      {
        id: "back",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [7, 2, 0],
        quarterTurns: [0, 2, 0],
        sizeCm: [5, 7],
        stepCm: 1,
      },
    ],
    effects: [
      {
        region: "label",
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [0, 1, 6, 6],
          color: p.label_color,
        },
      },
      {
        region: "label",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "u",
          period_cm: 2,
          width_cm: 1,
          color: "#E3A342",
        },
      },
      {
        region: "back",
        use: "detailing.text",
        parameters: {
          text: p.mark,
          origin_cm: [0, 0],
          scale: 1,
          color: "#315C45",
        },
      },
    ],
    intent: {
      purpose:
        "shelf-stable grocery bottle with shaped shoulder, neck, cap and printable label",
    },
  }),
);
