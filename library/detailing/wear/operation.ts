import {
  defineDetailing,
  integer,
  list,
  number,
  seed,
  string,
} from "ai-sprite-asset-bench/author";
import { EFFECTS } from "ai-sprite-asset-bench/author/operations";

export const wear = defineDetailing(
  {
    seed: seed({ required: true, description: "Explicit integer seed." }),
    intensity: number({
      required: true,
      min: 0,
      max: 1,
      description: "Peak probability 0..1 at a center.",
    }),
    centers_cm: list({
      required: true,
      description: "List of [u, v, radius] in cm.",
    }),
    darken: integer({
      min: 1,
      max: 255,
      description:
        "Subtract this from every channel of the current color (1..255). Use this or color.",
    }),
    color: string({
      description: "#RRGGBB replacement color. Use this or darken.",
    }),
  },
  EFFECTS["detailing.wear"],
);
