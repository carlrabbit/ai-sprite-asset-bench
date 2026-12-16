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
      description: "Stripe offset in cm (negative allowed). Kind: stripes.",
    }),
    brick_cm: list({ description: "[w, h] brick size in cm. Kind: brick." }),
    mortar_cm: integer({
      min: 0,
      description: "Mortar joint width in cm. Kind: brick.",
    }),
    origin_cm: list({
      description:
        "[u, v] pattern origin in cm (phase for checker/brick, anchor for rows).",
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
