import {
  defineModel,
  type EffectInput,
  type PieceInput,
  type RegionInput,
  string,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const panel = (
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
const paint = (
  region: string,
  color: string,
  rect_cm: readonly number[],
): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "fill", color, rect_cm },
});
const print = (
  region: string,
  text: string,
  color: string,
  origin_cm: readonly [number, number],
  scale = 1,
): EffectInput => ({
  region,
  use: "detailing.text",
  parameters: { text, color, origin_cm, scale },
});
export const cerealBox = defineModel(
  {
    paper: string({ default: "#E9C07C" }),
    accent: string({ default: "#A84B32" }),
    mark: string({ default: "O" }),
  },
  (p) => ({
    pieces: [box("box", [0, 0, 0], [16, 28, 7], p.paper)],
    regions: [
      panel("front", [0, 0, 7], [16, 28]),
      { ...panel("back", [16, 0, 0], [16, 28]), quarterTurns: [0, 2, 0] },
      {
        id: "top",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 28, 7],
        sizeCm: [16, 7],
        stepCm: 1,
        frame: { up: "+y", front: "+z" },
      },
    ],
    effects: [
      paint("front", p.accent, [0, 0, 16, 6]),
      paint("front", "#F0DFC0", [2, 8, 14, 19]),
      print("front", p.mark, p.accent, [5, 10]),
      paint("front", p.accent, [0, 23, 16, 28]),
      {
        region: "front",
        use: "detailing.pattern",
        parameters: {
          kind: "rows",
          origin_cm: [4, 8],
          rows: [".AAAAAA.", "AA....AA", "A......A"],
          symbols: { A: "#9B7249" },
        },
      },
      paint("back", "#EEE5CE", [2, 4, 14, 24]),
      {
        region: "back",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          color: "#7D745D",
          width_cm: 1,
          period_cm: 3,
          rect_cm: [3, 7, 13, 22],
        },
      },
      paint("top", "#9A8059", [0, 3, 16, 4]),
    ],
  }),
);
