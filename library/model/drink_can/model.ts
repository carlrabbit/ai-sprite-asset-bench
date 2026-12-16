import { defineModel, string } from "ai-sprite-asset-bench/author";
import { canShape } from "./geometry";

/**
 * Appearance only: the label panel and the maker's mark are surface effects, so changing them
 * never changes the can's occupancy or depth.
 */
export const drinkCan = defineModel(
  {
    body_color: string({ default: "#B64938", description: "Body paint." }),
    metal_color: string({ default: "#B9BDC2", description: "Rim metal." }),
    label_color: string({
      default: "#C03020",
      description: "Front label panel.",
    }),
    mark: string({
      default: "K",
      description: "One-letter maker's mark, on the back.",
    }),
  },
  (p) => ({
    materials: { body: p.body_color, metal: p.metal_color },
    geometry: [canShape],
    regions: [
      {
        id: "label",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [2, 1, 9],
        sizeCm: [5, 10],
        stepCm: 1,
      },
      {
        id: "back",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [7, 1, 0],
        quarterTurns: [0, 2, 0],
        sizeCm: [5, 10],
        stepCm: 1,
      },
    ],
    effects: [
      {
        region: "label",
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [1, 3, 4, 7],
          color: p.label_color,
        },
      },
      {
        region: "back",
        use: "detailing.text",
        parameters: { text: p.mark, origin_cm: [0, 2], color: "#F4EFE2" },
      },
    ],
  }),
);
