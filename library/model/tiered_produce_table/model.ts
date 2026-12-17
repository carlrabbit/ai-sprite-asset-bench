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
export const produceTable = model({
  key: "produce_table",
  pieces: [
    ...(
      [
        [5, 5],
        [227, 5],
        [5, 112],
        [227, 112],
      ] as const
    ).map(([x, z], i) =>
      box(`leg_${i}`, [x, 0, z], [8, i < 2 ? 80 : 65, 8], graphite),
    ),
    box("lower_deck", [13, 15, 13], [214, 3, 99], oak),
    box("front_deck", [0, 65, 62], [240, 4, 63], oak),
    box("rear_deck", [0, 80, 0], [240, 4, 62], oak),
    box("rear_riser", [0, 69, 57], [240, 11, 5], pine),
    box("front_apron", [0, 54, 121], [240, 11, 4], pine),
    box("rear_apron", [0, 69, 0], [240, 11, 4], pine),
    box("left_stretcher", [5, 21, 13], [8, 6, 99], graphite),
    box("right_stretcher", [227, 21, 13], [8, 6, 99], graphite),
    ...[16, 88, 160].map((x, i) =>
      box(`price_holder_${i}`, [x, 69, 121], [46, 8, 4], graphite),
    ),
  ],
  regions: [
    ...[16, 88, 160].flatMap((x, i) => [
      support(`front_bin_${i}`, [x, 69, 112], [64, 42, 30]),
      support(`back_bin_${i}`, [x, 84, 53], [64, 42, 30]),
      surface(`price_${i}`, [x, 69, 125], [46, 8]),
    ]),
  ],
  effects: [0, 1, 2].map((i) => ({
    region: `price_${i}`,
    use: "detailing.text",
    parameters: {
      text: ["199", "249", "299"][i],
      color: cream,
      origin_cm: [12, 0],
      scale: 1,
    },
  })),
});
