import {
  type ChildInput,
  configure,
  type Facing,
  type ModelRef,
  model,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { cooler } from "../../../library/model/refrigerated_merchandiser/model";
import { ground } from "./architecture/ground";
import { roof, roofEquipment } from "./architecture/roof";
import { shellChildren } from "./architecture/shell";
import {
  bakery,
  beverage,
  cereal,
  chilled,
  exteriorProduce,
  gondolaStocked,
  loadedPallet,
  preserve,
  produce,
  reserveRack,
  singleStocked,
  wallStock,
} from "./assortment";
import { gondolaEnd } from "./branded-fixtures";

const pine = "#23594B";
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
const place = (
  key: string,
  use: ModelRef,
  positionCm: Vec3,
  partition: string,
  orientation?: Facing,
): ChildInput => ({ key, use, positionCm, partition, orientation });

// Floor revision A1: A x190..280, B x430..520. This gives 110cm rear browsing aisle between
// B and stockroom west partition and 150cm central aisle. Checkout west-facing x800..865,
// customer queue x660..800. Standing pocket east of counter x865..935,z625..690.
const rows: ChildInput[] = [];
for (const [row, x, western, eastern] of [
  ["a", 190, preserve, cereal],
  ["b", 430, bakery, beverage],
] as const) {
  for (let i = 0; i < 3; i++) {
    const id = `gondola_${row}_${i}`;
    rows.push(
      stocked(
        id,
        gondolaStocked(id, western(100 + i * 19), eastern(200 + i * 19)),
        [x + 90, 0, 200 + 100 * i],
        { up: "+y", front: "-x" },
      ),
    );
  }
  rows.push(
    place(`${row}_rear_end`, gondolaEnd, [x + 90, 0, 200], "fixtures", {
      up: "+y",
      front: "-z",
    }),
  );
  rows.push(place(`${row}_front_end`, gondolaEnd, [x, 0, 500], "fixtures"));
}
const wallRows = Array.from({ length: 3 }, (_, i) =>
  stocked(
    `wall_${i}`,
    singleStocked(
      `stocked_wall_${i}`,
      "model.retail_wall_shelf",
      wallStock(300 + i * 11),
    ),
    [20, 0, 310 + 100 * i],
    { up: "+y", front: "+x" },
  ),
);
const coolerRows: ChildInput[] = [
  ...Array.from({ length: 4 }, (_, i) =>
    stocked(
      `rear_cooler_${i}`,
      singleStocked(
        `stocked_rear_cooler_${i}`,
        "model.refrigerated_merchandiser",
        chilled(400 + i * 13, i % 2),
      ),
      [90 + 120 * i, 0, 20],
    ),
  ),
  ...Array.from({ length: 2 }, (_, i) =>
    stocked(
      `east_cooler_${i}`,
      singleStocked(
        `stocked_east_cooler_${i}`,
        configure(cooler, { width_cm: 110 }),
        chilled(500 + i * 13, i % 2),
      ),
      [980, 0, 300 + 110 * i],
      { up: "+y", front: "-x" },
    ),
  ),
];
// Two baskets on separate actual supports, rather than a floating imitation of nested baskets.
const basketStation = model({
  key: "basket_station",
  pieces: [
    {
      key: "plinth",
      minCm: [0, 0, 0],
      sizeCm: [48, 10, 60],
      material: "#303B3B",
    },
    { key: "back", minCm: [0, 10, 0], sizeCm: [48, 65, 4], material: pine },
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
    { key: "low_basket", use: "model.shopping_basket", positionCm: [3, 10, 7] },
    {
      key: "upper_basket",
      use: "model.shopping_basket",
      positionCm: [3, 46, 7],
    },
  ],
});
const exterior: ChildInput[] = [
  place("outside_produce", exteriorProduce, [65, 0, 850], "exterior"),
  place("bench", "model.slatted_bench", [700, 0, 880], "exterior"),
  place("planter", "model.square_planter", [900, 0, 850], "exterior"),
  place("bin", "model.lidded_waste_bin", [1035, 0, 700], "exterior", {
    up: "+y",
    front: "+z",
  }),
  place("bollard_w", "model.service_bollard", [705, 0, -40], "exterior"),
  place("bollard_e", "model.service_bollard", [915, 0, -40], "exterior"),
];
const all: ChildInput[] = [
  place("ground", ground, [0, 0, 0], "ground"),
  ...shellChildren.map((ch) => ({ ...ch, partition: "shell" })),
  ...rows,
  ...wallRows,
  ...coolerRows,
  stocked("produce", produce, [310, 0, 760], { up: "+y", front: "-z" }),
  place("checkout", "model.checkout_counter", [865, 0, 625], "fixtures", {
    up: "+y",
    front: "-x",
  }),
  place("bagging", "model.bagging_table", [865, 0, 690], "fixtures"),
  place("basket_station", basketStation, [370, 0, 700], "fixtures"),
  stocked("reserve_rack", reserveRack, [650, 0, 205], {
    up: "+y",
    front: "+x",
  }),
  // Pallet rotated +Z unchanged; 100 width => use x865..965; keep x750..860 clear.
  stocked("pallet", loadedPallet, [865, 0, 45]),
  place("hand_truck", "model.hand_truck", [897, 0, 170], "fixtures"),
  ...exterior,
  place("roof", roof, [0, 0, 0], "roof"),
  place("roof_equipment", roofEquipment, [0, 0, 0], "rooftop_equipment"),
];
const partitions = [
  "ground",
  "shell",
  "fixtures",
  "stock",
  "exterior",
  "roof",
  "rooftop_equipment",
].map((name, priority) => ({ name, priority }));
export const fresh = model({
  key: "fresh",
  partition: "ground",
  partitions,
  children: all,
});
export const freshRoofOff = model({
  key: "fresh_roof_off",
  partition: "ground",
  partitions,
  children: all.filter(
    (ch) => ch.partition !== "roof" && ch.partition !== "rooftop_equipment",
  ),
});
export const freshRoofOnly = model({
  key: "fresh_roof_without_equipment",
  partition: "ground",
  partitions,
  children: all.filter((ch) => ch.partition !== "rooftop_equipment"),
});
