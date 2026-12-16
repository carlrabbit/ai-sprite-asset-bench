import { model } from "ai-sprite-asset-bench/author";

import { apple, bottle, cabbage, groups, populate, support } from "./stock";

export const checkout = model({
  key: "checkout",
  pieces: [
    { key: "base", sizeCm: [160, 80, 60], material: "material.dark_wood" },
    {
      key: "top",
      minCm: [0, 80, 0],
      sizeCm: [160, 5, 60],
      material: "material.cream",
    },
    {
      key: "till_base",
      minCm: [20, 85, 15],
      sizeCm: [35, 5, 30],
      material: "material.ink",
    },
    {
      key: "display_stem",
      minCm: [30, 90, 25],
      sizeCm: [8, 15, 8],
      material: "material.ink",
    },
    {
      key: "display",
      minCm: [20, 105, 23],
      sizeCm: [28, 20, 5],
      material: "material.ink",
    },
  ],
});

export const produceTable = model({
  key: "produce_table",
  partitions: groups,
  partition: "structure",
  regions: [
    support("apple_bin", [5, 75, 95], [48, 90, 25]),
    support("greens_bin", [57, 75, 95], [48, 90, 25]),
  ],
  children: [
    populate("apples", "apple_bin", apple, 20),
    populate("greens", "greens_bin", cabbage, 8),
  ],
  pieces: [
    ...[
      [0, 0],
      [100, 0],
      [0, 90],
      [100, 90],
    ].map(([x, z], i) => ({
      key: `leg_${i}`,
      minCm: [x, 0, z] as [number, number, number],
      sizeCm: [10, 70, 10] as [number, number, number],
      material: "material.oak",
    })),
    {
      key: "base",
      minCm: [0, 70, 0],
      sizeCm: [110, 5, 100],
      material: "material.oak",
    },
    {
      key: "front",
      minCm: [0, 75, 95],
      sizeCm: [110, 15, 5],
      material: "material.dark_wood",
    },
    {
      key: "back",
      minCm: [0, 75, 0],
      sizeCm: [110, 15, 5],
      material: "material.dark_wood",
    },
    {
      key: "left",
      minCm: [0, 75, 5],
      sizeCm: [5, 15, 90],
      material: "material.dark_wood",
    },
    {
      key: "right",
      minCm: [105, 75, 5],
      sizeCm: [5, 15, 90],
      material: "material.dark_wood",
    },
    {
      key: "divider",
      minCm: [53, 75, 5],
      sizeCm: [4, 15, 90],
      material: "material.dark_wood",
    },
  ],
});

export const coldCase = model({
  key: "cold_case",
  partitions: [
    { name: "structure", priority: 0 },
    { name: "contents", priority: 1 },
  ],
  partition: "structure",
  regions: [10, 50, 90, 130].map((y, i) => ({
    id: `tier_${i}`,
    kind: "box",
    role: "storage_volume",
    positionCm: [5, y + 3, 60],
    frame: { up: "+y", front: "+z" },
    sizeCm: [90, 55, 37],
    support: true,
  })),
  children: [10, 50, 90, 130].map((_, i) => ({
    key: `cold_stock_${i}`,
    partition: "contents",
    place: {
      use: "placement.supported_population",
      region: `tier_${i}`,
      candidates: [
        {
          use: bottle.use,
          parameters: {
            body: "#DEDFCF",
            label: "#547F70",
            cap: "#BDD3C3",
          },
        },
      ],
      count: 8,
      options: { gap_cm: 1 },
      requireAll: true,
    },
  })),
  pieces: [
    { key: "back", sizeCm: [100, 200, 5], material: "material.ink" },
    { key: "left", sizeCm: [5, 200, 60], material: "material.mortar" },
    {
      key: "right",
      minCm: [95, 0, 0],
      sizeCm: [5, 200, 60],
      material: "material.mortar",
    },
    {
      key: "header",
      minCm: [5, 180, 0],
      sizeCm: [90, 20, 60],
      material: "material.cream",
    },
    ...[10, 50, 90, 130, 170].map((y, i) => ({
      key: `shelf_${i}`,
      minCm: [5, y, 5] as [number, number, number],
      sizeCm: [90, 3, 55] as [number, number, number],
      material: "material.mortar",
    })),
  ],
});
