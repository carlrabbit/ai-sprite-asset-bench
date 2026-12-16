import {
  defineModel,
  fill,
  geometry,
  point,
  slot,
  string,
} from "ai-sprite-asset-bench/author";

/** Shrub at 10 cm: a rounded stepped crown; blossoms are individual cells. */
const shrub = geometry({
  key: "planter_shrub",
  size: [4, 4, 4],
  cellCm: 10,
  originCm: [-3, -40, -3],
  operations: [
    fill(slot("leaf"), { from: [0, 0, 1], to: [3, 1, 2] }),
    fill(slot("leaf"), { from: [1, 0, 0], to: [2, 2, 3] }),
    fill(slot("light"), { from: [1, 3, 1], to: [2, 3, 2] }),
    fill(slot("light"), { from: [0, 2, 1], to: [3, 2, 2] }),
    point(slot("bloom"), [1, 3, 2]),
    point(slot("bloom"), [3, 2, 1]),
    point(slot("bloom"), [0, 1, 2]),
    point(slot("bloom"), [2, 1, 3]),
  ],
});

export const planter = defineModel(
  {
    box_color: string({ default: "#6E5238" }),
    leaf_color: string({ default: "#3F7A3D" }),
    bloom_color: string({ default: "#E7A63C" }),
  },
  (p) => ({
    materials: { leaf: p.leaf_color, light: "#5C9A48", bloom: p.bloom_color },
    pieces: [
      { key: "box", sizeCm: [46, 36, 46], material: p.box_color },
      {
        key: "rim",
        minCm: [0, 36, 0],
        sizeCm: [46, 4, 4],
        material: "#8A6B4B",
      },
      {
        key: "rim_front",
        minCm: [0, 36, 42],
        sizeCm: [46, 4, 4],
        material: "#8A6B4B",
      },
      {
        key: "rim_left",
        minCm: [0, 36, 4],
        sizeCm: [4, 4, 38],
        material: "#8A6B4B",
      },
      {
        key: "rim_right",
        minCm: [42, 36, 4],
        sizeCm: [4, 4, 38],
        material: "#8A6B4B",
      },
      {
        key: "soil",
        minCm: [4, 36, 4],
        sizeCm: [38, 4, 38],
        material: "#3B2E22",
      },
    ],
    geometry: [shrub],
  }),
);
