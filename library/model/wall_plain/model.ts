import {
  defineModel,
  integer,
  list,
  string,
} from "ai-sprite-asset-bench/author";
import { wall } from "ai-sprite-asset-bench/author/operations";

export const wallPlain = defineModel(
  {
    width_cm: integer({ required: true, min: 1 }),
    height_cm: integer({ required: true, min: 1 }),
    thickness_cm: integer({ required: true, min: 1 }),
    material: string({ required: true }),
    openings: list(),
  },
  (p) => ({ built: wall(p) }),
);
