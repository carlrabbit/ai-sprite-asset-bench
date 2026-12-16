import { defineModel, string } from "ai-sprite-asset-bench/author";

/** Corrugated shipping case 40x30x30 cm: flap seams on top, shipping label on the front. */
export const shippingCase = defineModel(
  {
    paper: string({ default: "#AC8B61", description: "Cardboard colour." }),
    mark: string({
      default: "F",
      description: "One-letter mark on the label.",
    }),
  },
  (p) => ({
    pieces: [
      {
        key: "cardboard",
        minCm: [0, 0, 0],
        sizeCm: [40, 30, 30],
        material: p.paper,
      },
    ],
    regions: [
      {
        id: "front",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 0, 30],
        sizeCm: [40, 30],
        stepCm: 1,
      },
      {
        id: "top",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 30, 30],
        sizeCm: [40, 30],
        stepCm: 1,
        frame: { up: "+y", front: "+z" },
      },
    ],
    effects: [
      {
        region: "front",
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [4, 13, 17, 23],
          color: "#E7DFCD",
        },
      },
      {
        region: "front",
        use: "detailing.text",
        parameters: { text: p.mark, origin_cm: [8, 14], color: "#575446" },
      },
      {
        region: "top",
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [18, 0, 22, 30],
          color: "#C0A079",
        },
      },
      {
        region: "top",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          width_cm: 1,
          period_cm: 15,
          color: "#927450",
        },
      },
    ],
  }),
);
