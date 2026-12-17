// Sales floor and stockroom: fixtures first, each followed by what stands on it.
// Coordinates are store centimeters; see site.ts for the frame.
import type { ChildInput, Facing } from "ai-sprite-asset-bench/author";
import { checkoutCounter } from "../../../library/model/checkout_counter/model";
import { chestFreezer } from "../../../library/model/chest_freezer/model";
import { multideck } from "../../../library/model/multideck/model";
import { pallet } from "../../../library/model/pallet/model";
import { produceStand } from "../../../library/model/produce_stand/model";
import { retailBay } from "../../../library/model/retail_bay/model";
import { shippingCarton } from "../../../library/model/shipping_carton/model";
import { basketStack } from "../../../library/model/shopping_basket_stack/model";
import {
  apples,
  bread,
  cans,
  cargo,
  cereal,
  citrus,
  type Family,
  greens,
  household,
  jars,
  juice,
  milk,
  pasta,
  snacks,
  soda,
  stock,
  tissue,
  water,
} from "./stock";

const EAST: Facing = { up: "+y", front: "+x" };
const WEST: Facing = { up: "+y", front: "-x" };

/** Clear shelf widths of the fixtures (outer width minus their side panels). */
const BAY_SIDES = 6;
const CASE_SIDES = 8;

const gondolas = (): ChildInput[] => {
  // family per run and side, bottom shelf first
  const runs: { x: number; front: Family[][]; rear: Family[][] }[] = [
    {
      x: -315,
      front: [
        [jars, pasta, pasta],
        [jars, jars, pasta],
        [snacks, pasta, jars],
      ],
      rear: [
        [household, cereal, cereal],
        [cereal, cereal, snacks],
        [cereal, snacks, snacks],
      ],
    },
    {
      x: -115,
      front: [
        [household, household, tissue],
        [tissue, household, household],
        [tissue, tissue, snacks],
      ],
      rear: [
        [cans, cans, jars],
        [cans, cans, cans],
        [jars, cans, snacks],
      ],
    },
  ];
  return runs.flatMap((run, r) =>
    [0, 1, 2].flatMap((b) => {
      const key = `gondola_${r}_${b}`;
      const z0 = -200 + b * 100;
      const out: ChildInput[] = [
        {
          key,
          use: retailBay,
          parameters: {
            width_cm: 100,
            depth_cm: 45,
            height_cm: 150,
            tiers: 3,
            sides: "double",
          },
          positionCm: [run.x, 0, z0 + 100],
          orientation: EAST,
          partition: "fixtures",
        },
      ];
      for (const side of ["front", "rear"] as const)
        for (const tier of [0, 1, 2]) {
          const goods = run[side][b]?.[tier] as Family;
          // one shelf is deliberately half empty: it is being restocked
          const restocking =
            r === 1 && side === "front" && b === 2 && tier === 1;
          out.push(
            stock(
              key,
              `${side}_${tier}`,
              100 - BAY_SIDES,
              goods,
              100 + r * 40 + b * 10 + tier + (side === "rear" ? 5 : 0),
              {
                ...(restocking ? { count: 2 } : {}),
                rows: goods === cans || goods === jars ? 2 : 1,
                gap: goods === cans || goods === jars ? 1 : 2,
              },
            ),
          );
        }
      return out;
    }),
  );
};

/** Ambient wall shelving along the left wall. */
const leftWall = (): ChildInput[] => {
  const plan: Family[][] = [
    [household, cans, cans, jars],
    [tissue, cereal, cereal, snacks],
    [cargo, jars, pasta, pasta],
    [water, soda, snacks, cans],
  ];
  return plan.flatMap((shelves, b) => {
    const key = `wall_bay_${b}`;
    return [
      {
        key,
        use: retailBay,
        parameters: { width_cm: 110, depth_cm: 45, height_cm: 200, tiers: 4 },
        positionCm: [-480, 0, -240 + (b + 1) * 110],
        orientation: EAST,
        partition: "fixtures",
      },
      ...shelves.map((goods, t) =>
        stock(key, `front_${t}`, 110 - BAY_SIDES, goods, 300 + b * 10 + t, {
          gap: goods === cargo ? 4 : 2,
        }),
      ),
    ];
  });
};

/** Refrigerated multidecks across the back wall. */
const chillers = (): ChildInput[] => {
  const plan: Family[][] = [
    [milk, milk, milk, milk],
    [juice, juice, milk, juice],
    [soda, soda, water, cans],
    [water, water, soda, cans],
  ];
  return plan.flatMap((decks, c) => {
    const key = `chiller_${c}`;
    return [
      {
        key,
        use: multideck,
        parameters: { width_cm: 120 },
        positionCm: [-410 + c * 120, 0, -380],
        partition: "fixtures",
      },
      ...decks.map((goods, t) =>
        stock(key, `deck_${t}`, 120 - CASE_SIDES, goods, 400 + c * 10 + t, {
          gap: goods === cans ? 1 : 2,
        }),
      ),
    ];
  });
};

/** Bakery shelving on the right wall, and the small goods behind the till. */
const rightWall = (): ChildInput[] => [
  ...[0, 1].flatMap((b) => {
    const key = `bakery_${b}`;
    return [
      {
        key,
        use: retailBay,
        parameters: {
          width_cm: 90,
          depth_cm: 45,
          height_cm: 160,
          tiers: 3,
          frame_color: "#7A5636",
          board_color: "#B58A55",
          panel_color: "#E4D2B0",
          rail_color: "#8A2F25",
        },
        positionCm: [480, 0, -100 + b * 90],
        orientation: WEST,
        partition: "fixtures",
      },
      ...[0, 1, 2].map((t) =>
        stock(key, `front_${t}`, 90 - BAY_SIDES, bread, 500 + b * 10 + t, {
          gap: 2,
        }),
      ),
    ] satisfies ChildInput[];
  }),
  ...[0, 1].flatMap((b) => {
    const key = `behind_till_${b}`;
    return [
      {
        key,
        use: retailBay,
        parameters: { width_cm: 90, depth_cm: 30, height_cm: 160, tiers: 3 },
        positionCm: [480, 0, 110 + b * 90],
        orientation: WEST,
        partition: "fixtures",
      },
      ...[0, 1, 2].map((t) =>
        stock(
          key,
          `front_${t}`,
          90 - BAY_SIDES,
          t === 0 ? snacks : jars,
          540 + b * 10 + t,
        ),
      ),
    ] satisfies ChildInput[];
  }),
];

const frontOfShop = (): ChildInput[] => [
  ...[
    { x: -440, sign: "FRUIT", low: apples, high: citrus },
    { x: -250, sign: "VEG", low: greens, high: apples },
  ].flatMap((s, i) => {
    const key = `produce_${i}`;
    return [
      {
        key,
        use: produceStand,
        parameters: { sign: s.sign },
        positionCm: [s.x, 0, 230],
        partition: "fixtures",
      },
      stock(key, "front_deck", 160, s.low, 600 + i, { gap: 3 }),
      stock(key, "rear_deck", 160, s.high, 610 + i, { gap: 3 }),
    ] satisfies ChildInput[];
  }),
  {
    key: "checkout",
    use: checkoutCounter,
    positionCm: [372, 0, 130],
    orientation: WEST,
    partition: "fixtures",
  },
  {
    key: "freezer",
    use: chestFreezer,
    positionCm: [-480, 0, -250],
    orientation: EAST,
    partition: "fixtures",
  },
  {
    key: "baskets",
    use: basketStack,
    positionCm: [-40, 0, 328],
    partition: "fixtures",
  },
];

const stockroom = (): ChildInput[] => [
  ...[0, 1].flatMap((b) => {
    const key = `rack_${b}`;
    return [
      {
        key,
        use: retailBay,
        parameters: {
          width_cm: 100,
          depth_cm: 55,
          height_cm: 200,
          tiers: 3,
          frame_color: "#35586B",
          board_color: "#D07A2C",
          panel_color: "#8C969A",
          rail_color: "#35586B",
        },
        positionCm: [480, 0, -370 + b * 100],
        orientation: WEST,
        partition: "fixtures",
      },
      ...[0, 1, 2].map((t) =>
        stock(key, `front_${t}`, 100 - BAY_SIDES, cargo, 700 + b * 10 + t, {
          gap: 6,
        }),
      ),
    ] satisfies ChildInput[];
  }),
  {
    key: "reserve_pallet",
    use: pallet,
    positionCm: [295, 0, -375],
    partition: "fixtures",
  },
  stock("reserve_pallet", "deck", 120, cargo, 720, { gap: 0, rows: 2 }),
  // loose cartons stacked in the corner beside the walkway
  {
    key: "corner_carton_a",
    use: shippingCarton,
    positionCm: [124, 0, -374],
    partition: "stock",
  },
  {
    key: "corner_carton_b",
    use: shippingCarton,
    parameters: { card_color: "#A67C4E" },
    positionCm: [126, 30, -372],
    partition: "stock",
  },
  {
    key: "corner_carton_c",
    use: shippingCarton,
    parameters: { height_cm: 24, grain_seed: 5 },
    positionCm: [125, 0, -336],
    partition: "stock",
  },
];

export const interior = (): ChildInput[] => [
  ...gondolas(),
  ...leftWall(),
  ...chillers(),
  ...rightWall(),
  ...frontOfShop(),
  ...stockroom(),
];
