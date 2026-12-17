import { defineModel, integer, string } from "ai-sprite-asset-bench/author";
import { faceRegion, lettering, paint, textCells } from "../shared/faces";

export const wasteBin = defineModel(
  {
    width_cm: integer({ default: 44, min: 34, max: 100 }),
    height_cm: integer({ default: 90, min: 60, max: 130 }),
    body_color: string({ default: "#3E5C50" }),
    lid_color: string({ default: "#2A3E36" }),
    label: string({ default: "BIN" }),
  },
  (p) => {
    const W = p.width_cm;
    const h = p.height_cm - 10;
    const text = textCells(p.label);
    return {
      pieces: [
        { key: "body", sizeCm: [W, h, W], material: p.body_color },
        {
          key: "lid",
          minCm: [0, h, 0],
          sizeCm: [W, 6, W + 3],
          material: p.lid_color,
        },
        {
          key: "dome",
          minCm: [5, h + 6, 5],
          sizeCm: [W - 10, 4, W - 10],
          material: p.lid_color,
        },
      ],
      regions: [faceRegion("front", "front", [0, 0, 0], [W, h, W])],
      effects: [
        paint("front", "#10171A", [8, h - 14, W - 8, h - 7]),
        ...(text + 4 <= W
          ? [
              paint("front", "#E9E4D0", [1, 26, W - 1, 41]),
              lettering(
                "front",
                p.label,
                [Math.floor((W - text) / 2), 30],
                p.lid_color,
              ),
            ]
          : []),
      ],
    };
  },
);
