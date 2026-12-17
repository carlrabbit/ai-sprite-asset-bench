import {
  choice,
  defineModel,
  integer,
  string,
} from "ai-sprite-asset-bench/author";
import { faceRegion, lettering, paint } from "../shared/faces";

/**
 * Body, label and band are independent: colors and mark are print only, so two differently branded
 * cartons of one size have identical occupancy and depth. A "gable" top adds a narrower ridge.
 */
export const retailCarton = defineModel(
  {
    width_cm: integer({ default: 16, min: 6, max: 60 }),
    height_cm: integer({ default: 24, min: 8, max: 60 }),
    depth_cm: integer({ default: 7, min: 3, max: 40 }),
    top: choice(["flat", "gable"] as const, { default: "flat" }),
    body_color: string({ default: "#D99A2B" }),
    label_color: string({ default: "#F4EBD2" }),
    band_color: string({ default: "#9B2F24" }),
    ink_color: string({ default: "#2D2A26" }),
    mark: string({ default: "O", description: "One-letter brand mark." }),
  },
  (p) => {
    const w = p.width_cm;
    const d = p.depth_cm;
    const gable = p.top === "gable";
    const h = gable ? p.height_cm - 3 : p.height_cm;
    const label = Math.max(3, Math.floor(h * 0.55));
    const labelY = Math.floor((h - label) / 2);
    const fits = w >= 7 && label >= 9;
    return {
      pieces: [
        { key: "body", sizeCm: [w, h, d], material: p.body_color },
        ...(gable
          ? [
              {
                key: "ridge",
                minCm: [0, h, Math.floor(d / 2) - 1] as const,
                sizeCm: [w, 3, 2] as const,
                material: p.label_color,
              },
            ]
          : []),
      ],
      regions: [
        faceRegion("front", "front", [0, 0, 0], [w, h, d]),
        faceRegion("lid", "top", [0, 0, 0], [w, h, d]),
      ],
      effects: [
        paint("front", p.label_color, [1, labelY, w - 1, labelY + label]),
        paint("front", p.band_color, [0, h - 3, w, h - 1]),
        ...(fits
          ? [
              lettering(
                "front",
                p.mark,
                [Math.floor((w - 5) / 2), labelY + Math.floor((label - 7) / 2)],
                p.ink_color,
              ),
            ]
          : []),
        paint("lid", p.band_color, [1, 1, w - 1, d - 1]),
      ],
    };
  },
);
