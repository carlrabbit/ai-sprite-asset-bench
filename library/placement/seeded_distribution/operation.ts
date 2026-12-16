import { definePlacement, integer, seed } from "ai-sprite-asset-bench/author";
import { seededPlacement } from "ai-sprite-asset-bench/author/operations";

export const seededDistribution = definePlacement(
  {
    seed: seed({ required: true, description: "Explicit integer seed." }),
    attempts: integer({
      default: 32,
      min: 1,
      description: "Attempts per requested item.",
    }),
  },
  seededPlacement,
);
