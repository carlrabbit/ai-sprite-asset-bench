import {
  defineModel,
  type EffectInput,
  integer,
  type RegionInput,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

export const condenserUnit = defineModel(
  {
    fans: integer({ default: 2, min: 1, max: 3 }),
    casing_color: string({ default: "#C3C8C6" }),
    grille_color: string({ default: "#4B5357" }),
  },
  (p) => {
    const fan = 56;
    const W = p.fans * fan + 8;
    const D = 70;
    const H = 62;
    const louvres = (region: string, w: number): EffectInput => ({
      region,
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        width_cm: 2,
        period_cm: 6,
        color: p.grille_color,
        rect_cm: [6, 8, w - 6, H - 16],
      },
    });
    const regions: RegionInput[] = [
      faceRegion("front", "front", [0, 10, 0], [W, H, D]),
      faceRegion("back", "back", [0, 10, 0], [W, H, D]),
    ];
    const effects: EffectInput[] = [
      louvres("front", W),
      louvres("back", W),
      paint("front", "#E2A83B", [W - 16, H - 12, W - 8, H - 6]),
    ];
    const rings = Array.from({ length: p.fans }, (_, i) => {
      const x = 4 + i * fan;
      const min = [x + 6, 10 + H, 13] as const;
      const size = [44, 3, 44] as const;
      const id = `fan_${i}`;
      regions.push(faceRegion(id, "top", min, size));
      effects.push(
        paint(id, "#2A2F32", [6, 6, 38, 38]),
        paint(id, p.grille_color, [20, 6, 24, 38]),
        paint(id, p.grille_color, [6, 20, 38, 24]),
        paint(id, "#8B9397", [18, 18, 26, 26]),
      );
      return {
        key: `ring_${i}`,
        minCm: min,
        sizeCm: size,
        material: p.grille_color,
      };
    });
    return {
      pieces: [
        {
          key: "rail_back",
          minCm: [0, 0, 8],
          sizeCm: [W, 10, 8],
          material: p.grille_color,
        },
        {
          key: "rail_front",
          minCm: [0, 0, D - 16],
          sizeCm: [W, 10, 8],
          material: p.grille_color,
        },
        {
          key: "casing",
          minCm: [0, 10, 0],
          sizeCm: [W, H, D],
          material: p.casing_color,
        },
        ...rings,
        {
          key: "pipe",
          minCm: [W, 18, 20],
          sizeCm: [8, 6, 6],
          material: "#B06A3C",
        },
        {
          key: "pipe_down",
          minCm: [W + 8, 0, 20],
          sizeCm: [6, 24, 6],
          material: "#B06A3C",
        },
      ],
      regions,
      effects,
    };
  },
);
