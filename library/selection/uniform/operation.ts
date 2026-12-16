import { defineSelection, seed } from "ai-sprite-asset-bench/author";
import { uniformSelection } from "ai-sprite-asset-bench/author/operations";

export const uniform = defineSelection(
  {
    seed: seed({ required: true, description: "Explicit integer seed." }),
  },
  uniformSelection,
);
