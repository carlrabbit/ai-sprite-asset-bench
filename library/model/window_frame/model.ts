import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

/** Outer size is configurable; the profile thickness stays, so the opening follows the size. */
export const windowFrame = defineModel(
  {
    width_cm: integer({
      default: 180,
      min: 60,
      max: 300,
      description: "Outer width in cm.",
    }),
    height_cm: integer({
      default: 120,
      min: 40,
      max: 300,
      description: "Outer height in cm.",
    }),
    frame_cm: integer({
      default: 5,
      min: 1,
      max: 20,
      description: "Profile thickness in cm.",
    }),
    depth_cm: integer({
      default: 10,
      min: 1,
      max: 40,
      description: "Frame depth in cm.",
    }),
    material: string({
      default: "material.oak",
      description: "Frame material.",
    }),
  },
  ({ width_cm: w, height_cm: h, frame_cm: f, depth_cm: d, material }) => ({
    pieces: [
      { key: "sill", sizeCm: [w, f, d], material },
      { key: "head", minCm: [0, h - f, 0], sizeCm: [w, f, d], material },
      { key: "left", minCm: [0, f, 0], sizeCm: [f, h - 2 * f, d], material },
      {
        key: "right",
        minCm: [w - f, f, 0],
        sizeCm: [f, h - 2 * f, d],
        material,
      },
    ],
    regions: [
      {
        id: "opening",
        kind: "box",
        role: "window_opening",
        positionCm: [f, f, 0],
        sizeCm: [w - 2 * f, h - 2 * f, d],
      },
    ],
  }),
);
