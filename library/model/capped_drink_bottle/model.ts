import {
  defineModel,
  type EffectInput,
  geometry,
  type RegionInput,
  slices,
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
const bottleBody = [
  "..BBBB..",
  ".BBBBBB.",
  "BBBBBBBB",
  "BBBBBBBB",
  "BBBBBBBB",
  "BBBBBBBB",
  ".BBBBBB.",
  "..BBBB..",
];
const shoulder = [
  "........",
  "..BBBB..",
  ".BBBBBB.",
  ".BBBBBB.",
  ".BBBBBB.",
  ".BBBBBB.",
  "..BBBB..",
  "........",
];
const neck = [
  "........",
  "........",
  "..BBBB..",
  "..BBBB..",
  "..BBBB..",
  "..BBBB..",
  "........",
  "........",
];
const cap = [
  "........",
  ".CCCCC..",
  ".CCCCC..",
  ".CCCCC..",
  ".CCCCC..",
  ".CCCCC..",
  "........",
  "........",
];
const bottleShape = geometry({
  key: "bottle_shape",
  size: [8, 26, 8],
  cellCm: 1,
  palette: { B: slot("body"), C: slot("cap") },
  operations: [
    slices("y", [0, 16], bottleBody),
    slices("y", [17, 19], shoulder),
    slices("y", [20, 23], neck),
    slices("y", [24, 25], cap),
  ],
});
export const bottle = defineModel(
  {
    body: string({ default: "#536A49" }),
    cap_color: string({ default: "#DCD2B8" }),
    label: string({ default: "#E9DAB5" }),
    accent: string({ default: "#A84633" }),
  },
  (p) => ({
    geometry: [bottleShape],
    materials: { body: p.body, cap: p.cap_color },
    regions: [
      panel("front_label", [2, 3, 8], [4, 12]),
      { ...panel("back_label", [6, 3, 0], [4, 12]), quarterTurns: [0, 2, 0] },
    ],
    effects: [
      paint("front_label", p.label, [0, 0, 4, 12]),
      paint("front_label", p.accent, [0, 2, 4, 5]),
      paint("front_label", "#F3E9CE", [1, 6, 3, 10]),
      paint("back_label", p.label, [0, 0, 4, 12]),
      {
        region: "back_label",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "v",
          color: "#786F5C",
          width_cm: 1,
          period_cm: 2,
          rect_cm: [0, 2, 4, 10],
        },
      },
    ],
  }),
);
