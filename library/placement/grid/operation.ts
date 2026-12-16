import { definePlacement, integer, list } from "ai-sprite-asset-bench/author";
import { gridPlacement } from "ai-sprite-asset-bench/author/operations";

export const grid = definePlacement(
  {
    pitch_cm: list({
      description:
        "[u, v] slot pitch in cm (default: largest footprint plus gap).",
    }),
    gap_cm: integer({
      default: 0,
      min: 0,
      description: "Spacing between neighbors in cm.",
    }),
    inset_u_cm: integer({
      default: 0,
      min: 0,
      description: "Inset from the U edges.",
    }),
    inset_v_cm: integer({
      default: 0,
      min: 0,
      description: "Inset from the V edges.",
    }),
  },
  gridPlacement,
);
