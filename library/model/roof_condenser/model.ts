import {
  geometry,
  model,
  type PieceInput,
  type RegionInput,
  slices,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const graphite = "#303B3B";
const metal = "#A6B1B0";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const face = (
  id: string,
  p: Vec3,
  s: readonly [number, number],
): RegionInput => ({
  id,
  kind: "planar_region",
  role: "exterior_surface",
  positionCm: p,
  sizeCm: s,
  stepCm: 1,
});
const fanGrille = geometry({
  key: "fan_grille",
  size: [7, 1, 7],
  cellCm: 10,
  originCm: [-20, -60, -10],
  palette: { D: "#303B3B", M: "#7B8884" },
  operations: [
    slices("y", 0, [
      "..DDD..",
      ".DMDMD.",
      "DMDMDMD",
      "DMMMMMD",
      "DMDMDMD",
      ".DMDMD.",
      "..DDD..",
    ]),
  ],
});
export const condenser = model({
  key: "condenser",
  pieces: [
    ...(
      [
        [5, 5],
        [100, 5],
        [5, 65],
        [100, 65],
      ] as const
    ).map(([x, z], i) => box(`foot_${i}`, [x, 0, z], [15, 8, 15], graphite)),
    box("base", [0, 8, 0], [120, 8, 85], "#76817E"),
    box("case", [4, 16, 4], [112, 40, 77], "#B1BAB4"),
    box("top_edge", [0, 56, 0], [120, 4, 85], "#C4CBC0"),
    box("fan_hub", [50, 70, 40], [10, 5, 10], metal),
    box("service_panel", [94, 18, 81], [20, 35, 3], "#8B9690"),
    box("service_handle", [100, 31, 84], [8, 3, 2], graphite),
    box("pipe_low", [116, 18, 15], [10, 5, 5], "#7A9290"),
    box("pipe_high", [116, 34, 15], [10, 5, 5], "#7A9290"),
  ],
  geometry: [fanGrille],
  regions: [
    face("front_grille", [8, 20, 81], [82, 32]),
    { ...face("left_grille", [4, 20, 4], [77, 32]), quarterTurns: [0, 3, 0] },
    face("service_print", [94, 18, 84], [20, 35]),
  ],
  effects: [
    {
      region: "front_grille",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        width_cm: 2,
        period_cm: 4,
        color: graphite,
      },
    },
    {
      region: "left_grille",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        width_cm: 2,
        period_cm: 4,
        color: graphite,
      },
    },
    {
      region: "service_print",
      use: "detailing.text",
      parameters: { text: "AC", color: graphite, origin_cm: [4, 23], scale: 1 },
    },
  ],
});
// Fan grille occupies y60..70, rests on top edge ending at y60; hub sits at y70.
