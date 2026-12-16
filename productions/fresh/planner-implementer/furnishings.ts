import { model } from "ai-sprite-asset-bench/author";

const gondolaPlacement = (name: string, x: number, z: number) => ({
  key: name,
  use: "model.grocery.gondola",
  parameters: {
    width_cm: 220,
    height_cm: 155,
    steel_color: "#46534D",
    shelf_color: "#A98D68",
  },
  positionCm: [x, 0, z] as [number, number, number],
  orientation: { up: "+y" as const, front: "+x" as const },
  partition: "structure",
});

const shelfGoods = (
  shelf: string,
  face: "west" | "east",
  level: number,
  seed: number,
) => ({
  key: `${shelf}_${face}_stock_${level}`,
  place: {
    use: "placement.supported_population",
    region: `${shelf}:${face}_shelf_${level}`,
    candidates: [
      {
        use: "model.container.drink_can",
        parameters: { label_color: "#D88D37", mark: "O" },
      },
      {
        use: "model.container.drink_can",
        parameters: { label_color: "#31775A", mark: "G" },
      },
      {
        use: "model.container.market_bottle",
        parameters: {
          body_color: "#B47D37",
          label_color: "#EDE4CC",
          mark: "F",
        },
      },
      {
        use: "model.container.market_bottle",
        parameters: {
          body_color: "#6E8A52",
          label_color: "#F1E8D0",
          mark: "H",
        },
      },
    ],
    count: 10,
    options: { gap_cm: 2 },
    select: { use: "selection.grouped", options: { seed, group_size: 5 } },
  },
  partition: "contents",
});

const gondolas = [
  gondolaPlacement("gondola_a", 200, 620),
  gondolaPlacement("gondola_b", 400, 620),
];
const gondolaGoods = gondolas.flatMap((item, index) =>
  Array.from({ length: 8 }, (_, j) =>
    shelfGoods(
      item.key,
      j % 2 === 0 ? "west" : "east",
      Math.floor(j / 2),
      310 + index * 31 + j,
    ),
  ),
);

const reserveStock = model({
  key: "fresh_reserve_stock",
  pieces: [
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => ({
      key: `reserve_carton_${i}`,
      minCm: [45 + (i % 4) * 55, 8 + Math.floor(i / 4) * 55, 26] as [
        number,
        number,
        number,
      ],
      sizeCm: [38, 30, 28] as [number, number, number],
      material: i % 2 ? "#C68A43" : "#D4C7A5",
    })),
    ...[0, 1, 2, 3, 4].map((i) => ({
      key: `reserve_pallet_case_${i}`,
      minCm: [450 + (i % 3) * 48, 0, 30 + Math.floor(i / 3) * 32] as [
        number,
        number,
        number,
      ],
      sizeCm: [42, 38, 34] as [number, number, number],
      material: i % 2 ? "#B77C3D" : "#CFC3A5",
    })),
  ],
  intent: {
    purpose:
      "cartoned and cased reserve grocery stock on stockroom racks and floor",
  },
});

export const furnishings = model({
  key: "fresh_furnishings",
  partitions: [
    { name: "structure", priority: 20 },
    { name: "contents", priority: 30 },
  ],
  partition: "structure",
  pieces: [
    // Refrigerated cases: open aisle faces with actual shelves, rear panels and service ends.
    {
      key: "chiller_base",
      minCm: [60, 0, 220],
      sizeCm: [540, 14, 80],
      material: "#596A66",
    },
    {
      key: "chiller_back",
      minCm: [60, 14, 220],
      sizeCm: [540, 166, 14],
      material: "#AEB6B3",
    },
    {
      key: "chiller_top",
      minCm: [60, 166, 220],
      sizeCm: [540, 14, 80],
      material: "#879591",
    },
    {
      key: "chiller_left_end",
      minCm: [60, 14, 220],
      sizeCm: [12, 152, 80],
      material: "#879591",
    },
    {
      key: "chiller_right_end",
      minCm: [588, 14, 220],
      sizeCm: [12, 152, 80],
      material: "#879591",
    },
    ...[0, 1, 2].flatMap((i) => [
      {
        key: `chiller_shelf_${i}`,
        minCm: [74, 42 + i * 38, 242] as [number, number, number],
        sizeCm: [512, 3, 48] as [number, number, number],
        material: "#C2C8C2",
      },
      {
        key: `chiller_price_rail_${i}`,
        minCm: [74, 45 + i * 38, 290] as [number, number, number],
        sizeCm: [512, 5, 3] as [number, number, number],
        material: "#D4C79F",
      },
    ]),
    ...[0, 1, 2, 3, 4, 5].map((i) => ({
      key: `chiller_grille_${i}`,
      minCm: [95 + i * 78, 16, 299] as [number, number, number],
      sizeCm: [4, 28, 1] as [number, number, number],
      material: "#52635A",
    })),
    // West wall shelving turns its goods toward +X; the sales aisle remains to its east.
    {
      key: "wall_shelf_back",
      minCm: [20, 0, 350],
      sizeCm: [8, 190, 250],
      material: "#46534D",
    },
    {
      key: "wall_shelf_left",
      minCm: [20, 0, 350],
      sizeCm: [45, 190, 4],
      material: "#46534D",
    },
    {
      key: "wall_shelf_right",
      minCm: [20, 0, 596],
      sizeCm: [45, 190, 4],
      material: "#46534D",
    },
    ...[25, 60, 95, 130, 165].flatMap((y, i) => [
      {
        key: `wall_board_${i}`,
        minCm: [20, y, 354] as [number, number, number],
        sizeCm: [45, 3, 242] as [number, number, number],
        material: "#A98D68",
      },
      {
        key: `wall_rail_${i}`,
        minCm: [62, y + 3, 354] as [number, number, number],
        sizeCm: [3, 5, 242] as [number, number, number],
        material: "#46534D",
      },
    ]),
    // Produce fixture with stepped bins and visible angled-looking lips.
    {
      key: "produce_stand_base",
      minCm: [20, 0, 650],
      sizeCm: [120, 50, 105],
      material: "#8E7658",
    },
    {
      key: "produce_bin_left",
      minCm: [25, 50, 655],
      sizeCm: [52, 18, 92],
      material: "#A98D68",
    },
    {
      key: "produce_bin_right",
      minCm: [83, 50, 655],
      sizeCm: [52, 18, 92],
      material: "#A98D68",
    },
    {
      key: "produce_bin_lip_left",
      minCm: [24, 50, 741],
      sizeCm: [54, 6, 8],
      material: "#54724C",
    },
    {
      key: "produce_bin_lip_right",
      minCm: [82, 50, 741],
      sizeCm: [54, 6, 8],
      material: "#54724C",
    },
    // Checkout: customer ledge and clear operator approach on the west side.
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
      key: "checkout_customer_ledge",
      minCm: [660, 75, 490],
      sizeCm: [22, 10, 70],
      material: "#A98D68",
    },
    {
      key: "register_base",
      minCm: [608, 95, 515],
      sizeCm: [22, 5, 24],
      material: "#46534D",
    },
    {
      key: "register_screen",
      minCm: [610, 100, 533],
      sizeCm: [18, 16, 3],
      material: "#3C746D",
    },
    {
      key: "register_pole",
      minCm: [618, 100, 520],
      sizeCm: [3, 9, 3],
      material: "#46534D",
    },
    {
      key: "scanner",
      minCm: [633, 95, 515],
      sizeCm: [18, 4, 14],
      material: "#34473D",
    },
    // Reserve rack, reserve cartons and palletized delivery stock stay west of the service lane.
    {
      key: "stock_rack_back",
      minCm: [30, 0, 20],
      sizeCm: [330, 180, 5],
      material: "#46534D",
    },
    ...[0, 1, 2].flatMap((i) => [
      {
        key: `stock_rack_board_${i}`,
        minCm: [30, i * 55, 22] as [number, number, number],
        sizeCm: [330, 5, 42] as [number, number, number],
        material: "#A98D68",
      },
      {
        key: `stock_rack_post_${i}`,
        minCm: [30 + i * 160, 0, 20] as [number, number, number],
        sizeCm: [5, 180, 5] as [number, number, number],
        material: "#46534D",
      },
    ]),
  ],
  regions: [
    {
      id: "checkout_register_mount",
      kind: "frame",
      role: "mounting_frame",
      positionCm: [608, 95, 515],
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "produce_left",
      kind: "box",
      role: "storage_volume",
      positionCm: [28, 68, 742],
      sizeCm: [46, 80, 18],
      frame: { up: "+y", front: "+z" },
      support: true,
    },
    {
      id: "produce_right",
      kind: "box",
      role: "storage_volume",
      positionCm: [86, 68, 742],
      sizeCm: [46, 80, 18],
      frame: { up: "+y", front: "+z" },
      support: true,
    },
    ...[0, 1, 2].map((i) => ({
      id: `case_shelf_${i}`,
      kind: "box" as const,
      role: "storage_volume",
      positionCm: [74, 45 + i * 38, 290] as [number, number, number],
      sizeCm: [512, 48, 30] as [number, number, number],
      frame: { up: "+y" as const, front: "+z" as const },
      support: true,
    })),
    ...[25, 60, 95, 130, 165].map((y, i) => ({
      id: `wall_stock_${i}`,
      kind: "box" as const,
      role: "storage_volume",
      positionCm: [65, y + 3, 596] as [number, number, number],
      sizeCm: [242, 40, 30] as [number, number, number],
      frame: { up: "+y" as const, front: "+x" as const },
      support: true,
    })),
  ],
  children: [
    ...gondolas,
    ...gondolaGoods,
    { key: "reserve_stock", use: reserveStock, partition: "contents" },
    ...[0, 1, 2].map((i) => ({
      key: `chilled_goods_${i}`,
      place: {
        use: "placement.supported_population",
        region: `case_shelf_${i}`,
        candidates: [
          {
            use: "model.container.market_bottle",
            parameters: {
              body_color: "#C78B39",
              label_color: "#F1E8D0",
              mark: "J",
            },
          },
          {
            use: "model.container.market_bottle",
            parameters: {
              body_color: "#6C9B69",
              label_color: "#EDE4CC",
              mark: "M",
            },
          },
          {
            use: "model.container.drink_can",
            parameters: { label_color: "#C75A3A", mark: "S" },
          },
        ],
        count: 18,
        options: { gap_cm: 3 },
        select: {
          use: "selection.grouped",
          options: { seed: 94 + i, group_size: 6 },
        },
      },
      partition: "contents",
    })),
    ...[0, 1].map((side) => ({
      key: `produce_population_${side}`,
      place: {
        use: "placement.supported_population",
        region: side ? "produce_right" : "produce_left",
        candidates: [
          {
            use: "model.goods.market_produce",
            parameters: { kind: "apple", color: "#B94738" },
          },
          {
            use: "model.goods.market_produce",
            parameters: { kind: "pear", color: "#91A94C" },
          },
          {
            use: "model.goods.market_produce",
            parameters: { kind: "citrus", color: "#D79A37" },
          },
        ],
        count: 14,
        options: { gap_cm: 2 },
      },
      partition: "contents",
    })),
    ...[0, 1, 2, 3, 4].map((level) => ({
      key: `wall_stock_${level}_goods`,
      place: {
        use: "placement.supported_population",
        region: `wall_stock_${level}`,
        candidates: [
          {
            use: "model.container.drink_can",
            parameters: { label_color: "#CD6144", mark: "T" },
          },
          {
            use: "model.container.market_bottle",
            parameters: {
              body_color: "#5F8458",
              label_color: "#EDE4CC",
              mark: "B",
            },
          },
        ],
        count: 16,
        options: { gap_cm: 3 },
        select: {
          use: "selection.grouped",
          options: { seed: 506 + level, group_size: 4 },
        },
      },
      partition: "contents",
    })),
  ],
  intent: {
    purpose:
      "sales fixtures and distinct retail contents, chilled merchandise, fresh display and reserve stock",
  },
});
