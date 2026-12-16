// What catalog generation derives by evaluating one reusable: its parameter metadata and, where a
// default configuration exists, its technical facts.

import { author } from "./asset";
import type { Derive } from "./catalog";
import { MODEL_KINDS } from "./manifest";
import type { LoadedRegistry } from "./registry";
import { sizeOf } from "./spatial";

export const catalogDerive =
  (reg: LoadedRegistry): Derive =>
  ({ manifest }) => {
    const parameters = reg.parametersOf(manifest.id);
    if (
      !MODEL_KINDS.includes(manifest.kind) ||
      parameters.some((p) => p.required && p.default === undefined)
    )
      return { parameters };
    try {
      const a = author(reg, { use: manifest.id, name: "probe" });
      const b = a.flat.bounds;
      return {
        parameters,
        technical: {
          occupied_size_cm: b ? [...sizeOf(b)] : null,
          regions: a.flat.regions.length,
          pieces: a.flat.pieces.length,
        },
      };
    } catch {
      return { parameters };
    }
  };
