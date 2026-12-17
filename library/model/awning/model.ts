import {
  defineModel,
  type EffectInput,
  integer,
  type RegionInput,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

/**
 * Wall side at z = 0, projecting toward +Z, hanging from y = `rise_cm` down to y = 0 at the front
 * edge of the canopy; the valance hangs 14 cm below. Stripes are print and line up across steps.
 */
export const stripedAwning = defineModel(
  {
    width_cm: integer({ default: 300, min: 60, max: 600 }),
    projection_cm: integer({ default: 70, min: 30, max: 150 }),
    rise_cm: integer({ default: 28, min: 7, max: 80 }),
    stripe_cm: integer({ default: 20, min: 5, max: 60 }),
    color: string({ default: "#2F6B4A" }),
    stripe_color: string({ default: "#F1E9D2" }),
  },
  (p) => {
    const W = p.width_cm;
    const steps = 7;
    const run = Math.floor(p.projection_cm / steps);
    const drop = Math.floor(p.rise_cm / steps);
    const regions: RegionInput[] = [];
    const effects: EffectInput[] = [];
    const stripes = (region: string): EffectInput => ({
      region,
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        width_cm: p.stripe_cm,
        period_cm: 2 * p.stripe_cm,
        color: p.stripe_color,
      },
    });
    const pieces = Array.from({ length: steps }, (_, i) => {
      const min = [0, (steps - 1 - i) * drop, i * run] as const;
      const size = [W, 4, run] as const;
      regions.push(faceRegion(`top_${i}`, "top", min, size));
      effects.push(stripes(`top_${i}`));
      return { key: `step_${i}`, minCm: min, sizeCm: size, material: p.color };
    });
    const z = steps * run;
    const tabs = Math.ceil(W / p.stripe_cm);
    regions.push(faceRegion("valance", "front", [0, -10, z - 2], [W, 14, 2]));
    effects.push(stripes("valance"), paint("valance", p.color, [0, 12, W, 14]));
    return {
      pieces: [
        ...pieces,
        {
          key: "valance",
          minCm: [0, -10, z - 2],
          sizeCm: [W, 14, 2],
          material: p.color,
        },
        ...Array.from({ length: tabs }, (_, k) => ({
          key: `tab_${k}`,
          minCm: [k * p.stripe_cm + 3, -14, z - 2] as const,
          sizeCm: [
            Math.min(p.stripe_cm - 6, W - k * p.stripe_cm - 3),
            4,
            2,
          ] as const,
          material: k % 2 === 0 ? p.stripe_color : p.color,
        })).filter((t) => t.sizeCm[0] > 0),
      ],
      regions,
      effects,
    };
  },
);
