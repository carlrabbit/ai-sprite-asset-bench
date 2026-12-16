import {
  type CandidateInput,
  type ChildInput,
  type ModelRef,
  model,
} from "ai-sprite-asset-bench/author";
import { outdoorStand } from "./branded-fixtures";
import { impulseTray, promotionIsland, receiptRoll } from "./retail-displays";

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
const loaves = [candidate("model.bread_loaf")];
const products = { cans, bottles, boxes, milk, juice, trays, shipping, loaves };
type Shelf = readonly [
  family: keyof typeof products,
  count: number,
  palette: number,
];
const stockTiers = (shelves: readonly Shelf[], seed: number) =>
  shelves.map(([family, count, palette], index) => {
    const variants = products[family];
    return tier(count, seed + index, ...variants.slice(palette, palette + 1));
  });

const gondolaStocked = (id: string, west: Tier[], east: Tier[]) =>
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

// Four shelves per face, from bottom to top. Palette numbers select a facing per shelf.
const gondolaSchedules = {
  a: [
    {
      west: [
        ["shipping", 2, 0],
        ["cans", 15, 0],
        ["cans", 12, 1],
        ["cans", 13, 0],
      ],
      east: [
        ["boxes", 8, 0],
        ["boxes", 10, 1],
        ["boxes", 9, 0],
        ["cans", 12, 0],
      ],
    },
    {
      west: [
        ["cans", 15, 1],
        ["cans", 12, 2],
        ["bottles", 15, 0],
        ["cans", 10, 1],
      ],
      east: [
        ["boxes", 10, 1],
        ["cans", 12, 1],
        ["boxes", 8, 1],
        ["loaves", 6, 0],
      ],
    },
    {
      west: [
        ["shipping", 2, 1],
        ["bottles", 15, 1],
        ["cans", 15, 0],
        ["cans", 13, 2],
      ],
      east: [
        ["boxes", 8, 0],
        ["boxes", 9, 0],
        ["cans", 12, 2],
        ["cans", 10, 2],
      ],
    },
  ],
  b: [
    {
      west: [
        ["loaves", 6, 0],
        ["loaves", 6, 0],
        ["boxes", 9, 1],
        ["loaves", 6, 0],
      ],
      east: [
        ["juice", 15, 0],
        ["bottles", 16, 1],
        ["juice", 15, 0],
        ["cans", 14, 2],
      ],
    },
    {
      west: [
        ["boxes", 8, 0],
        ["loaves", 6, 0],
        ["loaves", 6, 0],
        ["cans", 12, 0],
      ],
      east: [
        ["bottles", 15, 0],
        ["juice", 15, 1],
        ["bottles", 12, 0],
        ["cans", 12, 1],
      ],
    },
    {
      west: [
        ["loaves", 6, 0],
        ["boxes", 9, 1],
        ["loaves", 6, 0],
        ["loaves", 6, 0],
      ],
      east: [
        ["juice", 12, 1],
        ["milk", 15, 0],
        ["bottles", 15, 1],
        ["cans", 10, 2],
      ],
    },
  ],
} satisfies Record<"a" | "b", { west: Shelf[]; east: Shelf[] }[]>;

export const gondolaRow = (row: keyof typeof gondolaSchedules) =>
  gondolaSchedules[row].map(({ west, east }, index) =>
    gondolaStocked(
      `gondola_${row}_${index}`,
      stockTiers(west, 100 + index * 19),
      stockTiers(east, 200 + index * 19),
    ),
  );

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
const wallSchedules = [
  [
    ["shipping", 2, 0],
    ["cans", 12, 1],
    ["boxes", 10, 1],
    ["cans", 10, 0],
    ["cans", 8, 2],
  ],
  [
    ["boxes", 9, 0],
    ["loaves", 8, 0],
    ["boxes", 10, 1],
    ["boxes", 8, 0],
    ["loaves", 4, 0],
  ],
  [
    ["shipping", 2, 1],
    ["shipping", 2, 0],
    ["boxes", 10, 0],
    ["cans", 12, 2],
    ["cans", 8, 1],
  ],
] satisfies Shelf[][];

export const wallBays = wallSchedules.map((shelves, i) =>
  singleStocked(
    `stocked_wall_${i}`,
    "model.retail_wall_shelf",
    stockTiers(shelves, 300 + 11 * i),
  ),
);

// Short gable cartons fit the fourth shelf. Only shallow trays use the low top tier.
export const rearCoolerSchedules = [
  [
    ["milk", 14, 0],
    ["milk", 16, 0],
    ["milk", 15, 1],
    ["milk", 12, 0],
    ["trays", 8, 1],
  ],
  [
    ["juice", 14, 0],
    ["juice", 16, 1],
    ["bottles", 15, 1],
    ["juice", 12, 0],
    ["trays", 8, 1],
  ],
  [
    ["trays", 10, 0],
    ["trays", 12, 1],
    ["trays", 10, 0],
    ["milk", 12, 1],
    ["trays", 8, 0],
  ],
  [
    ["trays", 8, 1],
    ["bottles", 16, 0],
    ["juice", 15, 0],
    ["juice", 12, 1],
    ["trays", 8, 0],
  ],
] satisfies [Shelf[], Shelf[], Shelf[], Shelf[]];

export const eastCoolerSchedules = [
  [
    ["juice", 14, 1],
    ["bottles", 16, 0],
    ["juice", 15, 0],
    ["juice", 12, 1],
    ["trays", 8, 1],
  ],
  [
    ["trays", 8, 0],
    ["milk", 16, 1],
    ["bottles", 15, 1],
    ["milk", 12, 0],
    ["trays", 8, 0],
  ],
] satisfies Shelf[][];

export const chilledBay = (
  id: string,
  use: ModelRef,
  shelves: readonly Shelf[],
  seed: number,
) => singleStocked(id, use, stockTiers(shelves, seed));

export const stockedPromotion = model({
  key: "stocked_promotion",
  partition: "fixtures",
  partitions: subparts,
  children: [
    { key: "island", use: promotionIsland, partition: "fixtures" },
    populate("west_lower", "island:west_0", tier(8, 801, ...boxes)),
    populate("west_upper", "island:west_1", tier(12, 802, ...cans)),
    populate("east_lower", "island:east_0", tier(12, 803, ...bottles)),
    populate("east_upper", "island:east_1", tier(8, 804, ...loaves)),
  ],
});

export const stockedCheckout = model({
  key: "stocked_checkout",
  partition: "fixtures",
  partitions: subparts,
  children: [
    { key: "counter", use: "model.checkout_counter" },
    {
      key: "bagging",
      use: "model.bagging_table",
      positionCm: [65, 0, 0],
      orientation: { up: "+y", front: "+x" },
    },
    { key: "impulse", use: impulseTray, positionCm: [5, 92, 0] },
    { key: "receipt", use: receiptRoll, positionCm: [109, 92, 6] },
    populate("counter_cans", "impulse:cans", tier(5, 805, ...cans)),
  ],
});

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
    // Stack two additional tiers directly on the two rear cases.
    ...(
      [
        [5, 14, 5],
        [50, 14, 5],
        [5, 14, 40],
        [50, 14, 40],
        [5, 44, 5],
        [50, 44, 5],
        [5, 74, 5],
        [50, 74, 5],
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
