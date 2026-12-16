import { defineModel, integer, string } from "ai-sprite-asset-bench/author";
import { faceRegion, lettering, paint, textCells } from "../shared/faces";

export const chestFreezer = defineModel(
  {
    width_cm: integer({ default: 120, min: 80, max: 250 }),
    depth_cm: integer({ default: 70, min: 50, max: 100 }),
    body_color: string({ default: "#E9EEF0" }),
    glass_color: string({ default: "#9CC4D4" }),
    banner_color: string({ default: "#2D6E91" }),
    banner: string({ default: "FROZEN" }),
  },
  (p) => {
    const W = p.width_cm;
    const D = p.depth_cm;
    const half = Math.floor(W / 2);
    const text = textCells(p.banner);
    return {
      pieces: [
        { key: "body", sizeCm: [W, 82, D], material: p.body_color },
        {
          key: "plinth",
          minCm: [4, 82, 4],
          sizeCm: [W - 8, 2, D - 8],
          material: "#5A666B",
        },
        {
          key: "lid_left",
          minCm: [6, 84, 6],
          sizeCm: [half - 6, 3, D - 12],
          material: p.glass_color,
        },
        {
          key: "lid_right",
          minCm: [half, 87, 6],
          sizeCm: [W - half - 6, 3, D - 12],
          material: p.glass_color,
        },
        {
          key: "grip_left",
          minCm: [half - 14, 87, 10],
          sizeCm: [4, 3, D - 20],
          material: "#3B454A",
        },
        {
          key: "grip_right",
          minCm: [half + 10, 90, 10],
          sizeCm: [4, 3, D - 20],
          material: "#3B454A",
        },
      ],
      regions: [
        faceRegion("front", "front", [0, 0, 0], [W, 82, D]),
        faceRegion("glass_left", "top", [6, 84, 6], [half - 6, 3, D - 12]),
        faceRegion(
          "glass_right",
          "top",
          [half, 87, 6],
          [W - half - 6, 3, D - 12],
        ),
      ],
      effects: [
        paint("front", p.banner_color, [0, 40, W, 56]),
        ...(text + 4 <= W
          ? [
              lettering(
                "front",
                p.banner,
                [Math.floor((W - text) / 2), 44],
                "#F5FAFC",
              ),
            ]
          : []),
        paint("front", "#B8C2C6", [0, 0, W, 8]),
        paint("front", "#3FA35C", [W - 10, 68, W - 7, 71]),
        // frosted contents showing under the lids
        ...(["glass_left", "glass_right"] as const).flatMap((r) => [
          paint(r, "#E6D9C4", [8, 8, 24, 22]),
          paint(r, "#C9677A", [28, 30, 44, 46]),
          paint(r, "#D7ECF4", [4, D - 20, 40, D - 18]),
        ]),
      ],
    };
  },
);
