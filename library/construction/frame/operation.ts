import {
  choice,
  defineConstruction,
  integer,
  string,
} from "ai-sprite-asset-bench/author";
import { frame } from "ai-sprite-asset-bench/author/operations";

export const frameConstruction = defineConstruction(
  {
    width_cm: integer({ required: true, min: 1 }),
    height_cm: integer({ required: true, min: 1 }),
    depth_cm: integer({ required: true, min: 1 }),
    border_cm: integer({ required: true, min: 1 }),
    material: string({ required: true }),
    cell_cm: choice([1, 10, 100] as const),
    aperture_role: string(),
  },
  frame,
);
