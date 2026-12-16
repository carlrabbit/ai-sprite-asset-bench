import {
  choice,
  defineConstruction,
  integer,
  list,
  string,
} from "ai-sprite-asset-bench/author";
import { shelving } from "ai-sprite-asset-bench/author/operations";

export const shelvingConstruction = defineConstruction(
  {
    width_cm: integer({ required: true, min: 1 }),
    depth_cm: integer({ required: true, min: 1 }),
    height_cm: integer({ required: true, min: 1 }),
    side_cm: integer({ default: 2, min: 0 }),
    back_cm: integer({ default: 0, min: 0 }),
    board_cm: integer({ required: true, min: 1 }),
    tiers: integer({ min: 1 }),
    board_bottoms_cm: list(),
    material: string({ required: true }),
    cell_cm: choice([1, 10, 100] as const),
  },
  shelving,
);
