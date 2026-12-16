import {
  choice,
  defineDetailing,
  integer,
  list,
  number,
  seed,
  string,
} from "ai-sprite-asset-bench/author";
import { EFFECTS } from "ai-sprite-asset-bench/author/operations";

export const crack = defineDetailing(
  {
    start: list({
      required: true,
      description: "[i, j] start cell (integers, region cells).",
    }),
    direction: choice(["+u", "+v", "-u", "-v"] as const, {
      required: true,
      description: "Initial direction along the region axes.",
    }),
    length: integer({
      required: true,
      min: 1,
      description: "Main path length in cells.",
    }),
    width: integer({
      default: 1,
      min: 1,
      description: "Brush width in cells (odd).",
    }),
    turn_probability: number({
      default: 0,
      min: 0,
      max: 1,
      description: "Per-step probability of a sideways step.",
    }),
    branch_probability: number({
      default: 0,
      min: 0,
      max: 1,
      description: "Per-step probability of starting a branch.",
    }),
    branch_max_length: integer({
      default: 0,
      min: 0,
      description: "Longest branch in cells.",
    }),
    max_branches: integer({
      default: 0,
      min: 0,
      description: "Branch count limit.",
    }),
    seed: seed({ default: 0, description: "Explicit integer seed." }),
    color: string({ required: true, description: "#RRGGBB crack color." }),
  },
  EFFECTS["detailing.crack"],
);
