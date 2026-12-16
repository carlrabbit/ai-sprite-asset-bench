import {
  type EffectInput,
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const fill = (
  region: string,
  color: string,
  rect_cm: readonly number[],
): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "fill", color, rect_cm },
});
export const ground = model({
  key: "ground",
  pieces: [
    box("slab", [0, -20, 0], [1000, 10, 800], "#8B8981"),
    box("finish", [0, -10, 0], [1000, 10, 800], "#D6CDB8"),
    box("front_walk", [0, -10, 800], [1000, 10, 200], "#B6B1A2"),
    box("east_walk", [1000, -10, 0], [150, 10, 1000], "#AAA99E"),
    box("rear_apron", [0, -10, -130], [1150, 10, 130], "#999D98"),
    box("curb_w", [0, -10, 1000], [410, 20, 10], "#9A9B91"),
    box("curb_e", [630, -10, 1000], [370, 20, 10], "#9A9B91"),
  ],
  regions: [
    {
      id: "sales_floor",
      kind: "planar_region",
      role: "interior_surface",
      positionCm: [20, 0, 780],
      sizeCm: [960, 760],
      stepCm: 10,
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "stock_floor",
      kind: "planar_region",
      role: "interior_surface",
      positionCm: [650, 0, 250],
      sizeCm: [330, 230],
      stepCm: 10,
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "paving",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 0, 1000],
      sizeCm: [1000, 200],
      stepCm: 1,
      frame: { up: "+y", front: "+z" },
    },
  ],
  effects: [
    {
      region: "sales_floor",
      use: "detailing.pattern",
      parameters: {
        kind: "checker",
        tile_cm: [40, 40],
        colors: ["#D6CDB8", "#BFC2B8"],
      },
    },
    fill("stock_floor", "#9A9B94", [0, 0, 330, 230]),
    {
      region: "paving",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        period_cm: 50,
        width_cm: 1,
        color: "#929187",
      },
    },
    {
      region: "paving",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        period_cm: 50,
        width_cm: 1,
        color: "#929187",
      },
    },
    {
      region: "paving",
      use: "detailing.variation",
      parameters: { seed: 16, amplitude: 6, feature_cm: [10, 10] },
    },
    {
      region: "paving",
      use: "detailing.wear",
      parameters: {
        seed: 17,
        intensity: 0.35,
        centers_cm: [
          [520, 95, 55],
          [165, 120, 40],
        ],
        darken: 15,
      },
    },
  ],
});
// Structural slab and finish use separate 10cm-grid boxes; floor top remains Y=0.
