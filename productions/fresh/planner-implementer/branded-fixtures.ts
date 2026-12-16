import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const pine = "#23594B";
const graphite = "#303B3B";
const oak = "#B98C52";
const cream = "#E8DFC8";
const rail = "#DDA34D";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const surface = (
  id: string,
  positionCm: Vec3,
  sizeCm: readonly [number, number],
): RegionInput => ({
  id,
  kind: "planar_region",
  role: "exterior_surface",
  positionCm,
  sizeCm,
  stepCm: 1,
});
const support = (
  id: string,
  positionCm: Vec3,
  sizeCm: Vec3,
  front: "+z" | "-z" = "+z",
): RegionInput => ({
  id,
  kind: "box",
  role: "storage_volume",
  positionCm,
  sizeCm,
  support: true,
  frame: { up: "+y", front },
});
export const gondolaEnd = model({
  key: "gondola_end",
  pieces: [
    box("plinth", [0, 0, 0], [90, 8, 10], graphite),
    box("backplate", [4, 8, 1], [82, 142, 4], pine),
    box("left_trim", [0, 8, 0], [4, 152, 10], graphite),
    box("right_trim", [86, 8, 0], [4, 152, 10], graphite),
    box("cap", [4, 150, 0], [82, 10, 10], pine),
    box("inset_panel", [12, 85, 5], [66, 55, 2], cream),
    box("price_lip", [8, 35, 5], [74, 4, 5], rail),
  ],
  regions: [surface("poster", [12, 85, 7], [66, 55])],
  effects: [
    {
      region: "poster",
      use: "detailing.text",
      parameters: { text: "FRESH", color: pine, origin_cm: [4, 30], scale: 2 },
    },
    {
      region: "poster",
      use: "detailing.text",
      parameters: {
        text: "SALE",
        color: "#B64938",
        origin_cm: [10, 5],
        scale: 2,
      },
    },
  ],
});

export const outdoorStand = model({
  key: "outdoor_stand",
  pieces: [
    ...(
      [
        [3, 3],
        [171, 3],
        [3, 51],
        [171, 51],
      ] as const
    ).map(([x, z], i) => box(`leg_${i}`, [x, 0, z], [6, 72, 6], graphite)),
    box("deck", [0, 72, 0], [180, 4, 60], oak),
    box("back_rail", [0, 76, 0], [180, 12, 4], pine),
    box("apron", [0, 62, 56], [180, 10, 4], pine),
    box("lower_shelf", [9, 20, 9], [162, 3, 42], oak),
  ],
  regions: [
    support("left", [12, 76, 52], [64, 42, 30]),
    support("right", [102, 76, 52], [64, 42, 30]),
    surface("sign", [0, 62, 60], [180, 10]),
  ],
  effects: [
    {
      region: "sign",
      use: "detailing.text",
      parameters: {
        text: "TODAY FRESH",
        color: cream,
        origin_cm: [25, 1],
        scale: 1,
      },
    },
  ],
});
