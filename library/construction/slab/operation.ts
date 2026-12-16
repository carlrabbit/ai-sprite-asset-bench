import {
  bool,
  choice,
  defineConstruction,
  list,
  string,
} from "ai-sprite-asset-bench/author";
import { slab } from "ai-sprite-asset-bench/author/operations";

export const slabConstruction = defineConstruction(
  {
    size_cm: list({ required: true }),
    material: string({ required: true }),
    cell_cm: choice([1, 10, 100] as const),
    support_top: bool({ default: false }),
    support_role: string(),
  },
  slab,
);
