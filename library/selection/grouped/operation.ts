import {
  defineSelection,
  integer,
  list,
  seed,
} from "ai-sprite-asset-bench/author";
import { groupedSelection } from "ai-sprite-asset-bench/author/operations";

export const grouped = defineSelection(
  {
    seed: seed({ required: true, description: "Explicit integer seed." }),
    group_size: integer({
      default: 1,
      min: 1,
      description: "Consecutive placements sharing one draw.",
    }),
    weights: list({
      description: "Optional weights per candidate (weighted draws).",
    }),
  },
  groupedSelection,
);
