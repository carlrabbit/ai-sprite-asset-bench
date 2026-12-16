import {
  defineModel,
  type EffectInput,
  fill,
  geometry,
  type RegionInput,
  slot,
  string,
  type Vec3,
} from "ai-sprite-asset-bench/author";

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
const cartonShape = geometry({
  key: "carton_shape",
  size: [8, 22, 8],
  cellCm: 1,
  palette: { B: slot("body"), F: slot("fold") },
  operations: [
    fill(slot("body"), { from: [0, 0, 0], to: [7, 16, 7] }),
    fill(slot("body"), { from: [1, 17, 0], to: [6, 17, 7] }),
    fill(slot("body"), { from: [2, 18, 0], to: [5, 18, 7] }),
    fill(slot("body"), { from: [3, 19, 0], to: [4, 19, 7] }),
    fill(slot("fold"), { from: [3, 20, 0], to: [4, 21, 7] }),
  ],
});
export const carton = defineModel(
  {
    paper: string({ default: "#F1E9CD" }),
    accent: string({ default: "#638DAD" }),
    mark: string({ default: "M" }),
  },
  (p) => ({
    materials: { body: p.paper, fold: "#DFD6BD" },
    geometry: [cartonShape],
    regions: [
      panel("front", [0, 0, 8], [8, 17]),
      { ...panel("side", [8, 0, 8], [8, 17]), quarterTurns: [0, 1, 0] },
    ],
    effects: [
      paint("front", p.accent, [0, 0, 8, 5]),
      paint("front", p.accent, [0, 14, 8, 17]),
      print("front", p.mark, p.accent, [1, 6]),
      paint("side", p.accent, [0, 0, 8, 4]),
      {
        region: "side",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          width_cm: 1,
          period_cm: 2,
          rect_cm: [1, 6, 7, 13],
          color: "#8E8876",
        },
      },
    ],
  }),
);
