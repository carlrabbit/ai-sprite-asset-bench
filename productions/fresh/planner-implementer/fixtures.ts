import { model } from "ai-sprite-asset-bench/author";
import { bottle, carton, groups, populate, type Vec } from "./stock";

export const checkout = "model.retail.checkout";
export const produceTable = model({
  key: "market_produce",
  partitions: groups,
  partition: "structure",
  children: [
    {
      key: "stand",
      use: "model.retail.produce_island",
      partition: "structure",
    },
    populate("red_apples", "stand:apple_bin", "model.produce.apple", 18, {
      skin: "#AC4238",
    }),
    populate("greens", "stand:greens_bin", "model.produce.savoy", 8),
  ],
});

export function coldCase(header: string, cap: string) {
  return model({
    key: `case_${header.toLowerCase()}`,
    partitions: groups,
    partition: "structure",
    children: [
      {
        key: "case",
        use: "model.refrigeration.open_case",
        parameters: { header },
        partition: "structure",
      },
      ...[0, 1, 2, 3].map((i) =>
        i === 1
          ? populate(`cold_stock_${i}`, `case:tier_${i}`, carton.use, 6, {
              board: "#E0E2CA",
              print: cap,
            })
          : populate(
              `cold_stock_${i}`,
              `case:tier_${i}`,
              bottle.use,
              i === 3 ? 8 : 9,
              { body: "#DFE5D2", cap, label: cap },
            ),
      ),
    ],
  });
}

const cans = [
  {
    use: "model.container.drink_can",
    parameters: { body_color: "#A14F39", label_color: "#E1BD79", mark: "F" },
  },
  {
    use: "model.container.drink_can",
    parameters: { body_color: "#3A7668", label_color: "#D6C18F", mark: "G" },
  },
];
const pantry = [
  carton,
  { ...carton, parameters: { board: "#C7B890", print: "#536F52" } },
];
const drinks = [
  bottle,
  {
    ...bottle,
    parameters: { body: "#9E6442", cap: "#E9DEC2", label: "#CBB465" },
  },
];

export function aisleBay(run: number, bay: number) {
  return model({
    key: `aisle_${run}_bay_${bay}`,
    partitions: groups,
    partition: "structure",
    children: [
      {
        key: "rack",
        use: "model.shelf.gondola_bay",
        parameters: { rail: run === 0 ? "#507565" : "#936D56" },
        partition: "structure",
      },
      ...["front", "back"].flatMap((side, direction) =>
        [0, 1, 2, 3].map((tier) => {
          const family = (run + bay + direction + tier) % 3;
          return {
            key: `${side}_${tier}`,
            partition: "contents",
            place: {
              use: "placement.supported_population",
              region: `rack:${side}_${tier}`,
              candidates: family === 0 ? cans : family === 1 ? pantry : drinks,
              count: family === 1 ? (bay === 0 ? 9 : 7) : tier === 0 ? 21 : 15,
              options: { gap_cm: 2 },
              select: {
                use: "selection.uniform",
                options: { seed: 40 + run * 12 + bay * 4 + tier },
              },
              requireAll: true,
            },
          };
        }),
      ),
    ],
  });
}

export const wallBay = model({
  key: "wall_pantry",
  partitions: groups,
  partition: "structure",
  children: [
    {
      key: "rack",
      use: "model.shelf.standard",
      parameters: {
        width_cm: 100,
        depth_cm: 40,
        height_cm: 175,
        tiers: 4,
        material: "material.oak",
      },
      partition: "structure",
    },
    ...[0, 1, 2, 3].map((i) =>
      populate(`stock_${i}`, `rack:compartment_${i}`, carton.use, 8, {
        board: i % 2 ? "#D6BC84" : "#B4C4A5",
        print: "#6B503D",
      }),
    ),
  ],
});

export const at = (x: number, y: number, z: number): Vec => [x, y, z];

export const windowDisplay = model({
  key: "window_baskets",
  partitions: groups,
  partition: "structure",
  children: [
    {
      key: "stand",
      use: "model.retail.produce_island",
      partition: "structure",
    },
    populate("window_apples", "stand:apple_bin", "model.produce.apple", 17, {
      skin: "#859547",
    }),
    populate("window_savoy", "stand:greens_bin", "model.produce.savoy", 7),
  ],
});
