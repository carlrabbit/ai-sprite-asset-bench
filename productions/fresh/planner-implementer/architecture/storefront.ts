import {
  defineModel,
  type EffectInput,
  integer,
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { wall } from "ai-sprite-asset-bench/author/operations";

const cream = "#E8DFC8";
const pine = "#23594B";
const graphite = "#303B3B";
const metal = "#A6B1B0";
const glass = "#64858B";
const darkGlass = "#405D64";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const face = (
  id: string,
  positionCm: Vec3,
  sizeCm: readonly [number, number],
  stepCm: 1 | 10 = 1,
): RegionInput => ({
  id,
  kind: "planar_region",
  role: "exterior_surface",
  positionCm,
  sizeCm,
  stepCm,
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
    colors: ["#A76A50", "#D3BBA0"],
    rect_cm,
  },
});
const stucco = (region: string, seed: number): EffectInput => ({
  region,
  use: "detailing.variation",
  parameters: { seed, amplitude: 5, feature_cm: [20, 20] },
});
const windowDisplay = defineModel(
  {
    width_cm: integer({ default: 300, min: 120, max: 300 }),
    height_cm: integer({ default: 185, min: 100, max: 230 }),
  },
  ({ width_cm: w, height_cm: h }) => {
    const f = 5,
      sill = 8,
      inner = w - 2 * f;
    const pieces: PieceInput[] = [
      box("pane", [f, f, 5], [inner, h - 2 * f, 2], glass),
      box("sill", [-sill, -4, 14], [w + 2 * sill, 4, 12], "#969F98"),
    ];
    const n = Math.ceil(w / 100);
    for (let i = 1; i < n; i++)
      pieces.push(
        box(
          `mullion_${i}`,
          [Math.round((w * i) / n) - 2, f, 7],
          [4, h - 2 * f, 3],
          graphite,
        ),
      );
    // The upper transom separates a light reflective strip from darker lower glazing.
    pieces.push(box("transom", [f, h - 37, 7], [inner, 4, 3], graphite));
    return {
      pieces,
      children: [
        {
          key: "frame",
          use: "model.window.frame",
          parameters: {
            width_cm: w,
            height_cm: h,
            depth_cm: 12,
            frame_cm: f,
            material: graphite,
          },
        },
      ],
      regions: [face("glazing", [f, f, 7], [inner, h - 2 * f])],
      effects: [
        fill("glazing", darkGlass, [0, 0, inner, Math.floor(h * 0.26)]),
        fill("glazing", "#96ADB0", [0, h - 2 * f - 23, inner, h - 2 * f - 7]),
        // Sparse diagonal reflection approximated by individual stepped printed bands, not solid panes on entry.
        ...Array.from({ length: 6 }, (_, i) =>
          fill("glazing", "#79979B", [
            Math.floor(inner * 0.18) + i * 8,
            Math.floor(h * 0.38) + i * 6,
            Math.floor(inner * 0.18) + i * 8 + 9,
            Math.floor(h * 0.38) + i * 6 + 5,
          ]),
        ),
      ],
    };
  },
);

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
    box("door_left", [430, 0, 5], [6, 235, 15], graphite),
    box("door_right", [604, 0, 5], [6, 235, 15], graphite),
    box("door_head", [436, 229, 5], [168, 6, 15], graphite),
    box("track", [345, 235, 20], [350, 8, 19], metal),
    // The parked leaves run outside the display sills and clear the threshold.
    box("left_leaf", [348, 2, 32], [82, 223, 4], darkGlass),
    box("left_leaf_side", [348, 2, 36], [4, 223, 2], graphite),
    box("left_leaf_edge", [426, 2, 36], [4, 223, 2], graphite),
    box("left_leaf_top", [352, 221, 36], [74, 4, 2], graphite),
    box("left_leaf_bottom", [352, 2, 36], [74, 5, 2], graphite),
    box("right_leaf", [610, 2, 32], [82, 223, 4], darkGlass),
    box("right_leaf_side", [610, 2, 36], [4, 223, 2], graphite),
    box("right_leaf_edge", [688, 2, 36], [4, 223, 2], graphite),
    box("right_leaf_top", [614, 221, 36], [74, 4, 2], graphite),
    box("right_leaf_bottom", [614, 2, 36], [74, 5, 2], graphite),
    box("left_handle", [416, 100, 38], [3, 30, 4], metal),
    box("right_handle", [621, 100, 38], [3, 30, 4], metal),
    box("left_hanger", [382, 225, 36], [10, 10, 3], graphite),
    box("right_hanger", [645, 225, 36], [10, 10, 3], graphite),
    box("pilaster_w", [20, 0, 20], [25, 325, 8], "#D4C9AD"),
    box("pilaster_e", [955, 0, 20], [25, 325, 8], "#D4C9AD"),
    box("fascia", [55, 270, 20], [890, 55, 12], pine),
    box("fascia_lower", [55, 265, 20], [890, 5, 16], "#DDA34D"),
    box("fascia_upper", [55, 322, 32], [890, 3, 3], graphite),
    // stepped leaf emblem beside word, 34 x 30 cm silhouette and stem.
    box("leaf_lower", [338, 282, 32], [19, 12, 3], "#DDA34D"),
    box("leaf_mid", [344, 294, 32], [20, 12, 3], "#DDA34D"),
    box("leaf_tip", [356, 306, 32], [8, 6, 3], "#DDA34D"),
    box("leaf_stem", [338, 277, 32], [4, 5, 3], "#DDA34D"),
  ],
  children: [
    {
      key: "west_window",
      use: windowDisplay,
      parameters: { width_cm: 300 },
      positionCm: [65, 70, 6],
    },
    {
      key: "east_window",
      use: windowDisplay,
      parameters: { width_cm: 270 },
      positionCm: [665, 70, 6],
    },
  ],
  regions: [face("fascia_front", [55, 270, 32], [890, 55])],
  effects: [
    brick("front_surface", [0, 0, 1000, 55]),
    stucco("front_surface", 20),
    fill("back_surface", "#C5BDA9", [0, 0, 1000, 15]),
    {
      region: "fascia_front",
      use: "detailing.text",
      parameters: {
        text: "FRESH",
        color: "#F7F1D9",
        origin_cm: [363, 3],
        scale: 7,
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

export const canopy = model({
  key: "canopy",
  pieces: [
    // stepped fabric cross-section; continuous coverage, real projecting silhouette.
    box("upper_course", [0, 25, 0], [335, 4, 25], cream),
    box("middle_course", [0, 17, 25], [335, 4, 25], cream),
    box("lower_course", [0, 9, 50], [335, 4, 25], cream),
    box("rise_a", [0, 21, 24], [335, 4, 2], cream),
    box("rise_b", [0, 13, 49], [335, 4, 2], cream),
    box("valance", [0, 0, 73], [335, 9, 2], cream),
    box("bracket_left", [10, -20, -4], [4, 20, 9], graphite),
    box("bracket_right", [294, -20, -4], [4, 20, 9], graphite),
    box("arm_left", [10, 0, 0], [4, 4, 75], graphite),
    box("arm_right", [294, 0, 0], [4, 4, 75], graphite),
  ],
  regions: [
    ...(
      [
        ["upper", [0, 29, 25]],
        ["mid", [0, 21, 50]],
        ["lower", [0, 13, 75]],
      ] as const
    ).map(([id, p]) => ({
      id,
      kind: "planar_region" as const,
      role: "exterior_surface",
      positionCm: p,
      sizeCm: [335, 25] as const,
      stepCm: 1 as const,
      frame: { up: "+y" as const, front: "+z" as const },
    })),
    face("valance", [0, 0, 75], [335, 9]),
    face("rise_a", [0, 21, 26], [335, 4]),
    face("rise_b", [0, 13, 51], [335, 4]),
  ],
  effects: ["upper", "mid", "lower", "valance", "rise_a", "rise_b"].map(
    (region) => ({
      region,
      use: "detailing.pattern",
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
// At composition y236 the awning reaches y265, just below the fascia.
