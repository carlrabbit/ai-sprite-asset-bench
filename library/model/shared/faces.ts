/**
 * Planar regions on the outer faces of an axis-aligned box [min, min+size], oriented so that U runs
 * left to right and V bottom to top as seen from outside (on `top`, V runs away from the front).
 * Effects on them are printed detail only: they never change occupancy.
 */
import type { EffectInput, RegionInput } from "ai-sprite-asset-bench/author";

export type V3 = readonly [number, number, number];
export type Face = "front" | "back" | "left" | "right" | "top";

export function faceRegion(
  id: string,
  face: Face,
  min: V3,
  size: V3,
  stepCm: 1 | 10 = 1,
  role = "panel_surface",
): RegionInput {
  const [x, y, z] = min;
  const [w, h, d] = size;
  const base = { id, kind: "planar_region" as const, role, stepCm };
  switch (face) {
    case "front":
      return { ...base, positionCm: [x, y, z + d], sizeCm: [w, h] };
    case "back":
      return {
        ...base,
        positionCm: [x + w, y, z],
        quarterTurns: [0, 2, 0],
        sizeCm: [w, h],
      };
    case "right":
      return {
        ...base,
        positionCm: [x + w, y, z + d],
        quarterTurns: [0, 1, 0],
        sizeCm: [d, h],
      };
    case "left":
      return {
        ...base,
        positionCm: [x, y, z],
        quarterTurns: [0, 3, 0],
        sizeCm: [d, h],
      };
    case "top":
      return {
        ...base,
        positionCm: [x, y + h, z + d],
        quarterTurns: [3, 0, 0],
        sizeCm: [w, d],
      };
  }
}

/** A solid rectangle of color; `rect` is [u0, v0, u1, v1] in the region, default the whole region. */
export function paint(
  region: string,
  color: string,
  rect?: readonly [number, number, number, number],
): EffectInput {
  return {
    region,
    use: "detailing.pattern",
    parameters: { kind: "fill", color, ...(rect ? { rect_cm: rect } : {}) },
  };
}

/** Text with its lower-left glyph corner at `at` (5x7 cells per glyph, times `scale`). */
export function lettering(
  region: string,
  text: string,
  at: readonly [number, number],
  color: string,
  scale = 1,
): EffectInput {
  return {
    region,
    use: "detailing.text",
    parameters: { text, origin_cm: at, color, scale },
  };
}

/** Width in cells of `text` set by {@link lettering}. */
export const textCells = (text: string, scale = 1): number =>
  (text.length * 6 - 1) * scale;
