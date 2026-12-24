import {
  choice,
  defineDetailing,
  integer,
  list,
  object,
  string,
} from "ai-sprite-asset-bench/author";
import { EFFECTS } from "ai-sprite-asset-bench/author/operations";

export const pattern = defineDetailing(
  {
    kind: choice(["fill", "checker", "stripes", "brick", "rows"] as const, {
      required: true,
      description: "Pattern kind.",
    }),
    rect_cm: list({
      description:
        "[u0, v0, u1, v1] in cm of the region's own U/V domain (default: the whole region); must be whole cells.",
    }),
    color: string({ description: "#RRGGBB. Kinds: fill, stripes." }),
    colors: list({
      description:
        "Two entries, each #RRGGBB or null (inherit). Kinds: checker (even, odd tile), brick (brick, mortar).",
    }),
    tile_cm: list({ description: "[w, h] tile size in cm. Kind: checker." }),
    axis: choice(["u", "v"] as const, {
      description: "Direction the stripe pattern repeats along. Kind: stripes.",
    }),
    width_cm: integer({
      min: 1,
      description: "Stripe width in cm. Kind: stripes.",
    }),
    period_cm: integer({
      min: 1,
      description: "Stripe repeat distance in cm. Kind: stripes.",
    }),
    phase_cm: integer({
      description:
        "Where the stripe pattern starts along its axis, in cm of pattern coordinates (negative allowed). Kind: stripes.",
    }),
    brick_cm: list({ description: "[w, h] brick size in cm. Kind: brick." }),
    mortar_cm: integer({
      min: 0,
      description: "Mortar joint width in cm. Kind: brick.",
    }),
    origin_cm: list({
      description:
        "[u, v] in cm: where the checker/brick pattern starts in pattern coordinates, or the anchor of rows in the region.",
    }),
    sample_offset_cm: list({
      description:
        "[u, v] in cm (signed, whole cells, default [0, 0]): pattern coordinate of the region origin. Regions with equal step and parameters continue one pattern when their offsets say where each one lies in it; independent of placement, rect_cm stays in region coordinates. Kinds: checker, stripes, brick (fill is constant); not rows.",
    }),
    rows: list({
      description:
        "Rows of symbols, top row first, all the same length. Kind: rows.",
    }),
    symbols: object({
      description: "Symbol -> #RRGGBB; '.' always inherits. Kind: rows.",
    }),
  },
  EFFECTS["detailing.pattern"],
);
