// `projection search` and `projection validate`: the offline interface of the lattice projection
// calculator (src/preview/projection.ts, docs/PROJECTION.md). Pure; no editor.

import {
  DEFAULT_TOLERANCE_PX,
  type Intervals,
  ProjectionError,
  ProjectionUnsupportedError,
  searchProfiles,
  validateProfile,
} from "../preview/projection";
import { one, type Parsed, UsageError } from "./args";
import { flagsOf } from "./commands";

export const DEFAULT_LIMIT = 20;

export function projection(p: Parsed): object {
  const [, sub, ...rest] = p.positional;
  if (sub !== "search" && sub !== "validate")
    throw new UsageError("projection needs search or validate");
  if (rest.length) throw new UsageError(`unexpected '${rest.join(" ")}'`);
  const known = flagsOf("projection");
  for (const name of p.flags.keys())
    if (!known.has(name)) throw new UsageError(`unknown option --${name}`);
  const searchOnly = [
    "ppu-deviation",
    "elevation-deviation",
    "azimuth-deviation",
    "limit",
  ];
  if (sub === "validate")
    for (const name of searchOnly)
      if (p.flags.has(name))
        throw new UsageError(`--${name} applies to projection search only`);

  const number = (name: string, fallback?: number): number => {
    const text = one(p, name);
    if (text === undefined) {
      if (fallback !== undefined) return fallback;
      throw new UsageError(`--${name} is required`);
    }
    const value = Number(text);
    if (text.trim() === "" || !Number.isFinite(value))
      throw new UsageError(`--${name} must be a finite number (got '${text}')`);
    return value;
  };
  const step = one(p, "step") === undefined ? undefined : number("step");
  const vertical = one(p, "step-vertical");
  const intervals: Intervals = {
    x: number("step-x", step),
    z: number("step-z", step),
    ...(vertical === undefined ? {} : { y: number("step-vertical") }),
  };
  const tolerancePx = number("tolerance", DEFAULT_TOLERANCE_PX);
  try {
    if (sub === "validate") {
      const result = validateProfile(
        {
          pixelsPerUnit: number("ppu"),
          elevation: number("elevation"),
          azimuth: number("azimuth"),
        },
        intervals,
        tolerancePx,
      );
      return { validation: result };
    }
    const limit = number("limit", DEFAULT_LIMIT);
    if (!Number.isInteger(limit) || limit < 0)
      throw new UsageError("--limit must be a whole number (0 = all)");
    const result = searchProfiles({
      pixelsPerUnit: {
        desired: number("ppu"),
        deviation: number("ppu-deviation"),
      },
      elevation: {
        desired: number("elevation"),
        deviation: number("elevation-deviation"),
      },
      azimuth: {
        desired: number("azimuth"),
        deviation: number("azimuth-deviation", 0),
      },
      intervals,
      tolerancePx,
    });
    const candidates = limit
      ? result.candidates.slice(0, limit)
      : result.candidates;
    return {
      search: {
        ...result,
        total: result.candidates.length,
        returned: candidates.length,
        truncated: candidates.length < result.candidates.length,
        candidates,
      },
    };
  } catch (error) {
    // unsupported keeps its own error code (main.ts); it is not a mistake in the request
    if (
      error instanceof ProjectionError &&
      !(error instanceof ProjectionUnsupportedError)
    )
      throw new UsageError(error.message);
    throw error;
  }
}
