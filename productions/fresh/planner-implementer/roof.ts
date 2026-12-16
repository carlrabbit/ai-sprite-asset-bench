import { model } from "ai-sprite-asset-bench/author";

export const roof = model({
  key: "fresh_roof",
  pieces: [
    {
      key: "roof_slab",
      minCm: [0, 0, 0],
      sizeCm: [1000, 20, 800],
      material: "#D3CCB9",
    },
    {
      key: "parapet_front",
      minCm: [0, 20, 780],
      sizeCm: [1000, 50, 20],
      material: "#D7D0BE",
    },
    {
      key: "parapet_back",
      minCm: [0, 20, 0],
      sizeCm: [1000, 50, 20],
      material: "#D7D0BE",
    },
    {
      key: "parapet_west",
      minCm: [0, 20, 20],
      sizeCm: [20, 50, 760],
      material: "#D7D0BE",
    },
    {
      key: "parapet_east",
      minCm: [980, 20, 20],
      sizeCm: [20, 50, 760],
      material: "#D7D0BE",
    },
    {
      key: "hatch_rim",
      minCm: [400, 20, 380],
      sizeCm: [120, 8, 100],
      material: "#46534D",
    },
    {
      key: "hatch_panel",
      minCm: [405, 28, 385],
      sizeCm: [110, 4, 90],
      material: "#A8B6B0",
    },
    {
      key: "ceiling_light_a",
      minCm: [160, -3, 390],
      sizeCm: [150, 3, 12],
      material: "#EEE3C5",
    },
    {
      key: "ceiling_light_b",
      minCm: [610, -3, 390],
      sizeCm: [150, 3, 12],
      material: "#EEE3C5",
    },
    {
      key: "ceiling_light_stock",
      minCm: [780, -3, 90],
      sizeCm: [100, 3, 12],
      material: "#EEE3C5",
    },
  ],
  regions: [
    {
      id: "equipment_mount",
      kind: "frame",
      role: "equipment_frame",
      positionCm: [0, 20, 0],
      frame: { up: "+y", front: "+z" },
    },
  ],
  intent: {
    purpose:
      "independently removable roof, perimeter parapet, access hatch and ceiling fixtures",
  },
});

export const rooftopEquipment = model({
  key: "fresh_rooftop_equipment",
  pieces: [
    {
      key: "condenser_base",
      minCm: [130, 0, 100],
      sizeCm: [200, 8, 120],
      material: "#46534D",
    },
    {
      key: "condenser_case",
      minCm: [140, 8, 108],
      sizeCm: [180, 90, 104],
      material: "#AAAFA7",
    },
    {
      key: "condenser_top",
      minCm: [145, 98, 113],
      sizeCm: [170, 6, 94],
      material: "#8C9691",
    },
    ...[0, 1, 2, 3, 4, 5].map((i) => ({
      key: `condenser_louver_${i}`,
      minCm: [151 + i * 26, 28, 213] as [number, number, number],
      sizeCm: [15, 42, 2] as [number, number, number],
      material: "#52635A",
    })),
    {
      key: "vent_base",
      minCm: [630, 0, 540],
      sizeCm: [110, 15, 95],
      material: "#56645C",
    },
    {
      key: "vent_hood",
      minCm: [645, 15, 550],
      sizeCm: [80, 55, 75],
      material: "#77827A",
    },
    {
      key: "vent_cap",
      minCm: [635, 70, 542],
      sizeCm: [100, 8, 92],
      material: "#46534D",
    },
    {
      key: "service_duct",
      minCm: [820, 0, 160],
      sizeCm: [50, 65, 50],
      material: "#7F8982",
    },
    {
      key: "service_cowl",
      minCm: [812, 65, 152],
      sizeCm: [66, 8, 66],
      material: "#46534D",
    },
  ],
  regions: [
    {
      id: "base",
      kind: "frame",
      role: "mounting_frame",
      positionCm: [0, 0, 0],
      frame: { up: "+y", front: "+z" },
    },
  ],
  intent: {
    purpose:
      "roof mounted condenser, ventilation hood and service duct with actual housings and grilles",
  },
});
