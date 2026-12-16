import {
  type CandidateInput,
  type ChildInput,
  type ModelRef,
  model,
} from "ai-sprite-asset-bench/author";
import { outdoorStand } from "./branded-fixtures";

type Tier = {
  candidates: readonly CandidateInput[];
  count: number;
  seed: number;
};
const candidate = (
  use: ModelRef,
  parameters?: Record<string, unknown>,
): CandidateInput => ({ use, parameters });
const tier = (
  count: number,
  seed: number,
  ...candidates: CandidateInput[]
): Tier => ({ count, seed, candidates });
// Start each shelf row at the shopper-facing edge. Each row uses one package variant.
const populate = (key: string, region: string, t: Tier): ChildInput => ({
  key,
  partition: "stock",
  place: {
    use: "placement.supported_population",
    region,
    candidates: t.candidates,
    count: t.count,
    stepCm: 1,
    options: { gap_cm: 1, inset_u_cm: 1, inset_v_cm: 1, group: "row" },
    select: { use: "selection.uniform", options: { seed: t.seed } },
    requireAll: true,
  },
});
const subparts = [
  { name: "fixtures", priority: 0 },
  { name: "stock", priority: 1 },
];
const cans = [
  candidate("model.container.drink_can", {
    body_color: "#B64938",
    label_color: "#F2D8A5",
    mark: "T",
  }),
  candidate("model.container.drink_can", {
    body_color: "#A0A75A",
    label_color: "#F4E6C6",
    mark: "P",
  }),
  candidate("model.container.drink_can", {
    body_color: "#E1BD6A",
    label_color: "#B64938",
    mark: "B",
  }),
];
const bottles = [
  candidate("model.capped_drink_bottle", {
    body: "#526846",
    accent: "#A84633",
  }),
  candidate("model.capped_drink_bottle", {
    body: "#936747",
    accent: "#587B68",
  }),
];
const boxes = [
  candidate("model.cereal_box", {
    paper: "#E9C07C",
    accent: "#A84B32",
    mark: "O",
  }),
  candidate("model.cereal_box", {
    paper: "#DDDBBD",
    accent: "#5C8871",
    mark: "W",
  }),
];
const milk = [
  candidate("model.gable_carton", {
    paper: "#F1E9CD",
    accent: "#638DAD",
    mark: "M",
  }),
  candidate("model.gable_carton", {
    paper: "#F1E9CD",
    accent: "#71956B",
    mark: "M",
  }),
];
const juice = [
  candidate("model.gable_carton", {
    paper: "#F1E9CD",
    accent: "#D18D40",
    mark: "J",
  }),
  candidate("model.gable_carton", {
    paper: "#F1E9CD",
    accent: "#A84B32",
    mark: "J",
  }),
];
const trays = [
  candidate("model.chilled_food_tray", { contents: "#C88176" }),
  candidate("model.chilled_food_tray", { contents: "#D8C6A0" }),
];
const shipping = [
  candidate("model.shipping_case", { paper: "#AC8B61", mark: "F" }),
  candidate("model.shipping_case", { paper: "#C5AB82", mark: "S" }),
];
// Each of the two faces is four distinct tiers; top clear height 20cm, so no tall cartons or bottles.
// Rows start at the outward support edge. Vary product families across bays, not random across scene.
export const preserve = (s: number): Tier[] => [
  tier(2, s, ...shipping),
  tier(15, s + 1, ...cans),
  tier(15, s + 2, ...bottles),
  tier(13, s + 3, ...cans),
];
export const cereal = (s: number): Tier[] => [
  tier(8, s, ...boxes),
  tier(10, s + 1, ...boxes),
  tier(9, s + 2, ...boxes),
  tier(12, s + 3, ...cans),
];
export const bakery = (s: number): Tier[] => [
  tier(6, s, candidate("model.bread_loaf")),
  tier(6, s + 1, candidate("model.bread_loaf")),
  tier(9, s + 2, ...boxes),
  tier(6, s + 3, candidate("model.bread_loaf")),
];
export const beverage = (s: number): Tier[] => [
  tier(15, s, ...juice),
  tier(16, s + 1, ...bottles),
  tier(15, s + 2, ...juice),
  tier(14, s + 3, ...cans),
];
export const gondolaStocked = (id: string, west: Tier[], east: Tier[]) =>
  model({
    key: id,
    partitions: subparts,
    partition: "fixtures",
    children: [
      { key: "bay", use: "model.grocery_gondola", partition: "fixtures" },
      ...west.map((t, i) => populate(`west_${i}`, `bay:front${i}`, t)),
      ...east.map((t, i) => populate(`east_${i}`, `bay:back${i}`, t)),
    ],
  });
export const singleStocked = (id: string, use: ModelRef, tiers: Tier[]) =>
  model({
    key: id,
    partitions: subparts,
    partition: "fixtures",
    children: [
      { key: "bay", use, partition: "fixtures" },
      ...tiers.map((t, i) => populate(`goods_${i}`, `bay:tier_${i}`, t)),
    ],
  });
export const wallStock = (s: number): Tier[] => [
  tier(2, s, ...shipping),
  tier(12, s + 1, ...cans),
  tier(10, s + 2, ...boxes),
  tier(10, s + 3, ...boxes),
  tier(8, s + 4, ...cans),
];
export const chilled = (s: number, variant: number): Tier[] => [
  tier(8, s, ...trays),
  tier(16, s + 1, ...(variant === 0 ? milk : juice)),
  tier(15, s + 2, ...(variant === 0 ? milk : bottles)),
  // clear height 24cm on tier 3; cartons fit, tall bottles do not.
  tier(12, s + 3, ...(variant === 0 ? milk : juice)),
  tier(8, s + 4, ...trays),
];
// The raised crate insert keeps the fruit visible above the rim.
const loadedCrate = (id: string, t: Tier) =>
  model({
    key: id,
    partitions: subparts,
    partition: "fixtures",
    children: [
      {
        key: "crate",
        use: "model.slatted_produce_crate",
        parameters: { display_insert: true },
        partition: "fixtures",
      },
      populate("fruit", "crate:contents", t),
    ],
  });
const fruits = [
  tier(
    14,
    601,
    candidate("model.apple", { skin: "#B84937" }),
    candidate("model.apple", { skin: "#CF6845" }),
    candidate("model.apple", { skin: "#8CA755" }),
  ),
  tier(
    14,
    602,
    candidate("model.orange", { skin: "#E6A047" }),
    candidate("model.orange", { skin: "#E2B55D" }),
  ),
  tier(10, 603, candidate("model.potato")),
  tier(6, 604, candidate("model.lettuce")),
  tier(6, 605, candidate("model.carrot")),
  tier(
    12,
    606,
    candidate("model.apple", { skin: "#A8AC57" }),
    candidate("model.apple", { skin: "#D2BA68" }),
  ),
] as const;
const crateOn = (
  key: string,
  region: string,
  t: Tier,
  seed: number,
): ChildInput => ({
  key,
  partition: "stock",
  place: {
    use: "placement.supported_population",
    region,
    candidates: [candidate(loadedCrate(`loaded_${key}`, t))],
    count: 1,
    stepCm: 1,
    options: { gap_cm: 0, inset_u_cm: 2, inset_v_cm: 1 },
    select: { use: "selection.uniform", options: { seed } },
    requireAll: true,
  },
});
// Loaded display crates travel with the stock partition.
export const produce = model({
  key: "stocked_produce",
  partitions: subparts,
  partition: "fixtures",
  children: [
    { key: "table", use: "model.tiered_produce_table", partition: "fixtures" },
    ...fruits.map((t, i) =>
      crateOn(
        `display_${i}`,
        `table:${i < 3 ? `front_bin_${i}` : `back_bin_${i - 3}`}`,
        t,
        620 + i,
      ),
    ),
  ],
});
export const exteriorProduce = model({
  key: "exterior_produce",
  children: [
    { key: "stand", use: outdoorStand },
    crateOn("out_left", "stand:left", fruits[0], 630),
    crateOn("out_right", "stand:right", fruits[1], 631),
  ],
  partitions: subparts,
  partition: "fixtures",
});
export const reserveRack = singleStocked(
  "stocked_reserve",
  "model.stockroom_rack",
  [
    tier(3, 701, ...shipping),
    tier(3, 702, ...shipping),
    tier(3, 703, ...shipping),
    tier(2, 704, ...shipping),
  ],
);
export const loadedPallet = model({
  key: "loaded_pallet",
  partitions: subparts,
  partition: "fixtures",
  children: [
    { key: "pallet", use: "model.wood_pallet", partition: "fixtures" },
    // Stack a second tier directly on the two rear cases.
    ...(
      [
        [5, 14, 5],
        [50, 14, 5],
        [5, 14, 40],
        [50, 14, 40],
        [5, 44, 5],
        [50, 44, 5],
      ] as const
    ).map((p, i) => ({
      key: `case_${i}`,
      use: "model.shipping_case",
      parameters: { mark: i % 2 ? "S" : "F" },
      positionCm: p,
      partition: "stock",
    })),
  ],
});
