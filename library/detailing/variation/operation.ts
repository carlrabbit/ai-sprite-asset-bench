import {
  defineDetailing,
  integer,
  list,
  seed,
} from "ai-sprite-asset-bench/author";
import { EFFECTS } from "ai-sprite-asset-bench/author/operations";

export const variation = defineDetailing(
  {
    seed: seed({ required: true, description: "Explicit integer seed." }),
    amplitude: integer({
      default: 0,
      min: 0,
      max: 255,
      description:
        "Maximum channel offset (0..255) added equally to R, G and B.",
    }),
    feature_cm: list({
      description:
        "[w, h] size in cm of one varied feature (default one cell).",
    }),
    palette: list({
      description:
        "Optional list of #RRGGBB; when given each feature takes one of them instead of an offset.",
    }),
    sample_offset_cm: list({
      description:
        "[u, v] in cm (signed, whole cells, default [0, 0]): pattern coordinate of the region origin. Features are fixed in pattern coordinates, so regions with equal seed, step and parameters continue one variation across their boundaries; rect_cm stays in region coordinates.",
    }),
    rect_cm: list({
      description:
        "[u0, v0, u1, v1] in cm of the region's own U/V domain (default: the whole region); must be whole cells.",
    }),
  },
  EFFECTS["detailing.variation"],
);
