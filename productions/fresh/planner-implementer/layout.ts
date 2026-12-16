// FRESH plan: the complete store assembly on the A1 floor plan (see the milestone handoff for the route allocations).
// Coordinates: X east, Z south (front, storefront at Z = 800), Y up, all in cm. Partitions are local to this root.
import {
  type ChildInput,
  type Facing,
  type ModelRef,
  model,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { ground, roof, shellChildren } from "./architecture";
import {
  appleTier,
  bakery,
  beverage,
  c,
  cereal,
  chilled,
  fruits,
  orangeTier,
  populate,
  preserve,
  reserve,
  type Tier,
  wallStock,
} from "./assortment";
import {
  bagging,
  checkout,
  gondolaEnd,
  handTruck,
  outdoorStand,
  planter,
  produceTable,
} from "./fixtures";

// Configurable fixtures are library models, referenced by catalog id. Their support region ids (tier_*,
// front0..3, back0..3) are the names populated below.
const GONDOLA = "model.fixture.gondola";
const WALL_BAY = "model.fixture.wall_bay";
const OPEN_COOLER = "model.fixture.open_cooler";
const STOCK_RACK = "model.fixture.stock_rack";

const subparts = [
  { name: "fixtures", priority: 0 },
  { name: "stock", priority: 1 },
];

/** Place a child on the partition named by the parent's grouping. */
const place = (
  key: string,
  use: ModelRef,
  positionCm: Vec3,
  partition: string,
  orientation?: Facing,
): ChildInput => ({
  key,
  use,
  positionCm,
  partition,
  orientation,
});

/** A stocked fixture: stock children map to the stock group and the fixture into the fixtures group. */
const stocked = (
  key: string,
  use: ModelRef,
  positionCm: Vec3,
  orientation?: Facing,
): ChildInput => ({
  key,
  use,
  positionCm,
  orientation,
  partitionMap: { fixtures: "fixtures", stock: "stock" },
});

/** Double-faced gondola with explicit west and east tier recipes. */
export const gondolaStocked = (id: string, west: Tier[], east: Tier[]) =>
  model({
    key: id,
    partitions: subparts,
    partition: "fixtures",
    children: [
      { key: "bay", use: GONDOLA, partition: "fixtures" },
      ...west.map((t, i) => populate(`west_${i}`, `bay:front${i}`, t)),
      ...east.map((t, i) => populate(`east_${i}`, `bay:back${i}`, t)),
    ],
  });

/** Single-faced fixture with one population per support tier. */
export const singleStocked = (
  id: string,
  use: ModelRef,
  tiers: Tier[],
  parameters?: Record<string, unknown>,
) =>
  model({
    key: id,
    partitions: subparts,
    partition: "fixtures",
    children: [
      { key: "bay", use, parameters, partition: "fixtures" },
      ...tiers.map((t, i) => populate(`goods_${i}`, `bay:tier_${i}`, t)),
    ],
  });

// ---- Sales floor gondolas: two rows of three double-faced bays, with end panels ---------------------

const gondolaRows: ChildInput[] = [];
for (const [row, x, western, eastern] of [
  ["a", 190, preserve, cereal],
  ["b", 430, bakery, beverage],
] as const) {
  for (let i = 0; i < 3; i++) {
    const id = `gondola_${row}_${i}`;
    gondolaRows.push(
      stocked(
        id,
        gondolaStocked(id, western(i), eastern(i)),
        [x + 90, 0, 200 + 100 * i],
        { up: "+y", front: "-x" },
      ),
    );
  }
  gondolaRows.push(
    place(`${row}_rear_end`, gondolaEnd, [x + 90, 0, 200], "fixtures", {
      up: "+y",
      front: "-z",
    }),
  );
  gondolaRows.push(
    place(`${row}_front_end`, gondolaEnd, [x, 0, 500], "fixtures"),
  );
}

// ---- West wall bays and refrigerated merchandisers --------------------------------------------------

const wallRows: ChildInput[] = Array.from({ length: 3 }, (_, i) =>
  stocked(
    `wall_${i}`,
    singleStocked(`stocked_wall_${i}`, WALL_BAY, wallStock(i)),
    [20, 0, 310 + 100 * i],
    { up: "+y", front: "+x" },
  ),
);

const coolerRows: ChildInput[] = [
  ...Array.from({ length: 4 }, (_, i) =>
    stocked(
      `rear_cooler_${i}`,
      singleStocked(`stocked_rear_cooler_${i}`, OPEN_COOLER, chilled(i, i % 2)),
      [90 + 120 * i, 0, 20],
    ),
  ),
  ...Array.from({ length: 2 }, (_, i) =>
    stocked(
      `east_cooler_${i}`,
      singleStocked(
        `stocked_east_cooler_${i}`,
        OPEN_COOLER,
        chilled(i, i % 2),
        {
          width_cm: 110,
        },
      ),
      [980, 0, 300 + 110 * i],
      { up: "+y", front: "-x" },
    ),
  ),
];

// ---- Produce: loaded open crates on the table, and on the outdoor stand ---------------------------------

/** An open produce crate with its display insert, holding a supported population of produce. */
const loadedCrate = (id: string, t: Tier) =>
  model({
    key: id,
    partitions: subparts,
    partition: "fixtures",
    children: [
      {
        key: "crate",
        use: "model.container.produce_crate",
        parameters: { display_insert: true },
        partition: "fixtures",
      },
      populate("fruit", "crate:contents", t),
    ],
  });

/** A crate placed on a named support of the table or stand; the crate is an indivisible stocked unit. */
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
    candidates: [c(loadedCrate(`loaded_${key}`, t))],
    count: 1,
    stepCm: 1,
    options: { gap_cm: 0, inset_u_cm: 2, inset_v_cm: 1 },
    select: { use: "selection.uniform", options: { seed } },
    requireAll: true,
  },
});

export const produce = model({
  key: "stocked_produce",
  partitions: subparts,
  partition: "fixtures",
  children: [
    { key: "table", use: produceTable, partition: "fixtures" },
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

const exteriorProduce = model({
  key: "exterior_produce",
  partitions: subparts,
  partition: "fixtures",
  children: [
    { key: "stand", use: outdoorStand, partition: "fixtures" },
    crateOn("out_left", "stand:left", appleTier, 630),
    crateOn("out_right", "stand:right", orangeTier, 631),
  ],
});

// ---- Stockroom: reserve rack and loaded pallet, hand truck --------------------------------------------

const reserveRack = singleStocked("stocked_reserve", STOCK_RACK, reserve(), {
  width_cm: 160,
});

/** Pallet with two layers of shipping cases on its deck: first tier on the slats, second tier on the cases. */
const loadedPallet = model({
  key: "loaded_pallet",
  partitions: subparts,
  partition: "fixtures",
  children: [
    { key: "pallet", use: "model.container.pallet", partition: "fixtures" },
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
      use: "model.container.shipping_case",
      parameters: { mark: i % 2 ? "S" : "F" },
      positionCm: [p[0], p[1], p[2]] as Vec3,
      partition: "stock",
    })),
  ],
});

// ---- Checkout, bagging and basket station ----------------------------------------------------------------

const basketStation = model({
  key: "basket_station",
  pieces: [
    {
      key: "plinth",
      minCm: [0, 0, 0],
      sizeCm: [48, 10, 60],
      material: "#303B3B",
    },
    {
      key: "back",
      minCm: [0, 10, 0],
      sizeCm: [48, 65, 4],
      material: "#23594B",
    },
    {
      key: "upper",
      minCm: [0, 43, 4],
      sizeCm: [48, 3, 56],
      material: "#B98C52",
    },
    {
      key: "bracket_l",
      minCm: [0, 38, 4],
      sizeCm: [3, 5, 56],
      material: "#303B3B",
    },
    {
      key: "bracket_r",
      minCm: [45, 38, 4],
      sizeCm: [3, 5, 56],
      material: "#303B3B",
    },
  ],
  children: [
    {
      key: "low_basket",
      use: "model.container.shopping_basket",
      positionCm: [3, 10, 7],
    },
    {
      key: "upper_basket",
      use: "model.container.shopping_basket",
      positionCm: [3, 46, 7],
    },
  ],
});

// ---- Exterior: outdoor stand, bench, planter, waste bin and bollards ---------------------------------

const exterior: ChildInput[] = [
  place("outside_produce", exteriorProduce, [65, 0, 850], "exterior"),
  place("bench", "model.furniture.bench", [700, 0, 880], "exterior"),
  place("planter", planter, [900, 0, 850], "exterior"),
  place("bin", "model.container.waste_bin", [1035, 0, 700], "exterior", {
    up: "+y",
    front: "+z",
  }),
  place("bollard_w", "model.infrastructure.bollard", [705, 0, -40], "exterior"),
  place("bollard_e", "model.infrastructure.bollard", [915, 0, -40], "exterior"),
];

// ---- Roof equipment: two condensers, one exhaust vent and a pipe run --------------------------------

const roofEquipment = model({
  key: "roof_equipment",
  children: [
    {
      key: "ac_a",
      use: "model.appliance.condenser",
      positionCm: [665, 345, 115],
    },
    {
      key: "ac_b",
      use: "model.appliance.condenser",
      positionCm: [665, 345, 245],
    },
    {
      key: "vent",
      use: "model.appliance.roof_vent",
      positionCm: [120, 345, 610],
    },
  ],
  pieces: [
    {
      key: "pipe_run_a",
      minCm: [790, 363, 130],
      sizeCm: [15, 5, 5],
      material: "#7A9290",
    },
    {
      key: "pipe_run_b",
      minCm: [790, 379, 130],
      sizeCm: [15, 5, 5],
      material: "#7A9290",
    },
    {
      key: "conduit_a",
      minCm: [800, 345, 130],
      sizeCm: [5, 18, 5],
      material: "#7A9290",
    },
    {
      key: "conduit_b",
      minCm: [800, 345, 130],
      sizeCm: [5, 5, 150],
      material: "#7A9290",
    },
    {
      key: "pipe_saddle_a",
      minCm: [793, 345, 180],
      sizeCm: [19, 4, 10],
      material: "#303B3B",
    },
    {
      key: "pipe_saddle_b",
      minCm: [793, 345, 245],
      sizeCm: [19, 4, 10],
      material: "#303B3B",
    },
  ],
});

/** The complete store, every reusable and fixture placed on the A1 plan. Partition names are local. */
export const allChildren: ChildInput[] = [
  place("ground", ground, [0, 0, 0], "ground"),
  ...shellChildren.map((ch) => ({ ...ch, partition: "shell" })),
  ...gondolaRows,
  ...wallRows,
  ...coolerRows,
  stocked("produce", produce, [310, 0, 760], { up: "+y", front: "-z" }),
  place("checkout", checkout, [865, 0, 625], "fixtures", {
    up: "+y",
    front: "-x",
  }),
  // F01: narrow wall-side table east of the working strip, clear of the cashier's reach.
  place("bagging", bagging, [950, 0, 690], "fixtures"),
  place("basket_station", basketStation, [370, 0, 700], "fixtures"),
  stocked("reserve_rack", reserveRack, [650, 0, 205], {
    up: "+y",
    front: "+x",
  }),
  stocked("pallet", loadedPallet, [865, 0, 45]),
  place("hand_truck", handTruck, [897, 0, 170], "fixtures"),
  ...exterior,
  place("roof", roof, [0, 0, 0], "roof"),
  place("roof_equipment", roofEquipment, [0, 0, 0], "rooftop_equipment"),
];

export const partitions = [
  "ground",
  "shell",
  "fixtures",
  "stock",
  "exterior",
  "roof",
  "rooftop_equipment",
].map((name, priority) => ({ name, priority }));
