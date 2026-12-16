import { defineModel, integer, string } from "ai-sprite-asset-bench/author";
import { frame } from "ai-sprite-asset-bench/author/operations";

export const framePlain = defineModel(
  {
    width_cm: integer({ required: true, min: 1 }),
    height_cm: integer({ required: true, min: 1 }),
    depth_cm: integer({ required: true, min: 1 }),
    border_cm: integer({ required: true, min: 1 }),
    material: string({ required: true }),
  },
  (p) => ({ built: frame(p) }),
);
