import {
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const pine = "#23594B";
const graphite = "#303B3B";
const cream = "#E8DFC8";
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
export const bin = model({
  key: "waste_bin",
  pieces: [
    box("plinth", [4, 0, 4], [37, 5, 37], graphite),
    box("base", [0, 5, 0], [45, 5, 45], pine),
    box("back", [0, 10, 0], [45, 58, 4], pine),
    box("left", [0, 10, 4], [4, 58, 41], pine),
    box("right", [41, 10, 4], [4, 58, 41], pine),
    box("front_lower", [4, 10, 41], [37, 41, 4], pine),
    box("opening_back", [4, 51, 30], [37, 17, 4], graphite),
    box("lid", [0, 68, 0], [45, 5, 45], graphite),
    box("lid_top", [3, 73, 3], [39, 4, 39], metal),
  ],
  regions: [face("front", [4, 10, 45], [37, 41])],
  effects: [
    {
      region: "front",
      use: "detailing.text",
      parameters: { text: "BIN", origin_cm: [10, 22], scale: 1, color: cream },
    },
  ],
});
