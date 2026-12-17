import { defineModel, integer, string } from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../shared/faces";

/** Customer side +Z, clerk side -Z. The belt runs along X toward the register at +X. */
export const checkoutCounter = defineModel(
  {
    length_cm: integer({ default: 180, min: 140, max: 300 }),
    depth_cm: integer({ default: 70, min: 60, max: 100 }),
    body_color: string({ default: "#E7DFC9" }),
    brand_color: string({ default: "#2F6B4A" }),
    top_color: string({ default: "#6F5A45" }),
  },
  (p) => {
    const L = p.length_cm;
    const D = p.depth_cm;
    return {
      pieces: [
        {
          key: "kick",
          minCm: [3, 0, 3],
          sizeCm: [L - 6, 8, D - 6],
          material: "#3C3A36",
        },
        {
          key: "body",
          minCm: [0, 8, 0],
          sizeCm: [L, 76, D],
          material: p.body_color,
        },
        {
          key: "top",
          minCm: [0, 84, 0],
          sizeCm: [L, 5, D + 4],
          material: p.top_color,
        },
        {
          key: "belt",
          minCm: [6, 89, 14],
          sizeCm: [L - 92, 2, D - 22],
          material: "#2B2B2D",
        },
        {
          key: "scanner",
          minCm: [L - 82, 89, 20],
          sizeCm: [24, 2, 30],
          material: "#AEB6BA",
        },
        {
          key: "scan_tower",
          minCm: [L - 76, 89, 4],
          sizeCm: [12, 26, 10],
          material: "#4A5156",
        },
        {
          key: "till",
          minCm: [L - 50, 89, 8],
          sizeCm: [34, 12, 32],
          material: "#3A4044",
        },
        {
          key: "stem",
          minCm: [L - 36, 101, 12],
          sizeCm: [6, 16, 6],
          material: "#3A4044",
        },
        {
          key: "screen",
          minCm: [L - 48, 117, 12],
          sizeCm: [30, 22, 4],
          material: "#2A2F33",
        },
        {
          key: "keys",
          minCm: [L - 46, 101, 22],
          sizeCm: [26, 2, 14],
          material: "#D5D8D4",
        },
        {
          key: "terminal",
          minCm: [L - 14, 89, D - 22],
          sizeCm: [10, 14, 8],
          material: "#24282B",
        },
        {
          key: "rail",
          minCm: [0, 89, D + 1],
          sizeCm: [L - 60, 3, 3],
          material: "#B9C0C3",
        },
      ],
      regions: [
        faceRegion("panel", "front", [0, 8, 0], [L, 76, D]),
        faceRegion("screen", "back", [L - 48, 117, 12], [30, 22, 4]),
        faceRegion("belt", "top", [6, 89, 14], [L - 92, 2, D - 22]),
      ],
      effects: [
        paint("panel", p.brand_color, [0, 40, L, 62]),
        paint("panel", "#E9C24A", [0, 36, L, 39]),
        {
          region: "panel",
          use: "detailing.pattern",
          parameters: {
            kind: "stripes",
            axis: "u",
            width_cm: 1,
            period_cm: 30,
            color: "#BEB59F",
            rect_cm: [0, 0, L, 34],
          },
        },
        paint("screen", "#8FD6C4", [2, 2, 28, 20]),
        paint("screen", "#1F4A40", [5, 12, 20, 14]),
        paint("screen", "#1F4A40", [5, 6, 24, 8]),
        {
          region: "belt",
          use: "detailing.pattern",
          parameters: {
            kind: "stripes",
            axis: "u",
            width_cm: 1,
            period_cm: 8,
            color: "#47474B",
          },
        },
      ],
    };
  },
);
