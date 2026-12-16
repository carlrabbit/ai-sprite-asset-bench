import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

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
  sizeCm,
  stepCm: 1,
});

/**
 * Rooftop condenser, 120x85x75 cm: raised feet, dark base, stepped casing with grille panels and a
 * service panel. The fan is a ring-and-spoke grille with a raised hub (real geometry above the top edge).
 */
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
    ).map(([x, z], i) => b(`foot_${i}`, [x, 0, z], [15, 8, 15], "#303B3B")),
    b("base", [0, 8, 0], [120, 8, 85], "#76817E"),
    b("case", [4, 16, 4], [112, 40, 77], "#B1BAB4"),
    b("top_edge", [0, 56, 0], [120, 4, 85], "#C4CBC0"),
    // Ring-and-spoke fan grille, 70 x 70 cm, sitting on the top edge.
    b("fan_ring_n", [25, 60, 8], [70, 4, 6], "#303B3B"),
    b("fan_ring_s", [25, 60, 72], [70, 4, 6], "#303B3B"),
    b("fan_ring_w", [25, 60, 8], [6, 4, 70], "#303B3B"),
    b("fan_ring_e", [89, 60, 8], [6, 4, 70], "#303B3B"),
    b("fan_spoke_x", [31, 60, 40], [58, 4, 4], "#7B8884"),
    b("fan_spoke_z", [58, 60, 14], [4, 4, 58], "#7B8884"),
    b("fan_hub", [50, 62, 40], [10, 8, 10], "#A6B1B0"),
    b("service_panel", [94, 18, 81], [20, 35, 3], "#8B9690"),
    b("service_handle", [100, 31, 84], [8, 3, 2], "#303B3B"),
    b("pipe_low", [116, 18, 15], [10, 5, 5], "#7A9290"),
    b("pipe_high", [116, 34, 15], [10, 5, 5], "#7A9290"),
  ],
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
        color: "#303B3B",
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
        color: "#303B3B",
      },
    },
    {
      region: "service_print",
      use: "detailing.text",
      parameters: {
        text: "AC",
        color: "#303B3B",
        origin_cm: [4, 23],
        scale: 1,
      },
    },
  ],
});
