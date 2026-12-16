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
  children: [
    {
      key: "pallet",
      use: "model.transport.deck_pallet",
      partition: "structure",
    },
    populate("staged", "pallet:load", shipping.use, 4, shipping.parameters),
  ],
});
