import { choice, definePlacement, integer } from "ai-sprite-asset-bench/author";
import { linearPlacement } from "ai-sprite-asset-bench/author/operations";

export const linear = definePlacement(
  {
    axis: choice(["u", "v"] as const, {
      default: "u",
      description: "Row direction.",
    }),
    inset_start_cm: integer({
      default: 0,
      min: 0,
      description: "Gap before the first item along the axis.",
    }),
    inset_end_cm: integer({
      default: 0,
      min: 0,
      description: "Gap after the last item.",
    }),
    inset_perp_cm: integer({
      default: 0,
      min: 0,
      description: "Inset from both perpendicular edges.",
    }),
    align: choice(["min", "center", "max"] as const, {
      default: "min",
      description: "Perpendicular alignment.",
    }),
    gap_cm: integer({
      default: 0,
      min: 0,
      description: "Spacing between neighbors in cm.",
    }),
  },
  linearPlacement,
);
