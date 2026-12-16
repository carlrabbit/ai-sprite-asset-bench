// FRESH production fixtures: gondola end panel, produce table and outdoor stand, checkout counter, bagging
// table, planter and hand truck. The configurable gondola, wall bay, open-front cooler and stock rack are
// reusable library models (library/model); this file keeps only the shop's own pieces.
// Production-local: body material roles, edge and price treatments and dimensions belong to this shop.
// Supports are authored with named front orientation; the composition places them in the plan.
import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const pine = "#23594B";
const graphite = "#303B3B";
const oak = "#B98C52";
const cream = "#E8DFC8";
const metal = "#A6B1B0";
const rail = "#DDA34D";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const surface = (
  id: string,
  positionCm: Vec3,
  sizeCm: readonly [number, number],
): RegionInput => ({
  id,
  kind: "planar_region",
  role: "exterior_surface",
  positionCm,
  sizeCm: [sizeCm[0], sizeCm[1]],
  stepCm: 1,
});
const support = (
  id: string,
  positionCm: Vec3,
  sizeCm: Vec3,
  front: "+z" | "-z" = "+z",
): RegionInput => ({
  id,
  kind: "box",
  role: "storage_volume",
  positionCm,
  sizeCm,
  support: true,
  frame: { up: "+y", front },
});
/** Gondola end panel: slim green frame with an inset cream price panel and a sale strip. */
export const gondolaEnd = model({
  key: "gondola_end",
  pieces: [
    b("plinth", [0, 0, 0], [90, 8, 10], graphite),
    b("backplate", [4, 8, 1], [82, 142, 4], pine),
    b("left_trim", [0, 8, 0], [4, 152, 10], graphite),
    b("right_trim", [86, 8, 0], [4, 152, 10], graphite),
    b("cap", [4, 150, 0], [82, 10, 10], pine),
    b("inset_panel", [12, 85, 5], [66, 55, 2], cream),
    b("price_lip", [8, 35, 5], [74, 4, 5], rail),
  ],
  regions: [surface("poster", [12, 85, 7], [66, 55])],
  effects: [
    {
      region: "poster",
      use: "detailing.text",
      parameters: { text: "FRESH", color: pine, origin_cm: [4, 30], scale: 2 },
    },
    {
      region: "poster",
      use: "detailing.text",
      parameters: {
        text: "SALE",
        color: "#B64938",
        origin_cm: [10, 5],
        scale: 2,
      },
    },
  ],
});

/**
 * Produce table, 240x125x100 cm: legs, lower deck and tiered terraces. Front bins face -Z with a stepped bed,
 * rear bins sit 15 cm higher. Price holders carry printed price cards.
 */
export const produceTable = model({
  key: "produce_table",
  pieces: [
    ...(
      [
        [5, 5],
        [227, 5],
        [5, 112],
        [227, 112],
      ] as const
    ).map(([x, z], i) =>
      b(`leg_${i}`, [x, 0, z], [8, i < 2 ? 80 : 65, 8], graphite),
    ),
    b("lower_deck", [13, 15, 13], [214, 3, 99], oak),
    b("front_deck", [0, 65, 62], [240, 4, 63], oak),
    b("rear_deck", [0, 80, 0], [240, 4, 62], oak),
    b("rear_riser", [0, 69, 57], [240, 11, 5], pine),
    b("front_apron", [0, 54, 121], [240, 11, 4], pine),
    b("rear_apron", [0, 69, 0], [240, 11, 4], pine),
    b("left_stretcher", [5, 21, 13], [8, 6, 99], graphite),
    b("right_stretcher", [227, 21, 13], [8, 6, 99], graphite),
    ...([16, 88, 160] as const).map((x, i) =>
      b(`price_holder_${i}`, [x, 69, 121], [46, 8, 4], graphite),
    ),
  ],
  regions: [
    ...([16, 88, 160] as const).flatMap((x, i) => [
      support(`front_bin_${i}`, [x, 69, 112], [64, 42, 30]),
      support(`back_bin_${i}`, [x, 84, 53], [64, 42, 30]),
      surface(`price_${i}`, [x, 69, 125], [46, 8]),
    ]),
  ],
  effects: [0, 1, 2].map((i) => ({
    region: `price_${i}`,
    use: "detailing.text" as const,
    parameters: {
      text: ["199", "249", "299"][i],
      color: cream,
      origin_cm: [12, 0],
      scale: 1,
    },
  })),
});

/** Outdoor produce stand under the canopy: weather-resistant timber deck, back rail and a small price sign. */
export const outdoorStand = model({
  key: "outdoor_stand",
  pieces: [
    ...(
      [
        [3, 3],
        [171, 3],
        [3, 51],
        [171, 51],
      ] as const
    ).map(([x, z], i) => b(`leg_${i}`, [x, 0, z], [6, 72, 6], graphite)),
    b("deck", [0, 72, 0], [180, 4, 60], oak),
    b("back_rail", [0, 76, 0], [180, 12, 4], pine),
    b("apron", [0, 62, 56], [180, 10, 4], pine),
    b("lower_shelf", [9, 20, 9], [162, 3, 42], oak),
  ],
  regions: [
    support("left", [12, 76, 52], [64, 42, 30]),
    support("right", [102, 76, 52], [64, 42, 30]),
    surface("sign", [0, 62, 60], [180, 10]),
  ],
  effects: [
    {
      region: "sign",
      use: "detailing.text",
      parameters: {
        text: "TODAY FRESH",
        color: cream,
        origin_cm: [25, 1],
        scale: 1,
      },
    },
  ],
});

/**
 * Checkout counter: local +Z is the customer side, 120 along X, 65 deep; a cashier stands behind local Z = 0.
 * Placed west-facing: the customer queue meets the belt from the west.
 */
export const checkout = model({
  key: "checkout",
  pieces: [
    b("plinth", [5, 0, 5], [110, 10, 55], graphite),
    b("cabinet", [0, 10, 0], [120, 78, 65], pine),
    b("worktop", [0, 88, 0], [120, 4, 65], oak),
    b("belt", [10, 92, 18], [65, 2, 42], graphite),
    b("belt_rail_left", [7, 92, 18], [3, 3, 42], metal),
    b("belt_rail_right", [75, 92, 18], [3, 3, 42], metal),
    b("scanner", [80, 92, 24], [20, 2, 12], metal),
    b("scanner_glass", [83, 94, 26], [14, 1, 8], "#50615D"),
    b("register_stem", [91, 92, 4], [10, 18, 8], graphite),
    b("register_head", [81, 110, 4], [30, 20, 5], graphite),
    b("register_display", [84, 113, 3], [24, 14, 1], "#719891"),
    b("reader", [101, 92, 43], [10, 5, 16], graphite),
    b("reader_display", [103, 97, 46], [6, 1, 5], "#93B4A7"),
    b("drawer_handle", [84, 61, -2], [18, 4, 2], metal),
  ],
  regions: [
    surface("customer_panel", [0, 10, 65], [120, 78]),
    {
      ...surface("cashier_panel", [120, 10, 0], [120, 78]),
      quarterTurns: [0, 2, 0],
    },
  ],
  effects: [
    {
      region: "customer_panel",
      use: "detailing.pattern",
      parameters: { kind: "fill", rect_cm: [4, 4, 116, 8], color: rail },
    },
    {
      region: "customer_panel",
      use: "detailing.text",
      parameters: {
        text: "CHECKOUT",
        color: cream,
        origin_cm: [10, 35],
        scale: 2,
      },
    },
    {
      region: "cashier_panel",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        width_cm: 1,
        period_cm: 22,
        color: graphite,
      },
    },
  ],
});

/**
 * Bagging table, 30x55 cm: a narrow oak top on four legs against the east wall, behind the register.
 * It leaves the 80 cm cashier working strip free in front of it; the rear rail sits on the wall side.
 */
export const bagging = model({
  key: "bagging",
  pieces: [
    b("leg_a", [2, 0, 3], [4, 88, 4], graphite),
    b("leg_b", [24, 0, 3], [4, 88, 4], graphite),
    b("leg_c", [2, 0, 48], [4, 88, 4], graphite),
    b("leg_d", [24, 0, 48], [4, 88, 4], graphite),
    b("shelf", [6, 23, 7], [18, 3, 41], oak),
    b("top", [0, 88, 0], [30, 4, 55], oak),
    b("rear_rail", [27, 92, 0], [3, 4, 55], metal),
  ],
});

/** Planter, 55x55x50 cm: inset soil, staggered foliage clusters. Local to this street frontage. */
export const planter = model({
  key: "planter",
  pieces: [
    b("foot", [5, 0, 5], [45, 4, 45], "#8B7355"),
    b("base", [0, 4, 0], [55, 4, 55], "#A68864"),
    b("left", [0, 8, 0], [4, 30, 55], "#A68864"),
    b("right", [51, 8, 0], [4, 30, 55], "#A68864"),
    b("back", [4, 8, 0], [47, 30, 4], "#A68864"),
    b("front", [4, 8, 51], [47, 30, 4], "#A68864"),
    b("rim_l", [0, 38, 0], [5, 4, 55], "#C09D73"),
    b("rim_r", [50, 38, 0], [5, 4, 55], "#C09D73"),
    b("rim_b", [5, 38, 0], [45, 4, 5], "#C09D73"),
    b("rim_f", [5, 38, 50], [45, 4, 5], "#C09D73"),
    b("soil", [4, 8, 4], [47, 28, 47], "#584B39"),
    ...(
      [
        [10, 11, 18],
        [31, 13, 28],
        [20, 32, 22],
      ] as const
    ).flatMap(([x, z, h], i) => [
      b(`stem_${i}`, [x, 36, z], [3, h, 3], "#416746"),
      b(`leaf_a_${i}`, [x - 5, 44, z - 3], [12, 7, 10], "#5E8B50"),
      b(`leaf_b_${i}`, [x - 2, 49, z], [10, 6, 12], "#7FA05D"),
      b(`leaf_c_${i}`, [x, 36 + h, z - 3], [8, 5, 8], "#A2B574"),
    ]),
  ],
});

/** Hand truck, 45x45x115 cm: two stepped wheels, tubular uprights, toe plate and handle crossbar. */
export const handTruck = model({
  key: "hand_truck",
  pieces: [
    b("toe_plate", [5, 4, 14], [35, 3, 28], metal),
    b("upright_l", [7, 12, 10], [4, 91, 4], graphite),
    b("upright_r", [34, 12, 10], [4, 91, 4], graphite),
    b("handle", [7, 103, 10], [31, 5, 4], graphite),
    b("grip_l", [7, 103, 14], [4, 5, 10], "#536D60"),
    b("grip_r", [34, 103, 14], [4, 5, 10], "#536D60"),
    b("cross_low", [11, 27, 10], [23, 4, 4], metal),
    b("cross_high", [11, 76, 10], [23, 4, 4], metal),
    b("axle", [0, 7, 10], [45, 4, 4], metal),
    ...([0, 39] as const).flatMap((x, i) => [
      b(`wheel_${i}_center`, [x, 2, 6], [6, 14, 12], graphite),
      b(`wheel_${i}_lower`, [x, 0, 8], [6, 2, 8], graphite),
      b(`wheel_${i}_upper`, [x, 16, 8], [6, 2, 8], graphite),
      b(`wheel_${i}_front`, [x, 4, 18], [6, 10, 2], graphite),
      b(`wheel_${i}_back`, [x, 4, 4], [6, 10, 2], graphite),
    ]),
  ],
});
