import { model } from "ai-sprite-asset-bench/author";
import { exterior } from "./exterior";
import { checkout, coldCase, produceTable } from "./fixtures";
import {
  bottle,
  carton,
  piece,
  reserveRack,
  stagedPallet,
  stockMap,
} from "./stock";

const stockedBay = model({
  key: "stocked_bay",
  partitions: [
    { name: "structure", priority: 0 },
    { name: "contents", priority: 1 },
  ],
  partition: "structure",
  children: [
    {
      key: "shelf",
      use: "model.shelf.standard",
      parameters: {
        width_cm: 100,
        depth_cm: 40,
        height_cm: 165,
        tiers: 4,
        material: "material.dark_wood",
      },
      partition: "structure",
    },
    ...[0, 1, 2, 3].map((tier) => ({
      key: `stock_${tier}`,
      place: {
        use: "placement.supported_population",
        region: `shelf:compartment_${tier}`,
        candidates:
          tier === 1
            ? [carton]
            : tier === 2
              ? [bottle]
              : [
                  {
                    use: "model.container.drink_can",
                    parameters: { label_color: "#B85435", mark: "F" },
                  },
                  {
                    use: "model.container.drink_can",
                    parameters: { label_color: "#477C68", mark: "G" },
                  },
                ],
        count: tier === 1 ? 6 : 8,
        options: { gap_cm: 1 },
        select: { use: "selection.uniform", options: { seed: 51 + tier } },
        requireAll: true,
      },
      partition: "contents",
    })),
  ],
});

const roof = model({
  key: "roof_assembly",
  regions: [
    {
      id: "roof_skin",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [20, 345, 780],
      quarterTurns: [3, 0, 0],
      sizeCm: [960, 760],
      stepCm: 10,
    },
  ],
  effects: [
    {
      region: "roof_skin",
      use: "detailing.variation",
      parameters: { seed: 82, amplitude: 10, feature_cm: [80, 80] },
    },
  ],
  pieces: [
    piece("coping_front", [0, 390, 780], [1000, 6, 20], "#A49C88"),
    piece("coping_rear", [0, 390, 0], [1000, 6, 20], "#A49C88"),
    piece("coping_left", [0, 390, 20], [20, 6, 760], "#A49C88"),
    piece("coping_right", [980, 390, 20], [20, 6, 760], "#A49C88"),
    piece("hatch_curb", [180, 345, 325], [85, 15, 85], "#766F61"),
    piece("hatch_lid", [176, 360, 321], [93, 6, 93], "#A6A394"),

    ...[200, 400, 600, 800].flatMap((x, i) =>
      [350, 600].map((z, j) => ({
        key: `ceiling_light_${i}_${j}`,
        minCm: [x, 320, z] as [number, number, number],
        sizeCm: [100, 5, 20] as [number, number, number],
        material: "material.cream",
      })),
    ),
    {
      key: "slab",
      sizeCm: [1000, 20, 800],
      minCm: [0, 325, 0],
      material: "material.ink",
    },
    {
      key: "parapet_front",
      sizeCm: [1000, 45, 20],
      minCm: [0, 345, 780],
      material: "material.mortar",
    },
    {
      key: "parapet_back",
      sizeCm: [1000, 45, 20],
      minCm: [0, 345, 0],
      material: "material.mortar",
    },
    {
      key: "parapet_left",
      sizeCm: [20, 45, 760],
      minCm: [0, 345, 20],
      material: "material.mortar",
    },
    {
      key: "parapet_right",
      sizeCm: [20, 45, 760],
      minCm: [980, 345, 20],
      material: "material.mortar",
    },
  ],
});

const plant = model({
  key: "condenser",
  pieces: [
    ...[16, 24, 32, 40, 48, 56, 64, 72, 80].map((x) =>
      piece(`grille_fin_${x}`, [x, 16, 75], [3, 38, 2], "#525C56"),
    ),
    piece("fan_shroud", [32, 65, 21], [36, 4, 33], "#626861"),

    { key: "foot_left", sizeCm: [10, 10, 75], material: "material.ink" },
    {
      key: "foot_right",
      minCm: [90, 0, 0],
      sizeCm: [10, 10, 75],
      material: "material.ink",
    },
    {
      key: "housing",
      minCm: [0, 10, 0],
      sizeCm: [100, 50, 75],
      material: "material.mortar",
    },
    {
      key: "grille",
      minCm: [10, 60, 10],
      sizeCm: [80, 5, 55],
      material: "material.ink",
    },
  ],
});

const vent = model({
  key: "cowl_vent",
  pieces: [
    piece("mount", [0, 0, 0], [44, 5, 44], "#777C75"),
    piece("flue", [10, 5, 10], [24, 43, 24], "#9D9F95"),
    piece("hood", [3, 48, 3], [38, 8, 38], "#606963"),
    piece("hood_top", [8, 56, 8], [28, 5, 28], "#92988F"),
  ],
});

// Coordinates are centimetres from the rear-left corner; finished floor is Y=0.
export default model({
  key: "fresh",
  partitions: [
    { name: "shell", priority: 0 },
    { name: "fixtures", priority: 10 },
    { name: "stock", priority: 20 },
    { name: "exterior", priority: 30 },
    { name: "roof", priority: 40 },
    { name: "rooftop_equipment", priority: 50 },
  ],
  partition: "shell",
  regions: [
    {
      id: "sales_tiles",
      kind: "planar_region",
      role: "ground_surface",
      positionCm: [20, 0, 780],
      quarterTurns: [3, 0, 0],
      sizeCm: [960, 550],
      stepCm: 10,
    },
    {
      id: "pavement_joints",
      kind: "planar_region",
      role: "ground_surface",
      positionCm: [0, 0, 1000],
      quarterTurns: [3, 0, 0],
      sizeCm: [1000, 200],
      stepCm: 10,
    },

    {
      id: "sign_face",
      kind: "planar_region",
      role: "signage_surface",
      positionCm: [240, 270, 806],
      sizeCm: [230, 48],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "sales_tiles",
      use: "detailing.pattern",
      parameters: {
        kind: "checker",
        tile_cm: [40, 40],
        colors: ["#DCD4BE", "#9D998A"],
      },
    },
    {
      region: "pavement_joints",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [100, 50],
        mortar_cm: 10,
        colors: ["#B8AD98", "#8F897C"],
      },
    },

    {
      region: "sign_face",
      use: "detailing.text",
      parameters: {
        text: "FRESH",
        origin_cm: [38, 9],
        scale: 4,
        color: "#F4EFE2",
      },
    },
  ],
  children: [
    { key: "street_and_service", use: exterior, partition: "exterior" },
    {
      key: "vent",
      use: vent,
      positionCm: [390, 345, 190],
      partition: "rooftop_equipment",
    },

    ...[350, 450].flatMap((z, i) => [
      {
        key: `aisle_a_east_${i}`,
        use: stockedBay,
        positionCm: [340, 0, z + 100] as [number, number, number],
        quarterTurns: [0, 1, 0] as [number, number, number],
        partitionMap: { structure: "fixtures", contents: "stock" },
      },
      {
        key: `aisle_a_west_${i}`,
        use: stockedBay,
        positionCm: [340, 0, z] as [number, number, number],
        quarterTurns: [0, 3, 0] as [number, number, number],
        partitionMap: { structure: "fixtures", contents: "stock" },
      },
      {
        key: `aisle_b_east_${i}`,
        use: stockedBay,
        positionCm: [540, 0, z + 100] as [number, number, number],
        quarterTurns: [0, 1, 0] as [number, number, number],
        partitionMap: { structure: "fixtures", contents: "stock" },
      },
      {
        key: `aisle_b_west_${i}`,
        use: stockedBay,
        positionCm: [540, 0, z] as [number, number, number],
        quarterTurns: [0, 3, 0] as [number, number, number],
        partitionMap: { structure: "fixtures", contents: "stock" },
      },
    ]),
    ...[350, 450].map((z) => ({
      key: `wall_shelf_${z}`,
      use: stockedBay,
      positionCm: [20, 0, z + 100] as [number, number, number],
      quarterTurns: [0, 1, 0] as [number, number, number],
      partitionMap: stockMap,
    })),
    ...[100, 255, 410].map((x) => ({
      key: `reserve_${x}`,
      use: reserveRack,
      positionCm: [x, 0, 20] as [number, number, number],
      partitionMap: stockMap,
    })),
    {
      key: "staging",
      use: stagedPallet,
      positionCm: [620, 0, 25],
      partitionMap: stockMap,
    },
    {
      key: "checkout",
      use: checkout,
      positionCm: [500, 0, 650],
      partition: "fixtures",
    },
    {
      key: "produce_table",
      use: produceTable,
      positionCm: [100, 0, 580],
      partitionMap: stockMap,
    },
    {
      key: "cold_case_0",
      use: coldCase,
      positionCm: [980, 0, 350],
      quarterTurns: [0, 3, 0],
      partitionMap: { structure: "fixtures", contents: "stock" },
    },
    {
      key: "cold_case_1",
      use: coldCase,
      positionCm: [980, 0, 450],
      quarterTurns: [0, 3, 0],
      partitionMap: { structure: "fixtures", contents: "stock" },
    },
    { key: "roof", use: roof, partition: "roof" },
    {
      key: "plant",
      use: plant,
      positionCm: [600, 345, 150],
      partition: "rooftop_equipment",
    },
    {
      key: "window_left",
      use: "model.window.frame",
      positionCm: [70, 75, 780],
      parameters: {
        width_cm: 280,
        height_cm: 180,
        depth_cm: 20,
        material: "#244D3E",
      },
      partition: "shell",
    },
    {
      key: "window_right",
      use: "model.window.frame",
      positionCm: [410, 75, 780],
      parameters: {
        width_cm: 260,
        height_cm: 180,
        depth_cm: 20,
        material: "#244D3E",
      },
      partition: "shell",
    },
  ],
  pieces: [
    piece("fascia", [24, 263, 800], [936, 61, 5], "#284A3D"),
    piece("awning_lip", [20, 240, 850], [710, 8, 5], "#A85A42"),
    piece("left_mullion", [207, 80, 792], [6, 170, 8], "#244D3E"),
    piece("right_mullion", [537, 80, 792], [6, 170, 8], "#244D3E"),
    piece("left_transom", [75, 205, 792], [270, 4, 8], "#244D3E"),
    piece("right_transom", [415, 205, 792], [250, 4, 8], "#244D3E"),
    piece("entry_leaf_parked", [890, 2, 800], [72, 224, 5], "#416758"),
    piece("entry_pull", [898, 88, 805], [5, 26, 4], "#DDD1B8"),
    piece("delivery_leaf_parked", [610, 0, -7], [140, 225, 7], "#626B61"),
    piece("delivery_track", [608, 230, -8], [292, 7, 8], "#414945"),
    ...[0, 220].flatMap((z) =>
      [760, 894].map((x) =>
        piece(`jamb_${z}_${x}`, [x, 0, z], [6, 225, 10], "#6D695E"),
      ),
    ),
    piece("delivery_lintel", [760, 225, 0], [140, 5, 18], "#6D695E"),
    piece("staff_lintel", [760, 225, 220], [140, 5, 10], "#6D695E"),
    piece("downpipe", [939, 0, -6], [8, 325, 6], "#62675E"),
    piece("leaf_lower", [257, 285, 806], [13, 8, 2], "#A4BF76"),
    piece("leaf_middle", [261, 293, 806], [14, 8, 2], "#A4BF76"),
    piece("leaf_tip", [270, 301, 806], [9, 6, 2], "#C1D199"),

    {
      key: "sign",
      minCm: [240, 270, 805],
      sizeCm: [230, 48, 1],
      material: "#244D3E",
    },
    {
      key: "canopy",
      minCm: [20, 245, 800],
      sizeCm: [710, 10, 55],
      material: "#244D3E",
    },
    {
      key: "left_glazing",
      minCm: [75, 80, 788],
      sizeCm: [270, 170, 4],
      material: "#779D91",
    },
    {
      key: "right_glazing",
      minCm: [415, 80, 788],
      sizeCm: [250, 170, 4],
      material: "#779D91",
    },
    {
      key: "entry_head",
      minCm: [730, 230, 780],
      sizeCm: [150, 25, 20],
      material: "#244D3E",
    },
    {
      key: "entry_left_frame",
      minCm: [730, 0, 780],
      sizeCm: [5, 230, 20],
      material: "#244D3E",
    },
    {
      key: "entry_right_frame",
      minCm: [875, 0, 780],
      sizeCm: [5, 230, 20],
      material: "#244D3E",
    },
    {
      key: "floor",
      minCm: [0, -20, 0],
      sizeCm: [1000, 20, 800],
      material: "material.cream",
    },
    {
      key: "front_pavement",
      minCm: [0, -20, 800],
      sizeCm: [1000, 20, 200],
      material: "material.mortar",
    },
    {
      key: "rear_apron",
      minCm: [0, -20, -140],
      sizeCm: [1000, 20, 140],
      material: "material.mortar",
    },
    { key: "left_wall", sizeCm: [20, 325, 800], material: "material.plaster" },
    {
      key: "right_wall",
      minCm: [980, 0, 0],
      sizeCm: [20, 325, 800],
      material: "material.plaster",
    },
    {
      key: "rear_wall_left",
      minCm: [20, 0, 0],
      sizeCm: [740, 325, 20],
      material: "material.plaster",
    },
    {
      key: "rear_wall_right",
      minCm: [900, 0, 0],
      sizeCm: [80, 325, 20],
      material: "material.plaster",
    },
    {
      key: "rear_door_head",
      minCm: [760, 230, 0],
      sizeCm: [140, 95, 20],
      material: "material.plaster",
    },
    {
      key: "partition_left",
      minCm: [20, 0, 220],
      sizeCm: [740, 325, 10],
      material: "material.plaster",
    },
    {
      key: "partition_right",
      minCm: [900, 0, 220],
      sizeCm: [80, 325, 10],
      material: "material.plaster",
    },
    {
      key: "partition_head",
      minCm: [760, 230, 220],
      sizeCm: [140, 95, 10],
      material: "material.plaster",
    },
    {
      key: "front_base",
      minCm: [20, 0, 780],
      sizeCm: [710, 75, 20],
      material: "material.brick_red",
    },
    {
      key: "front_right",
      minCm: [880, 0, 780],
      sizeCm: [100, 325, 20],
      material: "material.plaster",
    },
    {
      key: "front_head",
      minCm: [20, 255, 780],
      sizeCm: [860, 70, 20],
      material: "material.plaster",
    },
    {
      key: "front_pier_left",
      minCm: [20, 75, 780],
      sizeCm: [50, 180, 20],
      material: "material.plaster",
    },
    {
      key: "front_pier_middle",
      minCm: [350, 75, 780],
      sizeCm: [60, 180, 20],
      material: "material.plaster",
    },
    {
      key: "front_pier_right",
      minCm: [670, 75, 780],
      sizeCm: [60, 180, 20],
      material: "material.plaster",
    },
  ],
});
