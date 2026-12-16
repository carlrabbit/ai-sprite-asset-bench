// FRESH shell: ground and site, storefront with glazing and sliding entry, canopy, side walls,
// service details, stockroom partitions and the roof with ceiling luminaires and skylight.
// Production-local: the branding, plan and materials belong to this shop.
import {
  type ChildInput,
  type EffectInput,
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { wall } from "ai-sprite-asset-bench/author/operations";

const cream = "#E8DFC8";
const pine = "#23594B";
const graphite = "#303B3B";
const glass = "#64858B";
const darkGlass = "#405D64";
const metal = "#A6B1B0";
const ochre = "#DDA34D";
const terracotta = "#A76A50";

const b = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const face = (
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
const fill = (
  region: string,
  color: string,
  rect_cm: readonly number[],
): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "fill", color, rect_cm },
});
const brick = (region: string, rect_cm: readonly number[]): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: {
    kind: "brick",
    brick_cm: [20, 10],
    mortar_cm: 1,
    colors: [terracotta, "#D3BBA0"],
    rect_cm,
  },
});
const stucco = (region: string, seed: number): EffectInput => ({
  region,
  use: "detailing.variation",
  parameters: { seed, amplitude: 5, feature_cm: [20, 20] },
});

// ---- Site and ground -------------------------------------------------------------------------

/** Slab, finish, pavement, curb and rear apron. Floor top stays at Y = 0. */
export const ground = model({
  key: "ground",
  pieces: [
    b("slab", [0, -20, 0], [1000, 10, 800], "#8B8981"),
    b("finish", [0, -10, 0], [1000, 10, 800], "#D6CDB8"),
    b("front_walk", [0, -10, 800], [1000, 10, 200], "#B6B1A2"),
    b("east_walk", [1000, -10, 0], [150, 10, 1000], "#AAA99E"),
    b("rear_apron", [0, -10, -130], [1150, 10, 130], "#999D98"),
    b("curb_w", [0, -10, 1000], [410, 20, 10], "#9A9B91"),
    b("curb_e", [630, -10, 1000], [370, 20, 10], "#9A9B91"),
  ],
  regions: [
    {
      id: "sales_floor",
      kind: "planar_region",
      role: "interior_surface",
      positionCm: [20, 0, 780],
      sizeCm: [960, 760],
      stepCm: 10,
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "stock_floor",
      kind: "planar_region",
      role: "interior_surface",
      positionCm: [650, 0, 250],
      sizeCm: [330, 230],
      stepCm: 10,
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "paving",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 0, 1000],
      sizeCm: [1000, 200],
      stepCm: 1,
      frame: { up: "+y", front: "+z" },
    },
  ],
  effects: [
    {
      region: "sales_floor",
      use: "detailing.pattern",
      parameters: {
        kind: "checker",
        tile_cm: [40, 40],
        colors: ["#D6CDB8", "#BFC2B8"],
      },
    },
    fill("stock_floor", "#9A9B94", [0, 0, 330, 230]),
    {
      region: "paving",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        period_cm: 50,
        width_cm: 1,
        color: "#929187",
      },
    },
    {
      region: "paving",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        period_cm: 50,
        width_cm: 1,
        color: "#929187",
      },
    },
    {
      region: "paving",
      use: "detailing.variation",
      parameters: { seed: 16, amplitude: 6, feature_cm: [10, 10] },
    },
    {
      region: "paving",
      use: "detailing.wear",
      parameters: {
        seed: 17,
        intensity: 0.35,
        centers_cm: [
          [520, 95, 55],
          [165, 120, 40],
        ],
        darken: 15,
      },
    },
  ],
});

// ---- Storefront -------------------------------------------------------------------------------

/** Display window with a library frame, glazing, mullions at about 100 cm, and a sill. */
export const windowDisplayDef = (width: number, height: number) => {
  const f = 5;
  const sill = 8;
  const inner = width - 2 * f;
  const n = Math.ceil(width / 100);
  const pieces: PieceInput[] = [
    b("pane", [f, f, 5], [inner, height - 2 * f, 2], glass),
    b("sill", [-sill, -4, 14], [width + 2 * sill, 4, 12], "#969F98"),
    b("transom", [f, height - 37, 7], [inner, 4, 3], graphite),
  ];
  for (let i = 1; i < n; i++)
    pieces.push(
      b(
        `mullion_${i}`,
        [Math.round((width * i) / n) - 2, f, 7],
        [4, height - 2 * f, 3],
        graphite,
      ),
    );
  return model({
    key: `display_${width}`,
    pieces,
    children: [
      {
        key: "frame",
        use: "model.window.frame",
        parameters: {
          width_cm: width,
          height_cm: height,
          depth_cm: 12,
          frame_cm: f,
          material: graphite,
        },
      },
    ],
    regions: [face("glazing", [f, f, 7], [inner, height - 2 * f])],
    effects: [
      fill("glazing", darkGlass, [0, 0, inner, Math.floor(height * 0.26)]),
      fill("glazing", "#96ADB0", [
        0,
        height - 2 * f - 23,
        inner,
        height - 2 * f - 7,
      ]),
      ...Array.from({ length: 6 }, (_, i) =>
        fill("glazing", "#79979B", [
          Math.floor(inner * 0.18) + i * 8,
          Math.floor(height * 0.38) + i * 6,
          Math.floor(inner * 0.18) + i * 8 + 9,
          Math.floor(height * 0.38) + i * 6 + 5,
        ]),
      ),
    ],
  });
};

export const storefront = model({
  key: "storefront",
  built: wall({
    width_cm: 1000,
    height_cm: 325,
    thickness_cm: 20,
    material: cream,
    openings: [
      { id: "west", min_cm: [65, 70], size_cm: [300, 185] },
      { id: "entry", min_cm: [430, 0], size_cm: [180, 235] },
      { id: "east", min_cm: [665, 70], size_cm: [270, 185] },
    ],
  }),
  pieces: [
    b("door_left", [430, 0, 5], [6, 235, 16], graphite),
    b("door_right", [604, 0, 5], [6, 235, 16], graphite),
    b("door_head", [436, 229, 5], [168, 6, 16], graphite),
    b("track", [345, 235, 20], [350, 8, 8], metal),
    // Sliding leaves parked fully outside the clear entry x436..604.
    b("left_leaf", [348, 2, 23], [82, 223, 4], darkGlass),
    b("left_leaf_side", [348, 2, 27], [4, 223, 2], graphite),
    b("left_leaf_edge", [426, 2, 27], [4, 223, 2], graphite),
    b("left_leaf_top", [352, 221, 27], [74, 4, 2], graphite),
    b("left_leaf_bottom", [352, 2, 27], [74, 5, 2], graphite),
    b("right_leaf", [610, 2, 23], [82, 223, 4], darkGlass),
    b("right_leaf_side", [610, 2, 27], [4, 223, 2], graphite),
    b("right_leaf_edge", [688, 2, 27], [4, 223, 2], graphite),
    b("right_leaf_top", [614, 221, 27], [74, 4, 2], graphite),
    b("right_leaf_bottom", [614, 2, 27], [74, 5, 2], graphite),
    b("left_handle", [416, 100, 29], [3, 30, 4], metal),
    b("right_handle", [621, 100, 29], [3, 30, 4], metal),
    b("pilaster_w", [20, 0, 20], [25, 325, 8], "#D4C9AD"),
    b("pilaster_e", [955, 0, 20], [25, 325, 8], "#D4C9AD"),
    b("fascia", [55, 270, 20], [890, 55, 12], pine),
    b("fascia_lower", [55, 265, 20], [890, 5, 16], ochre),
    b("fascia_upper", [55, 322, 32], [890, 3, 3], graphite),
    // Leaf emblem left of the word: two stepped leaves on a stem.
    b("leaf_lower", [338, 282, 32], [19, 12, 3], ochre),
    b("leaf_mid", [344, 294, 32], [20, 12, 3], ochre),
    b("leaf_tip", [356, 306, 32], [8, 6, 3], ochre),
    b("leaf_stem", [338, 277, 32], [4, 5, 3], ochre),
  ],
  children: [
    {
      key: "west_window",
      use: windowDisplayDef(300, 185),
      positionCm: [65, 70, 6],
    },
    {
      key: "east_window",
      use: windowDisplayDef(270, 185),
      positionCm: [665, 70, 6],
    },
  ],
  regions: [face("fascia_front", [55, 270, 32], [890, 55])],
  effects: [
    brick("front_surface", [0, 0, 1000, 55]),
    stucco("front_surface", 20),
    // Interior department sign above the produce window line: pine panel, cream lettering (back U = 1000 - X).
    fill("back_surface", pine, [520, 258, 670, 292]),
    {
      region: "back_surface",
      use: "detailing.text",
      parameters: {
        text: "PRODUCE",
        color: cream,
        origin_cm: [526, 262],
        scale: 3,
      },
    },
    {
      region: "fascia_front",
      use: "detailing.text",
      parameters: {
        text: "FRESH",
        color: "#F7F1D9",
        origin_cm: [350, 6],
        scale: 6,
      },
    },
    {
      region: "fascia_front",
      use: "detailing.text",
      parameters: {
        text: "MARKET",
        color: "#D9E5D9",
        origin_cm: [590, 15],
        scale: 3,
      },
    },
  ],
});

/** Striped canopy over the produce window: stepped fabric courses with a valance and brackets. */
export const canopy = model({
  key: "canopy",
  pieces: [
    b("upper_course", [0, 25, 0], [335, 4, 25], cream),
    b("middle_course", [0, 17, 25], [335, 4, 25], cream),
    b("lower_course", [0, 9, 50], [335, 4, 25], cream),
    b("rise_a", [0, 21, 24], [335, 4, 2], cream),
    b("rise_b", [0, 13, 49], [335, 4, 2], cream),
    b("valance", [0, 0, 73], [335, 9, 2], cream),
    // Mounting plates run back to the storefront face (local Z -4 is world Z 800), so the canopy is fixed to the wall.
    b("bracket_left", [10, -20, -4], [4, 20, 9], graphite),
    b("bracket_right", [321, -20, -4], [4, 20, 9], graphite),
    // Rear fabric rail: carries the canopy's top course back onto the wall.
    b("fabric_rail", [0, 25, -4], [335, 4, 5], graphite),
    b("arm_left", [10, 0, 0], [4, 4, 75], graphite),
    b("arm_right", [321, 0, 0], [4, 4, 75], graphite),
  ],
  regions: [
    {
      id: "upper",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 29, 25],
      sizeCm: [335, 25],
      stepCm: 1,
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "mid",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 21, 50],
      sizeCm: [335, 25],
      stepCm: 1,
      frame: { up: "+y", front: "+z" },
    },
    {
      id: "lower",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 13, 75],
      sizeCm: [335, 25],
      stepCm: 1,
      frame: { up: "+y", front: "+z" },
    },
    face("valance", [0, 0, 75], [335, 9]),
    face("rise_a", [0, 21, 26], [335, 4]),
    face("rise_b", [0, 13, 51], [335, 4]),
  ],
  effects: ["upper", "mid", "lower", "valance", "rise_a", "rise_b"].map(
    (region) => ({
      region,
      use: "detailing.pattern" as const,
      parameters: {
        kind: "stripes",
        axis: "u",
        width_cm: 30,
        period_cm: 60,
        color: pine,
      },
    }),
  ),
});

// ---- Side and rear walls -----------------------------------------------------------------------

/**
 * Clerestory window, set in its wall opening: a library window frame (5 cm, graphite) with a muted blue-grey
 * pane recessed about 4 cm from the outer face, one central mullion and a sill that projects 4 cm.
 * Local origin is the bottom-left of the opening; the frame sits in the wall thickness, outward at +Z.
 */
const clerestory = (width: number, height: number) =>
  model({
    key: `clerestory_${width}x${height}`,
    pieces: [
      b("pane", [5, 5, 14], [width - 10, height - 10, 2], "#7E9BA2"),
      b(
        "mullion",
        [Math.round(width / 2) - 2, 5, 13],
        [4, height - 10, 5],
        graphite,
      ),
      b("sill", [-4, -3, 17], [width + 8, 3, 7], "#969F98"),
    ],
    children: [
      {
        key: "frame",
        use: "model.window.frame",
        parameters: {
          width_cm: width,
          height_cm: height,
          frame_cm: 5,
          depth_cm: 10,
          material: graphite,
        },
        positionCm: [0, 0, 10],
      },
    ],
  });
const clerestory120 = clerestory(120, 55);
/** Clerestory openings are 120 x 55 cm with their sill at Y = 235. */
const CLERESTORY_Y = 235;

/**
 * Side or rear wall. `windows` are clerestory openings (local U of each), `effects` are appearance on the
 * wall's surfaces; the interior back surface reads with U running from the wall's far end (wall X = W - U).
 */
const sideWall = (
  width: number,
  openings: readonly object[],
  seed: number,
  windows: readonly number[] = [],
  effects: readonly EffectInput[] = [],
) =>
  model({
    key: `wall_${seed}`,
    built: wall({
      width_cm: width,
      height_cm: 325,
      thickness_cm: 20,
      material: cream,
      openings: [
        ...openings,
        ...windows.map((u, i) => ({
          id: `clerestory_${i}`,
          min_cm: [u, CLERESTORY_Y],
          size_cm: [120, 55],
        })),
      ],
    }),
    children: windows.map(
      (u, i): ChildInput => ({
        key: `clerestory_${i}`,
        use: clerestory120,
        positionCm: [u, CLERESTORY_Y, 0],
      }),
    ),
    effects: [
      brick("front_surface", [0, 0, width, 55]),
      stucco("front_surface", seed),
      ...effects,
    ],
  });

/** Interior trim band at Y 210 to 215, pine, on the back surface; it stops short of any opening it would cross. */
const trimBand = (
  segments: readonly (readonly [number, number])[],
  width: number,
) =>
  segments.map(
    ([x0, x1]): EffectInput =>
      fill("back_surface", pine, [width - x1, 210, width - x0, 215]),
  );
/** Department sign: a pine panel with cream lettering, drawn on the interior back surface. */
const deptSign = (
  width: number,
  text: string,
  xFrom: number,
  xTo: number,
  y0: number,
  y1: number,
  scale: number,
): EffectInput[] => [
  fill("back_surface", pine, [width - xTo, y0, width - xFrom, y1]),
  {
    region: "back_surface",
    use: "detailing.text",
    parameters: {
      text,
      color: cream,
      origin_cm: [width - xTo + 6, y0 + 4],
      scale,
    },
  },
];

export const rearWall = sideWall(
  1000,
  [{ id: "delivery", min_cm: [100, 0], size_cm: [160, 240] }],
  21,
  [],
  [
    ...trimBand(
      [
        [0, 100],
        [260, 1000],
      ],
      1000,
    ),
    ...deptSign(1000, "CHILLED", 600, 760, 258, 292, 3),
    // Front (outer) face: small DELIVERY sign above the service door, clear of the rear lamp.
    fill("front_surface", pine, [120, 276, 240, 296]),
    {
      region: "front_surface",
      use: "detailing.text",
      parameters: {
        text: "DELIVERY",
        color: cream,
        origin_cm: [124, 280],
        scale: 2,
      },
    },
  ],
);
export const westWall = sideWall(
  760,
  [],
  22,
  [130, 430],
  [
    ...trimBand([[0, 760]], 760),
    ...deptSign(760, "PANTRY", 262, 412, 258, 292, 3),
  ],
);
export const eastWall = sideWall(
  760,
  [{ id: "louvre", min_cm: [600, 200], size_cm: [80, 60] }],
  23,
  [180, 390],
  [
    // The band stops at the louvre (local U 600 to 680).
    ...trimBand(
      [
        [0, 600],
        [680, 760],
      ],
      760,
    ),
    ...deptSign(760, "STOCK", 520, 640, 296, 320, 2),
  ],
);

/**
 * Rear service door, louvre, lamps and pipe. Two leaves open outward at the jambs, 90 degrees to the wall:
 * each leaf is 75 cm deep, hinged at its wall-side edge by blocks at Y 25, 115 and 205, and leaves the 150 cm
 * threshold (X 745 to 895) clear. Handles sit near the free ends on the inward faces.
 */
export const serviceDetails = model({
  key: "service_details",
  pieces: [
    b("jamb_left", [740, 0, -2], [5, 240, 22], graphite),
    b("jamb_right", [895, 0, -2], [5, 240, 22], graphite),
    b("head", [745, 235, -2], [150, 5, 22], graphite),
    b("door_leaf_left", [740, 0, -75], [5, 235, 75], "#70807B"),
    b("door_leaf_right", [895, 0, -75], [5, 235, 75], "#70807B"),
    b("door_edge_left", [740, 0, -77], [5, 235, 2], graphite),
    b("door_edge_right", [895, 0, -77], [5, 235, 2], graphite),
    b("door_rail_left", [740, 233, -75], [5, 2, 75], graphite),
    b("door_rail_right", [895, 233, -75], [5, 2, 75], graphite),
    ...[25, 115, 205].flatMap((y) => [
      b(`hinge_left_${y}`, [735, y, -5], [5, 12, 6], metal),
      b(`hinge_right_${y}`, [900, y, -5], [5, 12, 6], metal),
    ]),
    b("handle_left", [745, 100, -67], [2, 30, 4], metal),
    b("handle_right", [893, 100, -67], [2, 30, 4], metal),
    b("louvre_back", [980, 200, 100], [5, 60, 80], graphite),
    ...Array.from({ length: 8 }, (_, i) =>
      b(`louvre_slat_${i}`, [985, 202 + 7 * i, 102], [15, 3, 76], metal),
    ),
    b("louvre_left", [995, 200, 100], [5, 60, 3], graphite),
    b("louvre_right", [995, 200, 177], [5, 60, 3], graphite),
    b("louvre_top", [995, 257, 103], [5, 3, 74], graphite),
    b("louvre_bottom", [995, 200, 103], [5, 3, 74], graphite),
    b("pipe", [966, 10, 810], [8, 315, 8], "#788581"),
    b("pipe_shoe", [966, 0, 810], [8, 10, 20], "#788581"),
    ...[60, 160, 260].map((y) =>
      b(`pipe_collar_${y}`, [964, y, 808], [12, 4, 12], graphite),
    ),
    b("front_lamp_mount", [630, 242, 800], [22, 20, 5], graphite),
    b("front_lamp_hood", [630, 253, 805], [22, 5, 14], graphite),
    b("front_lamp_diffuser", [634, 243, 805], [14, 10, 10], "#F2E3B6"),
    // Lamp backing plate on the wall (Z -4 to 0); the housing mounts on the plate's outer face (Z -12 to -4).
    b("lamp_plate", [798, 240, -4], [40, 30, 4], graphite),
    b("rear_lamp", [810, 250, -12], [24, 12, 8], "#F2E3B6"),
  ],
});

/** Stockroom partitions with a 110 cm open passage and head. */
export const stockPartitions = model({
  key: "stock_partitions",
  pieces: [
    b("west_partition", [630, 0, 20], [20, 325, 245], cream),
    b("front_left", [650, 0, 250], [100, 325, 15], cream),
    b("front_right", [860, 0, 250], [120, 325, 15], cream),
    b("head", [750, 220, 250], [110, 105, 15], cream),
    b("jamb_l", [750, 0, 250], [3, 220, 15], graphite),
    b("jamb_r", [857, 0, 250], [3, 220, 15], graphite),
  ],
});

// ---- Roof ----------------------------------------------------------------------------------------

/**
 * Roof deck with parapet and coping, inset membrane seam pattern, skylight curb and glazing, and four
 * ceiling luminaires. The partition is independent of the rooftop equipment.
 */
export const roof = model({
  key: "roof",
  pieces: [
    b("deck_w", [0, 325, 0], [360, 20, 800], "#535A59"),
    b("deck_e", [480, 325, 0], [520, 20, 800], "#535A59"),
    b("deck_n", [360, 325, 0], [120, 20, 390], "#535A59"),
    b("deck_s", [360, 325, 570], [120, 20, 230], "#535A59"),
    b("parapet_front", [0, 345, 785], [1000, 45, 15], cream),
    b("parapet_back", [0, 345, 0], [1000, 45, 15], cream),
    b("parapet_west", [0, 345, 15], [15, 45, 770], cream),
    b("parapet_east", [985, 345, 15], [15, 45, 770], cream),
    b("coping_front", [-3, 390, 782], [1006, 5, 21], "#828D8A"),
    b("coping_back", [-3, 390, -3], [1006, 5, 21], "#828D8A"),
    b("coping_west", [-3, 390, 18], [21, 5, 764], "#828D8A"),
    b("coping_east", [982, 390, 18], [21, 5, 764], "#828D8A"),
    b("curb_w", [360, 325, 390], [10, 35, 180], graphite),
    b("curb_e", [470, 325, 390], [10, 35, 180], graphite),
    b("curb_n", [370, 325, 390], [100, 35, 10], graphite),
    b("curb_s", [370, 325, 560], [100, 35, 10], graphite),
    b("sky_frame_w", [365, 360, 395], [6, 8, 170], metal),
    b("sky_frame_e", [469, 360, 395], [6, 8, 170], metal),
    b("sky_frame_n", [371, 360, 395], [98, 8, 6], metal),
    b("sky_frame_s", [371, 360, 559], [98, 8, 6], metal),
    b("skylight_glazing", [370, 368, 400], [100, 5, 160], glass),
    b("skylight_bar", [417, 373, 401], [5, 3, 158], graphite),
    ...(
      [
        [200, 200],
        [550, 200],
        [200, 560],
        [550, 560],
      ] as const
    ).flatMap(([x, z], i) => [
      b(`light_housing_${i}`, [x, 317, z], [100, 8, 25], graphite),
      b(`light_diffuser_${i}`, [x + 4, 314, z + 3], [92, 3, 19], "#F5EDD1"),
    ]),
  ],
  regions: [
    {
      id: "membrane",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [15, 345, 785],
      sizeCm: [970, 770],
      stepCm: 10,
      frame: { up: "+y", front: "+z" },
    },
  ],
  effects: [
    {
      region: "membrane",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        width_cm: 10,
        period_cm: 100,
        color: "#606765",
      },
    },
    {
      region: "membrane",
      use: "detailing.variation",
      parameters: { seed: 25, amplitude: 4, feature_cm: [40, 40] },
    },
  ],
});

/** The shell children, placed on the site. */
export const shellChildren: ChildInput[] = [
  { key: "storefront", use: storefront, positionCm: [0, 0, 780] },
  {
    key: "rear",
    use: rearWall,
    positionCm: [1000, 0, 20],
    orientation: { up: "+y", front: "-z" },
  },
  {
    key: "west",
    use: westWall,
    positionCm: [20, 0, 20],
    orientation: { up: "+y", front: "-x" },
  },
  {
    key: "east",
    use: eastWall,
    positionCm: [980, 0, 780],
    orientation: { up: "+y", front: "+x" },
  },
  { key: "stock_partitions", use: stockPartitions },
  { key: "service_details", use: serviceDetails },
  { key: "canopy", use: canopy, positionCm: [45, 236, 804] },
];
