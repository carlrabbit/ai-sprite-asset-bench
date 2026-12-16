import {
  type EffectInput,
  model,
  type PieceInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const graphite = "#303B3B";
const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });
const _stripe = (
  region: string,
  color: string,
  width_cm: number,
  period_cm: number,
): EffectInput => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "stripes", axis: "u", color, width_cm, period_cm },
});
export const bollard = model({
  key: "bollard",
  pieces: [
    box("foot", [0, 0, 0], [18, 4, 18], graphite),
    box("post_lower", [4, 4, 4], [10, 51, 10], "#DDA34D"),
    box("stripe", [4, 55, 4], [10, 10, 10], graphite),
    box("post_upper", [4, 65, 4], [10, 19, 10], "#DDA34D"),
    box("cap", [3, 84, 3], [12, 4, 12], graphite),
  ],
});
