import { defineSelection, list, seed } from "ai-sprite-asset-bench/author";
import { weightedSelection } from "ai-sprite-asset-bench/author/operations";

export const weighted = defineSelection(
  {
    seed: seed({ required: true, description: "Explicit integer seed." }),
    weights: list({
      required: true,
      description:
        "One non-negative finite weight per candidate, positive total.",
    }),
  },
  weightedSelection,
);
