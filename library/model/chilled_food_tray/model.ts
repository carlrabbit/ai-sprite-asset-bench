import {
  defineModel,
  type EffectInput,
  type PieceInput,
  string,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const paint = (
  region: string,
  color: string,
  rect_cm: readonly number[],
): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "fill", color, rect_cm },
});
export const chilledTray = defineModel(
  { contents: string({ default: "#C88176" }) },
  (p) => ({
    pieces: [
      box("tray", [0, 0, 0], [18, 1, 12], "#353D3D"),
      box("contents", [1, 1, 1], [16, 3, 10], p.contents),
      box("front_rim", [0, 1, 11], [18, 3, 1], "#353D3D"),
      box("back_rim", [0, 1, 0], [18, 3, 1], "#353D3D"),
      box("left_rim", [0, 1, 1], [1, 3, 10], "#353D3D"),
      box("right_rim", [17, 1, 1], [1, 3, 10], "#353D3D"),
    ],
    regions: [
      {
        id: "lid_print",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [1, 4, 11],
        sizeCm: [16, 10],
        stepCm: 1,
        frame: { up: "+y", front: "+z" },
      },
    ],
    effects: [
      paint("lid_print", "#E7DFCF", [1, 1, 7, 5]),
      {
        region: "lid_print",
        use: "detailing.pattern",
        parameters: {
          kind: "stripes",
          axis: "u",
          width_cm: 1,
          period_cm: 2,
          color: "#5D5C52",
          rect_cm: [2, 2, 6, 4],
        },
      },
    ],
  }),
);
