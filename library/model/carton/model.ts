import {
  defineModel,
  fill,
  geometry,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

/** Gable-top carton: solid body, stepped roof along X, 2 cm fold ridge. */
const cartonShape = geometry({
  key: "carton_shape",
  size: [8, 22, 8],
  cellCm: 1,
  operations: [
    fill(slot("body"), { from: [0, 0, 0], to: [7, 16, 7] }),
    fill(slot("body"), { from: [1, 17, 0], to: [6, 17, 7] }),
    fill(slot("body"), { from: [2, 18, 0], to: [5, 18, 7] }),
    fill(slot("body"), { from: [3, 19, 0], to: [4, 19, 7] }),
    fill(slot("fold"), { from: [3, 20, 0], to: [4, 21, 7] }),
  ],
});

/** Milk and juice cartons: paper body, coloured front band, product mark and side nutrition stripe. */
export const carton = defineModel(
  {
    paper: string({ default: "#F1E9CD", description: "Carton paper." }),
    accent: string({
      default: "#638DAD",
      description: "Front band and mark colour.",
    }),
    mark: string({
      default: "M",
      description: "One-letter product mark on the front.",
    }),
  },
  (p) => ({
    materials: { body: p.paper, fold: "#DFD6BD" },
    geometry: [cartonShape],
    regions: [
      {
        id: "front",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 0, 8],
        sizeCm: [8, 17],
        stepCm: 1,
      },
      {
        id: "side",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [8, 0, 8],
        quarterTurns: [0, 1, 0],
        sizeCm: [8, 17],
        stepCm: 1,
      },
    ],
    effects: [
      {
        region: "front",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 0, 8, 5], color: p.accent },
      },
      {
        region: "front",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 14, 8, 17], color: p.accent },
      },
      {
        region: "front",
        use: "detailing.text",
        parameters: { text: p.mark, origin_cm: [1, 6], color: p.accent },
      },
      {
        region: "side",
        use: "detailing.pattern",
        parameters: { kind: "fill", rect_cm: [0, 0, 8, 4], color: p.accent },
      },
      {
        region: "side",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          width_cm: 1,
          period_cm: 2,
          rect_cm: [1, 6, 7, 13],
          color: "#8E8876",
        },
      },
    ],
  }),
);
