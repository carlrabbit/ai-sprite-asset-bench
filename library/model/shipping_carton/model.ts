import {
  defineModel,
  integer,
  seed,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

export const shippingCarton = defineModel(
  {
    width_cm: integer({ default: 40, min: 12, max: 120 }),
    height_cm: integer({ default: 30, min: 12, max: 120 }),
    depth_cm: integer({ default: 30, min: 12, max: 120 }),
    card_color: string({ default: "#B48A57" }),
    tape_color: string({ default: "#D8C39A" }),
    label_color: string({ default: "#EDE8DC" }),
    grain_seed: seed({ default: 11 }),
  },
  (p) => {
    const w = p.width_cm;
    const h = p.height_cm;
    const d = p.depth_cm;
    const mid = Math.floor(w / 2);
    return {
      pieces: [{ key: "body", sizeCm: [w, h, d], material: p.card_color }],
      regions: [
        faceRegion("lid", "top", [0, 0, 0], [w, h, d]),
        faceRegion("front", "front", [0, 0, 0], [w, h, d]),
      ],
      effects: [
        {
          region: "front",
          use: "detailing.variation",
          parameters: { seed: p.grain_seed, amplitude: 8, feature_cm: [2, 1] },
        },
        paint("lid", p.tape_color, [mid - 3, 0, mid + 3, d]),
        paint("front", p.tape_color, [mid - 3, h - 6, mid + 3, h]),
        paint("front", p.label_color, [3, 3, 3 + Math.floor(w / 3), 10]),
        paint("front", "#3A342C", [4, 5, 2 + Math.floor(w / 3), 6]),
        paint("front", "#3A342C", [4, 7, Math.floor(w / 3), 8]),
      ],
    };
  },
);
