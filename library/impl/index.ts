// Trusted implementations referenced by library manifests (`../impl/index.ts#name`). Thin
// bindings only: the algorithms live in src/authoring.

import { EFFECTS } from "../../src/authoring/effects";
import { enclosure, frame, shelving, slab, wall } from "../../src/authoring/ops/construct";
import { placeBoundary, placeGrid, placeLinear, placeSeeded, placeSupported } from "../../src/authoring/ops/placement";
import { selectGrouped, selectMany } from "../../src/authoring/ops/selection";
import type { ComponentGeometry } from "../../src/authoring/types";

export { enclosure, frame, placeBoundary, placeGrid, placeLinear, placeSeeded, placeSupported, selectGrouped, selectMany, shelving, slab, wall };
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
