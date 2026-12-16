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
export const stockBox = defineModel(
  {
    paper: string({ default: "#AC8B61" }),
    mark: string({ default: "F" }),
  },
  (p) => ({
    pieces: [box("cardboard", [0, 0, 0], [40, 30, 30], p.paper)],
    regions: [
      panel("front", [0, 0, 30], [40, 30]),
      {
        id: "top",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 30, 30],
        sizeCm: [40, 30],
        stepCm: 1,
        frame: { up: "+y", front: "+z" },
      },
    ],
    effects: [
      paint("front", "#E7DFCD", [4, 13, 17, 23]),
      print("front", p.mark, "#575446", [8, 14]),
      paint("top", "#C0A079", [18, 0, 22, 30]),
      {
        region: "top",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          width_cm: 1,
          period_cm: 15,
          color: "#927450",
        },
      },
    ],
  }),
);
