import {
  defineDetailing,
  integer,
  list,
  string,
} from "ai-sprite-asset-bench/author";
import { EFFECTS } from "ai-sprite-asset-bench/author/operations";

export const text = defineDetailing(
  {
    text: string({ required: true, description: "Text to place." }),
    color: string({ required: true, description: "#RRGGBB." }),
    origin_cm: list({
      description:
        "[u, v] of the lower-left glyph corner in cm (default [0, 0]).",
    }),
    scale: integer({
      default: 1,
      min: 1,
      description: "Whole-cell magnification of each glyph pixel.",
    }),
    spacing: integer({
      description: "Extra cells between glyphs (default = scale).",
    }),
  },
  EFFECTS["detailing.text"],
);
