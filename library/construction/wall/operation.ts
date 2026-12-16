import {
  choice,
  defineConstruction,
  integer,
  list,
  string,
} from "ai-sprite-asset-bench/author";
import { wall } from "ai-sprite-asset-bench/author/operations";

export const wallConstruction = defineConstruction(
  {
    width_cm: integer({ required: true, min: 1 }),
    height_cm: integer({ required: true, min: 1 }),
    thickness_cm: integer({ required: true, min: 1 }),
    material: string({ required: true }),
    cell_cm: choice([1, 10, 100] as const),
    openings: list(),
  },
  wall,
);
