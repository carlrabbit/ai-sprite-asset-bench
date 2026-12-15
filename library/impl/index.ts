// Trusted in-house implementations referenced by library manifests (`../../impl/index.ts#name`).
// Each export implements the contract of its manifest's operation kind (src/authoring/ops/contracts.ts);
// the algorithms live in src/authoring. This is trusted repository code, not a sandbox or plugin system.

import { EFFECTS } from "../../src/authoring/effects";
import {
  enclosure,
  frame,
  shelving,
  slab,
  wall,
} from "../../src/authoring/ops/construct";
import {
  boundaryPlacement,
  gridPlacement,
  linearPlacement,
  seededPlacement,
  supportedPlacement,
} from "../../src/authoring/ops/placement";
import {
  groupedSelection,
  uniformSelection,
  weightedSelection,
} from "../../src/authoring/ops/selection";
import type { ComponentGeometry } from "../../src/authoring/types";

export {
  boundaryPlacement,
  enclosure,
  frame,
  gridPlacement,
  groupedSelection,
  linearPlacement,
  seededPlacement,
  shelving,
  slab,
  supportedPlacement,
  uniformSelection,
  wall,
  weightedSelection,
};
export const pattern = EFFECTS["detailing.pattern"];
export const variation = EFFECTS["detailing.variation"];
export const wear = EFFECTS["detailing.wear"];
export const crack = EFFECTS["detailing.crack"];
export const text = EFFECTS["detailing.text"];

/** Open shelf: 2 cm sides, 2 cm back, 2 cm boards, evenly spaced tiers. */
export function shelfStandard(p: Record<string, unknown>): ComponentGeometry {
  return shelving({
    width_cm: p.width_cm ?? 120,
    depth_cm: p.depth_cm ?? 40,
    height_cm: p.height_cm ?? 104,
    side_cm: 2,
    back_cm: 2,
    board_cm: 2,
    tiers: p.tiers ?? 2,
    material: p.material ?? "material.oak",
  });
}
