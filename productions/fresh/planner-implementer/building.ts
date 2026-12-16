import { model } from "ai-sprite-asset-bench/author";
import { piece, type Vec } from "./stock";

const cream = "#E2CFAC",
  pier = "#F0DBB5",
  brick = "#A6614D",
  stone = "#BBAB8D",
  green = "#27483D",
  trim = "#526D58";
const windows = [
  { x: 70, width: 280 },
  { x: 410, width: 260 },
];
const horizontal = (
  id: string,
  positionCm: Vec,
  sizeCm: [number, number],
  stepCm: 1 | 10 = 10,
) => ({
  id,
  kind: "planar_region" as const,
  role: "ground_surface",
  positionCm,
  quarterTurns: [3, 0, 0] as Vec,
  sizeCm,
  stepCm,
});
const face = (
  id: string,
  positionCm: Vec,
  sizeCm: [number, number],
  quarterTurns: Vec = [0, 0, 0],
  stepCm: 1 | 10 = 1,
) => ({
  id,
  kind: "planar_region" as const,
  role: "exterior_surface",
  positionCm,
  sizeCm,
  quarterTurns,
  stepCm,
});
const brickwork = (region: string) => ({
  region,
  use: "detailing.pattern",
  parameters: {
    kind: "brick",
    brick_cm: [30, 10],
    mortar_cm: 1,
    colors: [brick, "#BA8A72"],
  },
});
const stripe = (
  region: string,
  width_cm: number,
  period_cm: number,
  color: string,
  axis = "u",
) => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "stripes", width_cm, period_cm, color, axis },
});

export const frontage = model({
  key: "frontage",
  children: [
    ...windows.map(({ x, width }, i) => ({
      key: `show_window_${i}`,
      use: "model.window.frame",
      positionCm: [x, 75, 780] as Vec,
      parameters: {
        width_cm: width,
        height_cm: 180,
        frame_cm: 7,
        depth_cm: 20,
        material: green,
      },
    })),
    {
      key: "door",
      use: "model.door.sliding_pair",
      positionCm: [730, 0, 780],
      parameters: { width_cm: 150 },
    },
  ],
  pieces: [
    piece("brick_plinth", [20, 0, 780], [710, 69, 20], brick),
    piece("plinth_cap", [20, 69, 780], [710, 6, 23], stone),
    ...(
      [
        [20, 50],
        [350, 60],
        [670, 60],
        [880, 100],
      ] as const
    ).flatMap(([x, w], i) => [
      piece(
        `pier_${i}`,
        [x, i === 3 ? 0 : 75, 780],
        [w, i === 3 ? 255 : 180, 22],
        cream,
      ),
      piece(`pier_inset_${i}`, [x + 8, 78, 802], [w - 16, 163, 3], pier),
      piece(`pier_cap_${i}`, [x, 242, 802], [w, 13, 5], stone),
    ]),
    piece("lintel", [20, 255, 780], [960, 70, 20], cream),
    piece("fascia", [20, 259, 800], [960, 66, 8], green),
    piece("fascia_crown", [20, 320, 808], [960, 5, 7], trim),
    piece("fascia_bottom", [20, 259, 808], [960, 4, 5], "#B58D61"),
    piece("sign_frame", [143, 262, 808], [454, 58, 8], "#B79764"),
    piece("sign_field", [148, 265, 816], [444, 52, 3], "#294E40"),
    piece("entrance_transom", [730, 236, 781], [150, 19, 19], green),
    piece("transom_panel", [745, 240, 800], [120, 11, 2], "#557D73"),
    ...[47, 356, 675, 711].flatMap((x) => [
      piece(`awning_cantilever_${x}`, [x, 234, 803], [6, 7, 84], "#355144"),
      piece(`awning_mount_${x}`, [x, 217, 802], [6, 17, 7], "#355144"),
      piece(`awning_tip_${x}`, [x, 241, 834], [6, 7, 7], "#355144"),
    ]),
    ...[0, 1, 2, 3].map((i) =>
      piece(
        `canvas_section_${i}`,
        [32, 256 - 6 * i, 808 + i * 20],
        [684, 8, 20],
        "#38604C",
      ),
    ),
    piece("valance", [32, 226, 887], [684, 13, 5], "#38604C"),
    piece("valance_hem", [32, 225, 886], [684, 3, 7], "#A6634D"),
    piece("entry_hood", [714, 248, 805], [176, 9, 65], green),
    piece("entry_hood_edge", [714, 244, 869], [176, 13, 5], trim),
    ...windows.flatMap(({ x, width }, i) => [
      piece(`sill_${i}`, [x - 5, 71, 796], [width + 10, 7, 10], "#BEAC8D"),
      piece(`glass_${i}`, [x + 7, 82, 790], [width - 14, 166, 3], "#78958E"),
      ...[1, 2].map((n) =>
        piece(
          `window_mullion_${i}_${n}`,
          [x + Math.round((width * n) / 3) - 3, 82, 793],
          [6, 166, 7],
          green,
        ),
      ),
      piece(`transom_${i}`, [x + 7, 203, 793], [width - 14, 5, 7], green),
    ]),
    piece("leaf_base", [172, 281, 819], [26, 5, 2], "#A9BD79"),
    piece("leaf_body", [179, 286, 819], [33, 10, 2], "#BDCF8E"),
    piece("leaf_tip", [191, 296, 819], [26, 9, 2], "#A9BD79"),
    piece("leaf_point", [212, 305, 819], [10, 5, 2], "#BDCF8E"),
  ],
  regions: [
    face("wordmark", [148, 265, 819], [444, 52]),
    face("plinth_print", [20, 0, 800], [710, 69]),
    face("valance_stripes", [32, 228, 892], [684, 11]),
    ...[0, 1, 2, 3].flatMap((i) => [
      horizontal(
        `canvas_top_${i}`,
        [32, 264 - 6 * i, 828 + i * 20],
        [684, 20],
        1,
      ),
      face(`canvas_fold_${i}`, [32, 256 - 6 * i, 828 + i * 20], [684, 8]),
    ]),
    ...windows.map(({ x, width }, i) =>
      face(`reflection_${i}`, [x + 7, 82, 793], [width - 14, 166]),
    ),
  ],
  effects: [
    {
      region: "wordmark",
      use: "detailing.text",
      parameters: {
        text: "FRESH",
        origin_cm: [98, 1],
        scale: 7,
        color: "#F4E6C7",
      },
    },
    brickwork("plinth_print"),
    stripe("valance_stripes", 36, 76, "#E1CFAB"),
    ...[0, 1, 2, 3].flatMap((i) => [
      stripe(`canvas_top_${i}`, 36, 76, "#DBCCA9"),
      stripe(`canvas_fold_${i}`, 36, 76, "#D3C39D"),
    ]),
    ...windows.flatMap(({ width }, i) => [
      {
        region: `reflection_${i}`,
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [0, 91, width - 14, 104],
          color: "#AAC0AE",
        },
      },
      {
        region: `reflection_${i}`,
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [0, 109, width - 14, 113],
          color: "#91ADA3",
        },
      },
      {
        region: `reflection_${i}`,
        use: "detailing.pattern",
        parameters: {
          kind: "fill",
          rect_cm: [0, 6, width - 14, 44],
          color: "#61817A",
        },
      },
    ]),
  ],
});

function side(key: string) {
  const lights = [
    { z: 315, w: 113 },
    { z: 505, w: 113 },
  ];
  return model({
    key,
    pieces: [
      piece("plinth", [0, 0, 0], [20, 65, 780], brick),
      piece("belt", [0, 65, 0], [20, 8, 780], stone),
      piece("render_lower", [0, 73, 0], [20, 155, 780], cream),
      piece("render_upper", [0, 291, 0], [20, 34, 780], cream),
      ...(
        [
          [0, 315],
          [428, 77],
          [618, 162],
        ] as const
      ).map(([z, w], i) =>
        piece(`wall_bay_${i}`, [0, 228, z], [20, 63, w], cream),
      ),
      piece("side_string_course", [-4, 211, 0], [4, 9, 780], stone),
      piece("service_inset_frame", [-4, 99, 114], [4, 92, 98], stone),
      piece("service_inset_recess", [-5, 106, 121], [1, 78, 84], "#B3A58A"),
      piece("service_shutter", [-8, 122, 136], [3, 52, 54], "#728278"),
      ...[127, 136, 145, 154, 163].map((y) =>
        piece(`service_slots_${y}`, [-10, y, 140], [2, 3, 46], "#465B51"),
      ),
      piece("service_sill", [-10, 98, 107], [10, 7, 112], stone),
      piece("cornice", [-3, 304, 0], [3, 12, 780], stone),
      ...[0, 253, 680, 756].map((z, i) =>
        piece(`quoin_${i}`, [-3, 73, z], [3, 232, 20], pier),
      ),
      ...lights.flatMap(({ z, w }, i) => [
        piece(`head_${i}`, [-4, 281, z], [24, 10, w], stone),
        piece(`sill_${i}`, [-6, 228, z], [26, 7, w], stone),
        piece(`left_${i}`, [0, 235, z], [20, 46, 6], green),
        piece(`right_${i}`, [0, 235, z + w - 6], [20, 46, 6], green),
        piece(`glaze_${i}`, [7, 235, z + 6], [4, 46, w - 12], "#819D91"),
        piece(`bar_${i}`, [2, 235, z + 54], [5, 46, 5], green),
        piece(
          `window_reflect_${i}`,
          [6, 266, z + 6],
          [1, 4, w - 12],
          "#B2C2AE",
        ),
      ]),
    ],
    regions: [face("brick_face", [0, 0, 0], [780, 65], [0, 3, 0])],
    effects: [brickwork("brick_face")],
  });
}
export const sideWest = side("west_elevation");
export const sideEast = side("east_elevation");

export const rear = model({
  key: "service_elevation",
  pieces: [
    piece("long_plinth", [20, 0, 0], [740, 65, 20], brick),
    piece("end_plinth", [900, 0, 0], [80, 65, 20], brick),
    piece("long_belt", [20, 65, -3], [740, 8, 23], stone),
    piece("end_belt", [900, 65, -3], [80, 8, 23], stone),
    piece("lower_render", [20, 73, 0], [740, 154, 20], cream),
    piece("upper_render", [20, 282, 0], [740, 43, 20], cream),
    piece("louvre_left", [20, 227, 0], [310, 55, 20], cream),
    piece("louvre_right", [520, 227, 0], [240, 55, 20], cream),
    piece("door_header", [760, 230, 0], [140, 95, 20], cream),
    piece("end_render", [900, 73, 0], [80, 252, 20], cream),
    piece("service_cornice", [20, 305, -3], [960, 11, 3], stone),
    piece("service_track", [606, 228, -15], [294, 8, 15], "#646C63"),
    piece("parked_service_leaf", [611, 4, -12], [139, 224, 6], "#6F7D6E"),
    piece("door_base_rail", [611, 4, -14], [139, 13, 2], "#4A554E"),
    piece("service_handle", [721, 92, -17], [7, 26, 5], "#B5B4A3"),
    piece("service_jamb_l", [760, 0, 0], [7, 223, 20], trim),
    piece("service_jamb_r", [893, 0, 0], [7, 223, 20], trim),
    piece("service_lintel", [760, 223, 0], [140, 7, 20], trim),
    piece("louvre_frame", [330, 227, 0], [190, 55, 9], stone),
    piece("louvre_panel", [337, 234, -1], [176, 41, 2], "#384F46"),
    ...[238, 246, 254, 262, 270].map((y) =>
      piece(`louvre_${y}`, [340, y, -5], [170, 3, 4], "#91A090"),
    ),
    piece("utility_box", [548, 100, -13], [45, 53, 13], "#858D7D"),
    piece("utility_lid", [551, 104, -16], [39, 44, 3], "#A3A598"),
    piece("conduit", [561, 0, -6], [5, 100, 6], "#787E76"),
    piece("downpipe", [940, 6, -10], [9, 339, 10], "#59685C"),
    ...[39, 148, 259].map((y) =>
      piece(`pipe_band_${y}`, [938, y, -11], [13, 4, 11], "#8B9584"),
    ),
    piece("pipe_shoe", [940, 6, -23], [9, 9, 13], "#59685C"),
  ],
  regions: [
    face("service_plinth", [760, 0, 0], [740, 65], [0, 2, 0]),
    face("leaf_ribs", [750, 17, -12], [139, 211], [0, 2, 0]),
  ],
  effects: [brickwork("service_plinth"), stripe("leaf_ribs", 2, 14, "#7D8B7B")],
});

export const floor = model({
  key: "ground",
  pieces: [
    piece("sale_slab", [0, -20, 230], [1000, 20, 570], "#D7CBB0"),
    piece("service_slab", [0, -20, 0], [1000, 20, 230], "#A8A598"),
    piece("public_walk", [0, -20, 800], [1000, 20, 200], "#B6A68D"),
    piece("threshold", [730, -20, 780], [150, 20, 20], "#B19C7D"),
    piece("front_slab_left", [0, -20, 780], [730, 20, 20], "#D7CBB0"),
    piece("front_slab_right", [880, -20, 780], [120, 20, 20], "#D7CBB0"),
    piece("service_apron", [0, -20, -140], [1000, 20, 140], "#9D9B8C"),
  ],
  regions: [
    horizontal("tiles", [20, 0, 780], [960, 550]),
    horizontal("paving", [0, 0, 1000], [1000, 200]),
    horizontal("dock_joints", [0, 0, 0], [1000, 140]),
    horizontal("threshold_wear", [740, 0, 800], [130, 20], 1),
  ],
  effects: [
    {
      region: "tiles",
      use: "detailing.pattern",
      parameters: {
        kind: "checker",
        tile_cm: [40, 40],
        colors: ["#E0D5BB", "#BDB39D"],
      },
    },
    {
      region: "paving",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [100, 50],
        mortar_cm: 10,
        colors: ["#BAAF97", "#9B9382"],
      },
    },
    {
      region: "dock_joints",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [200, 70],
        mortar_cm: 10,
        colors: ["#A6A394", "#909184"],
      },
    },
    {
      region: "threshold_wear",
      use: "detailing.variation",
      parameters: { seed: 15, amplitude: 9, feature_cm: [10, 4] },
    },
  ],
});
