import { model, type PieceInput } from "ai-sprite-asset-bench/author";

const gondolaPlacement = (name: string, x: number) => ({
  key: name,
  use: "model.grocery.gondola",
  parameters: {
    width_cm: 220,
    height_cm: 155,
    steel_color: "#46534D",
    shelf_color: "#A98D68",
  },
  positionCm: [x, 0, 620] as [number, number, number],
  orientation: { up: "+y" as const, front: "+x" as const },
  partition: "structure",
});

const gondolas = [
  gondolaPlacement("gondola_pantry", 200),
  gondolaPlacement("gondola_drinks", 400),
];

const pantryCandidates = [
  {
    use: "model.container.grocery_carton",
    parameters: {
      width_cm: 18,
      height_cm: 20,
      depth_cm: 14,
      body_color: "#C9A96E",
      label_color: "#F0E7D5",
      mark: "R",
    },
  },
  {
    use: "model.container.grocery_carton",
    parameters: {
      width_cm: 20,
      height_cm: 20,
      depth_cm: 14,
      body_color: "#B77C3D",
      label_color: "#E6D6B8",
      mark: "G",
    },
  },
  {
    use: "model.container.drink_can",
    parameters: { body_color: "#9B4438", label_color: "#E4B047", mark: "B" },
  },
  {
    use: "model.container.drink_can",
    parameters: { body_color: "#D3B766", label_color: "#35654D", mark: "S" },
  },
];

const drinkCandidates = [
  {
    use: "model.container.market_bottle",
    parameters: {
      body_color: "#B47D37",
      cap_color: "#315C45",
      label_color: "#F0E7D5",
      mark: "J",
    },
  },
  {
    use: "model.container.market_bottle",
    parameters: {
      body_color: "#497F72",
      cap_color: "#34463F",
      label_color: "#E9DFC5",
      mark: "T",
    },
  },
  {
    use: "model.container.drink_can",
    parameters: { body_color: "#315A7B", label_color: "#E8DEBD", mark: "C" },
  },
  {
    use: "model.container.grocery_carton",
    parameters: {
      width_cm: 18,
      height_cm: 20,
      depth_cm: 14,
      body_color: "#A6B4AE",
      label_color: "#E8DEBD",
      mark: "M",
    },
  },
];

const gondolaGoods = gondolas.flatMap((item, index) =>
  Array.from({ length: 8 }, (_, j) => {
    const face = j % 2 === 0 ? "west" : "east";
    const level = Math.floor(j / 2);
    return {
      key: `${item.key}_${face}_stock_${level}`,
      place: {
        use: "placement.supported_population",
        region: `${item.key}:${face}_shelf_${level}`,
        candidates: index === 0 ? pantryCandidates : drinkCandidates,
        count: 18,
        options: { gap_cm: 2, group: "row" },
        select: {
          use: "selection.grouped",
          options: { seed: 420 + index * 37 + j, group_size: 6 },
        },
      },
      partition: "contents",
    };
  }),
);

const caseRegions = [
  { x: 70, width: 162 },
  { x: 248, width: 164 },
  { x: 428, width: 162 },
];
const caseShelfYs = [40, 82, 124];
const caseGoods = caseShelfYs.flatMap((_, level) =>
  caseRegions.map((_, index) => ({
    key: `cold_bay_${index}_shelf_${level}_stock`,
    place: {
      use: "placement.supported_population",
      region: `case_shelf_${level}_bay_${index}`,
      candidates: [
        {
          use: "model.container.market_bottle",
          parameters: {
            body_color: "#F1E8D0",
            cap_color: "#54724C",
            label_color: "#78A6A1",
            mark: "M",
          },
        },
        {
          use: "model.container.market_bottle",
          parameters: {
            body_color: "#D09A4E",
            cap_color: "#315C45",
            label_color: "#F1E8D0",
            mark: "J",
          },
        },
        {
          use: "model.container.drink_can",
          parameters: {
            body_color: "#5A8E9A",
            label_color: "#E9DFC5",
            mark: "F",
          },
        },
        {
          use: "model.container.grocery_carton",
          parameters: {
            width_cm: 18,
            height_cm: 24,
            depth_cm: 14,
            body_color: "#D9CDB4",
            label_color: "#638B83",
            mark: "M",
          },
        },
      ],
      count: 15,
      options: { gap_cm: 2, group: "row" },
      select: {
        use: "selection.grouped",
        options: { seed: 710 + index * 11 + level, group_size: 5 },
      },
    },
    partition: "contents",
  })),
);

const wallBays = [
  { z: 596, key: "wall_west_bay" },
  { z: 476, key: "wall_east_bay" },
];
const wallGoods = wallBays.flatMap((bay, bayIndex) =>
  Array.from({ length: 4 }, (_, level) => ({
    key: `wall_${bay.key}_shelf_${level}_stock`,
    place: {
      use: "placement.supported_population",
      region: `${bay.key}:compartment_${level}`,
      candidates: [
        {
          use: "model.container.grocery_carton",
          parameters: {
            width_cm: 18,
            height_cm: 20,
            depth_cm: 14,
            body_color: "#C9A96E",
            label_color: "#F0E7D5",
            mark: "T",
          },
        },
        {
          use: "model.container.market_bottle",
          parameters: {
            body_color: "#607E50",
            cap_color: "#34463F",
            label_color: "#E9DFC5",
            mark: "O",
          },
        },
        {
          use: "model.container.drink_can",
          parameters: {
            body_color: "#A8503E",
            label_color: "#E4B047",
            mark: "V",
          },
        },
      ],
      count: 10,
      options: { gap_cm: 2, group: "row" },
      select: {
        use: "selection.grouped",
        options: { seed: 820 + bayIndex * 13 + level, group_size: 4 },
      },
    },
    partition: "contents",
  })),
);

const produceRegions = [
  { key: "produce_left", x: 30, z: 741 },
  { key: "produce_right", x: 90, z: 741 },
];
const produceGoods = produceRegions.map((bin, i) => ({
  key: `${bin.key}_stock`,
  place: {
    use: "placement.supported_population",
    region: bin.key,
    candidates: [
      {
        use: "model.goods.market_produce",
        parameters: { kind: "apple", color: "#B94738", leaf_color: "#507249" },
      },
      {
        use: "model.goods.market_produce",
        parameters: { kind: "pear", color: "#91A94C", leaf_color: "#54724C" },
      },
      {
        use: "model.goods.market_produce",
        parameters: { kind: "citrus", color: "#D79A37", leaf_color: "#A76E31" },
      },
    ],
    count: 18,
    options: { gap_cm: 2, group: "row" },
    select: {
      use: "selection.grouped",
      options: { seed: 931 + i, group_size: 6 },
    },
  },
  partition: "contents",
}));

const reserveGoods = [0, 1, 2].flatMap((level) =>
  [0, 1].map((bay) => ({
    key: `reserve_rack_${level}_bay_${bay}`,
    place: {
      use: "placement.supported_population",
      region: `reserve_rack_${level}_bay_${bay}`,
      candidates: [
        {
          use: "model.container.grocery_carton",
          parameters: {
            width_cm: 20,
            height_cm: 24,
            depth_cm: 16,
            body_color: "#C9A96E",
            label_color: "#F0E7D5",
            mark: "R",
          },
        },
        {
          use: "model.container.grocery_carton",
          parameters: {
            width_cm: 22,
            height_cm: 26,
            depth_cm: 16,
            body_color: "#B77C3D",
            label_color: "#E6D6B8",
            mark: "G",
          },
        },
      ],
      count: 6,
      options: { gap_cm: 3, group: "row" },
      select: {
        use: "selection.grouped",
        options: { seed: 1040 + level * 3 + bay, group_size: 3 },
      },
    },
    partition: "contents",
  })),
);

export const furnishings = model({
  key: "fresh_furnishings",
  partitions: [
    { name: "structure", priority: 20 },
    { name: "contents", priority: 30 },
  ],
  partition: "structure",
  pieces: [
    // Three cold display bays share shelves but have visible separate casings.
    {
      key: "chiller_base",
      minCm: [60, 0, 220],
      sizeCm: [540, 18, 80],
      material: "#46534D",
    },
    {
      key: "chiller_back",
      minCm: [60, 18, 220],
      sizeCm: [540, 148, 14],
      material: "#AEB8B1",
    },
    {
      key: "chiller_top",
      minCm: [60, 166, 220],
      sizeCm: [540, 14, 80],
      material: "#CFD5CE",
    },
    {
      key: "chiller_end_w",
      minCm: [60, 18, 220],
      sizeCm: [10, 148, 80],
      material: "#CFD5CE",
    },
    {
      key: "chiller_end_e",
      minCm: [590, 18, 220],
      sizeCm: [10, 148, 80],
      material: "#CFD5CE",
    },
    {
      key: "chiller_bay_divider_0",
      minCm: [236, 18, 236],
      sizeCm: [8, 148, 52],
      material: "#82928B",
    },
    {
      key: "chiller_bay_divider_1",
      minCm: [416, 18, 236],
      sizeCm: [8, 148, 52],
      material: "#82928B",
    },
    ...caseShelfYs.flatMap((y, i) => [
      {
        key: `chiller_shelf_${i}`,
        minCm: [70, y, 244],
        sizeCm: [520, 3, 43],
        material: "#CFD5CE",
      },
      {
        key: `chiller_shelf_front_${i}`,
        minCm: [70, y + 3, 287],
        sizeCm: [520, 4, 5],
        material: "#E9DFC5",
      },
      {
        key: `chiller_price_rail_${i}`,
        minCm: [70, y + 7, 291],
        sizeCm: [520, 4, 4],
        material: "#B9BDB2",
      },
    ]),
    {
      key: "chiller_grille_backing",
      minCm: [76, 20, 294],
      sizeCm: [508, 28, 6],
      material: "#34463F",
    },
    {
      key: "chiller_front_base",
      minCm: [60, 0, 294],
      sizeCm: [540, 18, 6],
      material: "#34463F",
    },

    // Open 4-tier west wall bays use the library's real supported shelf interfaces.
    {
      key: "wall_shelf_header",
      minCm: [20, 180, 350],
      sizeCm: [40, 8, 250],
      material: "#34463F",
    },

    // Produce display is a raised timber rack with two open-bottom, lipped bins.
    {
      key: "produce_leg_wf",
      minCm: [20, 0, 650],
      sizeCm: [5, 72, 5],
      material: "#46534D",
    },
    {
      key: "produce_leg_ef",
      minCm: [135, 0, 650],
      sizeCm: [5, 72, 5],
      material: "#46534D",
    },
    {
      key: "produce_leg_wr",
      minCm: [20, 0, 750],
      sizeCm: [5, 72, 5],
      material: "#46534D",
    },
    {
      key: "produce_leg_er",
      minCm: [135, 0, 750],
      sizeCm: [5, 72, 5],
      material: "#46534D",
    },
    {
      key: "produce_long_apron_front",
      minCm: [25, 55, 650],
      sizeCm: [110, 8, 5],
      material: "#A98D68",
    },
    {
      key: "produce_long_apron_back",
      minCm: [25, 55, 750],
      sizeCm: [110, 8, 5],
      material: "#A98D68",
    },
    {
      key: "produce_cross_apron_w",
      minCm: [20, 55, 655],
      sizeCm: [5, 8, 95],
      material: "#A98D68",
    },
    {
      key: "produce_cross_apron_e",
      minCm: [135, 55, 655],
      sizeCm: [5, 8, 95],
      material: "#A98D68",
    },
    {
      key: "produce_bin_bottom_left",
      minCm: [26, 72, 655],
      sizeCm: [48, 3, 90],
      material: "#B89A71",
    },
    {
      key: "produce_bin_bottom_right",
      minCm: [86, 72, 655],
      sizeCm: [48, 3, 90],
      material: "#B89A71",
    },
    ...[26, 86].flatMap((x, i) => [
      {
        key: `produce_bin_${i}_side_w`,
        minCm: [x, 75, 655],
        sizeCm: [4, 16, 90],
        material: "#A98D68",
      },
      {
        key: `produce_bin_${i}_side_e`,
        minCm: [x + 44, 75, 655],
        sizeCm: [4, 16, 90],
        material: "#A98D68",
      },
      {
        key: `produce_bin_${i}_front`,
        minCm: [x + 4, 75, 655],
        sizeCm: [40, 16, 4],
        material: "#A98D68",
      },
      {
        key: `produce_bin_${i}_back`,
        minCm: [x + 4, 75, 741],
        sizeCm: [40, 16, 4],
        material: "#A98D68",
      },
      {
        key: `produce_bin_${i}_price_strip`,
        minCm: [x + 4, 75, 744],
        sizeCm: [40, 5, 2],
        material: "#54724C",
      },
    ]),
    {
      key: "produce_middle_divider",
      minCm: [78, 72, 655],
      sizeCm: [8, 19, 90],
      material: "#46534D",
    },

    // Checkout with operator side, belt/work area, terminal, bagging end and guest ledge.
    {
      key: "checkout_counter",
      minCm: [590, 0, 470],
      sizeCm: [70, 88, 105],
      material: "#765E48",
    },
    {
      key: "checkout_worktop",
      minCm: [590, 88, 465],
      sizeCm: [70, 7, 115],
      material: "#D5C7A8",
    },
    {
      key: "checkout_belt",
      minCm: [594, 95, 470],
      sizeCm: [38, 2, 88],
      material: "#34463F",
    },
    {
      key: "checkout_belt_rib_0",
      minCm: [599, 97, 470],
      sizeCm: [1, 1, 88],
      material: "#707D76",
    },
    {
      key: "checkout_belt_rib_1",
      minCm: [612, 97, 470],
      sizeCm: [1, 1, 88],
      material: "#707D76",
    },
    {
      key: "checkout_belt_rib_2",
      minCm: [625, 97, 470],
      sizeCm: [1, 1, 88],
      material: "#707D76",
    },
    {
      key: "checkout_bagging_end",
      minCm: [630, 0, 470],
      sizeCm: [30, 86, 105],
      material: "#806951",
    },
    {
      key: "checkout_bagging_top",
      minCm: [630, 86, 465],
      sizeCm: [30, 7, 115],
      material: "#D5C7A8",
    },
    {
      key: "checkout_customer_ledge",
      minCm: [660, 75, 490],
      sizeCm: [22, 10, 70],
      material: "#A98D68",
    },
    {
      key: "register_base",
      minCm: [606, 95, 516],
      sizeCm: [24, 5, 24],
      material: "#46534D",
    },
    {
      key: "register_screen",
      minCm: [609, 100, 534],
      sizeCm: [18, 16, 3],
      material: "#3C746D",
    },
    {
      key: "register_screen_hood",
      minCm: [608, 116, 533],
      sizeCm: [20, 3, 5],
      material: "#34463F",
    },
    {
      key: "register_pole",
      minCm: [617, 95, 530],
      sizeCm: [3, 18, 4],
      material: "#46534D",
    },
    {
      key: "scanner_base",
      minCm: [636, 95, 517],
      sizeCm: [16, 3, 18],
      material: "#46534D",
    },
    {
      key: "scanner_glass",
      minCm: [637, 98, 518],
      sizeCm: [14, 1, 16],
      material: "#78999A",
    },
    {
      key: "paper_bag_body",
      minCm: [636, 93, 500],
      sizeCm: [18, 25, 14],
      material: "#C9A96E",
    },
    {
      key: "paper_bag_rim",
      minCm: [636, 118, 500],
      sizeCm: [18, 2, 14],
      material: "#E6D6B8",
    },

    // Three-level reserve rack; cases rest on real shelf boards.
    {
      key: "stock_rack_back",
      minCm: [30, 0, 20],
      sizeCm: [330, 180, 5],
      material: "#46534D",
    },
    ...[0, 1, 2].flatMap((i) => [
      {
        key: `stock_rack_board_${i}`,
        minCm: [30, i * 55, 22],
        sizeCm: [330, 5, 42],
        material: "#A98D68",
      },
      {
        key: `stock_rack_post_${i}`,
        minCm: [30 + i * 160, 0, 20],
        sizeCm: [5, 180, 5],
        material: "#46534D",
      },
    ]),
    {
      key: "stock_rack_post_e",
      minCm: [355, 0, 20],
      sizeCm: [5, 180, 5],
      material: "#46534D",
    },

    // Actual pallet under the cased stock: slatted deck and fork-entry runners.
    ...[0, 1, 2].map((i) => ({
      key: `stock_pallet_runner_${i}`,
      minCm: [450, 0, 30 + i * 32] as [number, number, number],
      sizeCm: [120, 8, 10] as [number, number, number],
      material: "#745D45",
    })),
    ...[0, 1, 2, 3, 4, 5].map((i) => ({
      key: `stock_pallet_deck_${i}`,
      minCm: [450 + i * 20, 8, 30] as [number, number, number],
      sizeCm: [16, 6, 80] as [number, number, number],
      material: i % 2 ? "#A98962" : "#987653",
    })),
  ] as unknown as PieceInput[],
  regions: [
    {
      id: "checkout_register_mount",
      kind: "frame",
      role: "mounting_frame",
      positionCm: [606, 95, 516],
      frame: { up: "+y", front: "+z" },
    },
    ...caseShelfYs.flatMap((y, level) => {
      const clearHeight = (caseShelfYs[level + 1] ?? 166) - y - 3;
      return caseRegions.map((bay, index) => ({
        id: `case_shelf_${level}_bay_${index}`,
        kind: "box" as const,
        role: "storage_volume",
        positionCm: [bay.x, y + 3, 287] as [number, number, number],
        frame: { up: "+y" as const, front: "+z" as const },
        sizeCm: [bay.width, 40, clearHeight] as [number, number, number],
        support: true,
      }));
    }),
    ...produceRegions.map((bin) => ({
      id: bin.key,
      kind: "box" as const,
      role: "storage_volume",
      positionCm: [bin.x, 74, bin.z] as [number, number, number],
      frame: { up: "+y" as const, front: "+z" as const },
      sizeCm: [40, 82, 15] as [number, number, number],
      support: true,
    })),
    {
      id: "chiller_grille",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [76, 20, 300],
      sizeCm: [508, 28],
      stepCm: 1,
    },
    ...[0, 1, 2].flatMap((level) => {
      const y = level * 55 + 5;
      const clearHeight = (level < 2 ? (level + 1) * 55 : 175) - y;
      return [
        {
          id: `reserve_rack_${level}_bay_0`,
          kind: "box" as const,
          role: "storage_volume",
          positionCm: [35, y, 64] as [number, number, number],
          frame: { up: "+y" as const, front: "+z" as const },
          sizeCm: [155, 39, clearHeight] as [number, number, number],
          support: true,
        },
        {
          id: `reserve_rack_${level}_bay_1`,
          kind: "box" as const,
          role: "storage_volume",
          positionCm: [195, y, 64] as [number, number, number],
          frame: { up: "+y" as const, front: "+z" as const },
          sizeCm: [160, 39, clearHeight] as [number, number, number],
          support: true,
        },
      ];
    }),
    {
      id: "reserve_pallet_load",
      kind: "box",
      role: "storage_volume",
      positionCm: [450, 14, 110],
      frame: { up: "+y", front: "+z" },
      sizeCm: [120, 80, 36],
      support: true,
    },
  ],
  children: [
    ...gondolas,
    ...gondolaGoods,
    {
      key: "wall_west_bay",
      use: "model.shelf.standard",
      parameters: {
        width_cm: 120,
        depth_cm: 40,
        height_cm: 180,
        tiers: 4,
        material: "material.oak",
      },
      positionCm: [20, 0, 596],
      orientation: { up: "+y", front: "+x" },
      partition: "structure",
    },
    {
      key: "wall_east_bay",
      use: "model.shelf.standard",
      parameters: {
        width_cm: 120,
        depth_cm: 40,
        height_cm: 180,
        tiers: 4,
        material: "material.oak",
      },
      positionCm: [20, 0, 476],
      orientation: { up: "+y", front: "+x" },
      partition: "structure",
    },
    ...caseGoods,
    ...wallGoods,
    ...produceGoods,
    ...reserveGoods,
    {
      key: "palletized_reserve_cases",
      place: {
        use: "placement.supported_population",
        region: "reserve_pallet_load",
        candidates: [
          {
            use: "model.container.grocery_carton",
            parameters: {
              width_cm: 36,
              height_cm: 30,
              depth_cm: 28,
              body_color: "#B77C3D",
              label_color: "#E6D6B8",
              mark: "D",
            },
          },
          {
            use: "model.container.grocery_carton",
            parameters: {
              width_cm: 38,
              height_cm: 30,
              depth_cm: 28,
              body_color: "#C9A96E",
              label_color: "#F0E7D5",
              mark: "C",
            },
          },
        ],
        count: 6,
        options: { gap_cm: 2, group: "row" },
        select: {
          use: "selection.grouped",
          options: { seed: 1121, group_size: 3 },
        },
      },
      partition: "contents",
    },
  ],
  effects: [
    {
      region: "chiller_grille",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        period_cm: 12,
        width_cm: 2,
        color: "#75817A",
      },
    },
  ],
  intent: {
    purpose:
      "organized pantry and drinks gondolas, stocked wall and cold-case bays, real open produce bins, checkout and supported reserve stock",
  },
});
