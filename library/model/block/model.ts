import {
  bool,
  choice,
  defineModel,
  list,
  string,
} from "ai-sprite-asset-bench/author";
import { slab } from "ai-sprite-asset-bench/author/operations";

export const block = defineModel(
  {
    size_cm: list({ required: true }),
    material: string({ required: true }),
    cell_cm: choice([1, 10, 100] as const),
    support_top: bool({ default: false }),
  },
  (p) => ({ built: slab(p) }),
);
