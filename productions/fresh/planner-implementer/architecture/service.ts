import {
  type EffectInput,
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { wall } from "ai-sprite-asset-bench/author/operations";

const cream = "#E8DFC8";
const graphite = "#303B3B";
const metal = "#A6B1B0";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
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
const wallStripe = (
  region: string,
  color: string,
  rect_cm: readonly number[],
): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "fill", color, rect_cm },
});

const sideWall = (
  width: number,
  openings: readonly object[],
  seed: number,
  belt?: readonly [number, number],
) =>
  model({
    key: `wall_${seed}`,
    built: wall({
      width_cm: width,
      height_cm: 325,
      thickness_cm: 20,
      material: cream,
      openings,
    }),
    effects: [
      brick("front_surface", [0, 0, width, 55]),
      stucco("front_surface", seed),
      wallStripe("back_surface", "#C5BDA9", [0, 0, width, 15]),
      ...(belt
        ? [wallStripe("front_surface", "#23594B", [belt[0], 275, belt[1], 290])]
        : []),
    ],
  });
export const rearWall = sideWall(
  1000,
  [{ id: "delivery", min_cm: [100, 0], size_cm: [160, 240] }],
  21,
); // faces -Z, origin X=1000
export const westWall = sideWall(760, [], 22, [190, 700]); // faces -X, origin Z=20
export const eastWall = sideWall(
  760,
  [{ id: "louvre", min_cm: [600, 200], size_cm: [80, 60] }],
  23,
  [60, 570],
); // faces +X, origin Z=780

export const serviceDetails = model({
  key: "service_details",
  pieces: [
    // Overhead rail supports the parked door along the solid rear wall.
    box("jamb_left", [740, 0, -2], [5, 240, 22], graphite),
    box("jamb_right", [895, 0, -2], [5, 240, 22], graphite),
    box("head", [745, 235, -2], [150, 5, 22], graphite),
    box("door_rail", [578, 240, -12], [325, 7, 12], graphite),
    box("parked_door", [585, 1, -9], [150, 234, 5], "#70807B"),
    box("hanger_left", [603, 235, -9], [9, 5, 5], metal),
    box("hanger_right", [708, 235, -9], [9, 5, 5], metal),
    box("door_handle", [719, 100, -13], [4, 25, 4], metal),
    box("louvre_back", [980, 200, 100], [5, 60, 80], graphite),
    ...Array.from({ length: 8 }, (_, i) =>
      box(`louvre_slat_${i}`, [985, 202 + 7 * i, 102], [15, 3, 76], metal),
    ),
    box("louvre_left", [995, 200, 100], [5, 60, 3], graphite),
    box("louvre_right", [995, 200, 177], [5, 60, 3], graphite),
    box("louvre_top", [995, 257, 103], [5, 3, 74], graphite),
    box("louvre_bottom", [995, 200, 103], [5, 3, 74], graphite),
    box("pipe", [966, 10, 810], [8, 315, 8], "#788581"),
    box("pipe_shoe", [966, 0, 810], [8, 10, 20], "#788581"),
    ...[60, 160, 260].map((y) =>
      box(`pipe_collar_${y}`, [964, y, 808], [12, 4, 12], graphite),
    ),
    box("front_lamp_mount", [630, 243, 800], [22, 19, 5], graphite),
    box("front_lamp_hood", [630, 253, 805], [22, 5, 14], graphite),
    box("front_lamp_diffuser", [634, 243, 805], [14, 10, 10], "#F2E3B6"),
    box("rear_lamp", [810, 250, -12], [24, 12, 12], "#F2E3B6"),
  ],
});
export const stockPartitions = model({
  key: "stock_partitions",
  pieces: [
    box("west_partition", [630, 0, 20], [20, 325, 245], cream),
    box("front_left", [650, 0, 250], [100, 325, 15], cream),
    box("front_right", [860, 0, 250], [120, 325, 15], cream),
    box("head", [750, 220, 250], [110, 105, 15], cream),
    box("jamb_l", [750, 0, 250], [3, 220, 15], graphite),
    box("jamb_r", [857, 0, 250], [3, 220, 15], graphite),
  ],
});
