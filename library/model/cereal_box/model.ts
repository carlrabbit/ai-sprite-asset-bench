import { defineModel, string } from "ai-sprite-asset-bench/author";

/** Rigid cereal or pasta box, 16x28x7 cm: warm paper, contrasting lower panel, upright lettering. */
export const cerealBox = defineModel(
  {
    paper: string({ default: "#E9C07C", description: "Box paper." }),
    accent: string({
      default: "#A84B32",
      description: "Lower panel and lettering colour.",
    }),
    mark: string({ default: "O", description: "One-letter product mark." }),
  },
  (p) => ({
    pieces: [
      { key: "box", minCm: [0, 0, 0], sizeCm: [16, 28, 7], material: p.paper },
    ],
    regions: [
      {
        id: "front",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 0, 7],
        sizeCm: [16, 28],
        stepCm: 1,
      },
      {
        id: "back",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [16, 0, 0],
        quarterTurns: [0, 2, 0],
        sizeCm: [16, 28],
        stepCm: 1,
      },
      {
        id: "top",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 28, 7],
        sizeCm: [16, 7],
        stepCm: 1,
        frame: { up: "+y", front: "+z" },
      },
    ],
    effects: [
      {
        region: "front",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 0, 16, 6], color: p.accent },
      },
      {
        region: "front",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [2, 8, 14, 19], color: "#F0DFC0" },
      },
      {
        region: "front",
        use: "detailing.text",
        parameters: { text: p.mark, origin_cm: [5, 10], color: p.accent },
      },
      {
        region: "front",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 23, 16, 28], color: p.accent },
      },
      {
        region: "front",
        use: "detailing.pattern",
        parameters: {
          kind: "rows",
          origin_cm: [4, 8],
          rows: [".AAAAAA.", "AA....AA", "A......A"],
          symbols: { A: "#9B7249" },
        },
      },
      {
        region: "back",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [2, 4, 14, 24], color: "#EEE5CE" },
      },
      {
        region: "back",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          width_cm: 1,
          period_cm: 3,
          rect_cm: [3, 7, 13, 22],
          color: "#7D745D",
        },
      },
      {
        region: "top",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 3, 16, 4], color: "#9A8059" },
      },
    ],
  }),
);
