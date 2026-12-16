import { model } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
export const asset = model({
  key: "produce_island",
  pieces: [
    ...(
      [
        [3, 3],
        [97, 3],
        [3, 86],
        [97, 86],
      ] as const
    ).map(([x, z], i) => part(`leg_${i}`, [x, 0, z], [10, 70, 10], "#866649")),
    part("lower_rack", [5, 21, 6], [100, 5, 86], "#A67B51"),
    part("left_deck", [3, 70, 4], [50, 5, 92], "#BA8B56"),
    part("right_deck", [57, 66, 4], [50, 5, 92], "#BA8B56"),
    part("divider", [53, 66, 4], [4, 24, 92], "#99734F"),
    part("left_apron", [0, 58, 0], [4, 29, 100], "#AD8053"),
    part("right_apron", [106, 58, 0], [4, 29, 100], "#AD8053"),
    part("header", [4, 69, 0], [102, 23, 4], "#B58859"),
    part("rear_lip", [4, 71, 96], [102, 13, 4], "#B58859"),
    part("sales_apron", [3, 55, 96], [104, 16, 4], "#A37B50"),
    part("apple_lip", [4, 75, 92], [49, 7, 4], "#C39C6C"),
    part("greens_lip", [57, 71, 92], [49, 8, 4], "#C39C6C"),
    part("price_strip", [13, 60, 100], [84, 7, 1], "#486851"),
  ],
  regions: [
    {
      id: "apple_bin",
      kind: "box",
      role: "storage_volume",
      positionCm: [5, 75, 92],
      frame: { up: "+y", front: "+z" },
      sizeCm: [48, 88, 25],
      support: true,
    },
    {
      id: "greens_bin",
      kind: "box",
      role: "storage_volume",
      positionCm: [57, 71, 92],
      frame: { up: "+y", front: "+z" },
      sizeCm: [48, 88, 25],
      support: true,
    },
    {
      id: "prices",
      kind: "planar_region",
      role: "signage_surface",
      positionCm: [13, 60, 101],
      sizeCm: [84, 7],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "prices",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        width_cm: 9,
        period_cm: 20,
        color: "#E7D5B1",
      },
    },
  ],
});
