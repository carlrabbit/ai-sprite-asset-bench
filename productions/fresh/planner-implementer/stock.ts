import { model } from "ai-sprite-asset-bench/author";

export type Vec = [number, number, number];
export const piece = (
  key: string,
  minCm: Vec,
  sizeCm: Vec,
  material: string,
) => ({ key, minCm, sizeCm, material });
export const stockMap = { structure: "fixtures", contents: "stock" };
export const groups = [
  { name: "structure", priority: 0 },
  { name: "contents", priority: 1 },
];
export const carton = {
  use: "model.container.folded_carton",
  parameters: { board: "#DAC08B", print: "#884B34" },
};
export const bottle = {
  use: "model.container.retail_bottle",
  parameters: { body: "#617B63", cap: "#ECDABC", label: "#D4A45C" },
};
const shipping = {
  use: "model.container.folded_carton",
  parameters: { width_cm: 40, height_cm: 28, depth_cm: 30, print: "#80664E" },
};
export function support(id: string, positionCm: Vec, sizeCm: Vec) {
  return {
    id,
    kind: "box" as const,
    role: "storage_volume",
    positionCm,
    sizeCm,
    frame: { up: "+y", front: "+z" } as const,
    support: true,
  };
}
export function populate(
  key: string,
  region: string,
  use: string | ReturnType<typeof model>,
  count: number,
  parameters?: Record<string, string | number>,
) {
  return {
    key,
    partition: "contents",
    place: {
      use: "placement.supported_population",
      region,
      candidates: [{ use, parameters }],
      count,
      options: { gap_cm: 2 },
      requireAll: true,
    },
  };
}

function produce(key: string, color: string, leaf: string, size: number) {
  return model({
    key,
    pieces: [
      piece("base", [2, 0, 2], [size - 4, 2, size - 4], color),
      piece("body_x", [0, 2, 2], [size, size - 5, size - 4], color),
      piece("body_z_front", [2, 2, size - 2], [size - 4, size - 5, 2], color),
      piece("body_z_back", [2, 2, 0], [size - 4, size - 5, 2], color),
      piece("crown", [2, size - 3, 2], [size - 4, 3, size - 4], color),
      piece(
        "leaf",
        [Math.floor(size / 2), size, 3],
        [3, 2, Math.floor(size / 2)],
        leaf,
      ),
    ],
  });
}
export const apple = produce("apple", "#B84434", "#60733F", 10);
export const cabbage = produce("cabbage", "#71914F", "#B5BA69", 19);

export const reserveRack = model({
  key: "reserve_rack",
  partitions: groups,
  partition: "structure",
  children: [
    {
      key: "rack",
      use: "model.shelf.standard",
      parameters: {
        width_cm: 150,
        depth_cm: 55,
        height_cm: 180,
        tiers: 3,
        material: "material.dark_wood",
      },
      partition: "structure",
    },
    ...[0, 1, 2].map((i) =>
      populate(
        `cartons_${i}`,
        `rack:compartment_${i}`,
        shipping.use,
        i === 1 ? 2 : 3,
        shipping.parameters,
      ),
    ),
  ],
});

export const stagedPallet = model({
  key: "staged_pallet",
  partitions: groups,
  partition: "structure",
  pieces: [
    ...[0, 44, 88].map((x) =>
      piece(`runner_${x}`, [x, 0, 0], [12, 8, 80], "#7C6147"),
    ),
    ...[0, 17, 34, 51, 68].map((z) =>
      piece(`board_${z}`, [0, 8, z], [100, 4, 12], "#A37C56"),
    ),
    piece("load_board", [2, 12, 2], [96, 2, 76], "#A7835C"),
  ],
  regions: [support("load", [2, 14, 78], [96, 76, 45])],
  children: [populate("staged", "load", shipping.use, 4, shipping.parameters)],
});
