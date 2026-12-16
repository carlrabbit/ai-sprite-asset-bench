import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

/** Miniature shop module: brick wall with a window, a sign, and a shelf with stock. */
export const shopMiniature = defineModel(
  {
    goods_count: integer({ default: 3, min: 0, max: 20 }),
    sign_text: string({ default: "SHOP" }),
  },
  ({ goods_count, sign_text }) => ({
    partitions: [
      { name: "shell", priority: 0 },
      { name: "fixtures", priority: 1 },
    ],
    intent: {
      purpose:
        "miniature shop module: brick wall with a window, a sign, and a shelf with stock",
    },
    regions: [
      {
        id: "sign_front",
        kind: "planar_region",
        role: "signage_surface",
        positionCm: [20, 120, 14],
        sizeCm: [60, 16],
        stepCm: 1,
        targets: ["sign"],
      },
    ],
    children: [
      {
        key: "floor",
        use: "model.block",
        parameters: { size_cm: [300, 4, 200], material: "material.dark_wood" },
        partition: "shell",
      },
      {
        key: "wall",
        use: "model.wall.plain",
        parameters: {
          width_cm: 300,
          height_cm: 150,
          thickness_cm: 10,
          material: "material.plaster",
          openings: [{ id: "window", min_cm: [100, 60], size_cm: [100, 60] }],
        },
        positionCm: [0, 4, 0],
        partition: "shell",
      },
      {
        key: "sign",
        use: "model.block",
        parameters: { size_cm: [60, 16, 4], material: "material.cream" },
        positionCm: [20, 120, 10],
        partition: "fixtures",
      },
      {
        key: "shelf",
        use: "model.shelf.standard",
        parameters: { width_cm: 120, depth_cm: 40, height_cm: 104, tiers: 2 },
        positionCm: [160, 4, 60],
        partition: "fixtures",
        intent: { purpose: "display stock for sale" },
      },
      {
        key: "goods",
        place: {
          use: "placement.supported_population",
          region: "shelf:compartment_0",
          candidates: [{ use: "model.goods.crate" }],
          count: goods_count,
          orientations: [[1, 0, 0]],
          options: { gap_cm: 2 },
          partition: "fixtures",
        },
      },
    ],
    effects: [
      {
        region: "wall:front_surface",
        use: "detailing.pattern",
        parameters: {
          kind: "brick",
          brick_cm: [20, 10],
          mortar_cm: 1,
          colors: ["#9A5A44", "#C8BFAE"],
        },
      },
      {
        region: "wall:front_surface",
        use: "detailing.variation",
        parameters: { seed: 7, amplitude: 10, feature_cm: [10, 10] },
      },
      {
        region: "sign_front",
        use: "detailing.text",
        parameters: {
          text: sign_text,
          origin_cm: [4, 2],
          scale: 2,
          color: "#302B28",
        },
      },
    ],
  }),
);
