import { choice, definePlacement, integer } from "ai-sprite-asset-bench/author";
import { supportedPlacement } from "ai-sprite-asset-bench/author/operations";

export const supportedPopulation = definePlacement(
  {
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
    group: choice(["none", "row"] as const, {
      default: "none",
      description: "'row': one candidate kind per row.",
    }),
  },
  supportedPlacement,
);
