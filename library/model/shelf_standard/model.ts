import { defineModel, integer, reference } from "ai-sprite-asset-bench/author";
import { shelving } from "ai-sprite-asset-bench/author/operations";

/** Open shelf: 2 cm sides, 2 cm back, 2 cm boards, evenly spaced tiers. */
export const shelfStandard = defineModel(
  {
    width_cm: integer({ default: 120, min: 40, max: 400 }),
    depth_cm: integer({ default: 40, min: 20, max: 120 }),
    height_cm: integer({ default: 104, min: 40, max: 300 }),
    tiers: integer({ default: 2, min: 1, max: 8 }),
    material: reference({ default: "material.oak", refKinds: ["material"] }),
  },
  (p) => ({ built: shelving({ ...p, side_cm: 2, back_cm: 2, board_cm: 2 }) }),
);
