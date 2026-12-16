import { model } from "ai-sprite-asset-bench/author";

export const site = model({
  key: "fresh_site",
  pieces: [
    {
      key: "floor_slab",
      minCm: [0, -20, 0],
      sizeCm: [1000, 20, 800],
      material: "#C9C1AD",
    },
    {
      key: "front_apron",
      minCm: [-80, -10, 800],
      sizeCm: [1160, 10, 200],
      material: "#8E9189",
    },
    {
      key: "rear_apron",
      minCm: [-80, -10, -150],
      sizeCm: [1160, 10, 150],
      material: "#858A83",
    },
    {
      key: "west_paving",
      minCm: [-80, -10, 0],
      sizeCm: [80, 10, 800],
      material: "#96968D",
    },
    {
      key: "east_paving",
      minCm: [1000, -10, 0],
      sizeCm: [80, 10, 800],
      material: "#96968D",
    },
    {
      key: "bench_seat",
      minCm: [45, 42, 885],
      sizeCm: [150, 8, 36],
      material: "#87684E",
    },
    {
      key: "bench_leg_w",
      minCm: [60, 0, 891],
      sizeCm: [8, 42, 24],
      material: "#46534D",
    },
    {
      key: "bench_leg_e",
      minCm: [172, 0, 891],
      sizeCm: [8, 42, 24],
      material: "#46534D",
    },
    {
      key: "planter_body",
      minCm: [250, 0, 875],
      sizeCm: [72, 32, 52],
      material: "#AE6D53",
    },
    {
      key: "planter_soil",
      minCm: [256, 30, 881],
      sizeCm: [60, 3, 40],
      material: "#554738",
    },
    {
      key: "planter_leaf_1",
      minCm: [265, 33, 894],
      sizeCm: [12, 31, 12],
      material: "#54724C",
    },
    {
      key: "planter_leaf_2",
      minCm: [285, 33, 888],
      sizeCm: [12, 25, 12],
      material: "#6E8A52",
    },
    {
      key: "planter_leaf_3",
      minCm: [299, 33, 903],
      sizeCm: [12, 34, 12],
      material: "#486A49",
    },
    {
      key: "waste_bin_body",
      minCm: [1000, 0, 860],
      sizeCm: [45, 68, 45],
      material: "#46534D",
    },
    {
      key: "waste_bin_lid",
      minCm: [995, 68, 857],
      sizeCm: [55, 6, 51],
      material: "#34473D",
    },
    {
      key: "waste_bin_slot",
      minCm: [1010, 45, 905],
      sizeCm: [25, 8, 1],
      material: "#D2C9B6",
    },
    {
      key: "delivery_pallet_top",
      minCm: [100, 0, -95],
      sizeCm: [120, 8, 80],
      material: "#987653",
    },
    ...[0, 1, 2, 3].map((i) => ({
      key: `pallet_slats_${i}`,
      minCm: [100 + i * 36, 8, -95] as [number, number, number],
      sizeCm: [12, 3, 80] as [number, number, number],
      material: "#A98962",
    })),
    ...[0, 1, 2].map((i) => ({
      key: `pallet_runner_${i}`,
      minCm: [100, 0, -95 + i * 36] as [number, number, number],
      sizeCm: [120, 8, 12] as [number, number, number],
      material: "#745D45",
    })),
  ],
  regions: [
    {
      id: "front_walk",
      kind: "box",
      role: "aisle_volume",
      positionCm: [340, 0, 800],
      sizeCm: [420, 10, 200],
    },
  ],
  intent: {
    purpose:
      "FRESH grocery site, flush thresholds, front pavement and rear delivery apron",
  },
});
