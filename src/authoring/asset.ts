// End-to-end pure authoring: reusable or typed root model -> resolved tree -> flat asset -> typed
// declaration bundle -> prepared appearance -> wire extension. No process or host involved.

import type { ModelRef } from "../author/physical";
import { planRealization, type RealizationPlan } from "../realize/plan";
import { type Appearance, prepareAppearance } from "./appearance";
import type { Articulation } from "./articulate";
import { type Lowered, lower, type ProductionOptions } from "./lower";
import {
  type Context,
  type FlatAsset,
  flatten,
  type Resolved,
  resolveUse,
} from "./model";
import type { LoadedRegistry } from "./registry";
import { AuthoringError, type Diagnostic } from "./types";
import { type AuthoringWire, toWire } from "./wire";

export interface AuthorRequest {
  /** A reusable model id, or a typed model or configured use from a selected source. */
  readonly use: ModelRef;
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly variant?: string;
  /** Asset identifier (default derived from the reusable id or model key). */
  readonly name?: string;
  /** Declaration source of the asset (default: the plain lowered-model source). */
  readonly source?: string;
  /** Names source files; qualifies recolorable typed materials by their module. */
  readonly locate?: (file: string) => string;
  readonly production?: ProductionOptions;
  /** Publish the model on a concrete rig instead of a single static root. */
  readonly articulation?: Articulation;
  /** Author-asserted compatibility set ids of the asset. */
  readonly compatibility?: readonly string[];
}
export interface Authored {
  readonly name: string;
  readonly resolved: Resolved;
  readonly flat: FlatAsset;
  readonly lowered: Lowered;
  /** The realization plan of the generated asset (merged boxes per part). */
  readonly plan: RealizationPlan;
  readonly appearance: Appearance;
  readonly wire: AuthoringWire | null;
  readonly diagnostics: readonly Diagnostic[];
}

export const defaultName = (use: ModelRef): string => {
  if (typeof use === "string") return `a_${use.replace(/[^A-Za-z0-9]/g, "_")}`;
  if (use.$def === "use") return defaultName(use.model);
  return use.$def === "model" ? `a_${use.key}` : "a_model";
};

export function author(reg: LoadedRegistry, req: AuthorRequest): Authored {
  const diagnostics: Diagnostic[] = [];
  const ctx: Context = {
    registry: reg,
    locate: req.locate,
    diagnostics,
    stack: [],
  };
  const name = req.name ?? defaultName(req.use);
  let resolved: Resolved;
  let flat: FlatAsset;
  try {
    resolved = resolveUse(
      ctx,
      { use: req.use, parameters: req.parameters, variant: req.variant },
      name,
    );
    flat = flatten(resolved, name);
  } catch (e) {
    // nesting is bounded by the runtime's stack, not by a chosen depth
    if (e instanceof RangeError && /call stack/i.test(e.message))
      throw new AuthoringError(
        "model.too-deep",
        `component nesting of '${name}' exhausted the runtime stack; a model that keeps using itself never ends`,
      );
    throw e;
  }
  const lowered = lower(
    flat,
    name,
    reg.colorOf,
    req.production,
    req.articulation,
    req.source,
    req.compatibility,
    reg.recolorableIdOf,
  );
  const planned = planRealization(lowered.model, {
    kind: "asset",
    id: lowered.assetId,
  });
  if (!planned.ok)
    throw new AuthoringError(
      "author.plan",
      `the generated asset could not be planned: ${planned.diagnostics
        .map((d) => d.message)
        .slice(0, 3)
        .join("; ")}`,
    );
  const plan = planned.plan;
  const appearance = prepareAppearance(
    flat,
    lowered.parts,
    plan,
    (id) => reg.operation("detailing", id).def,
    diagnostics,
  );
  const wire =
    appearance.layers.length > 0 ? toWire(appearance, lowered.assetId) : null;
  return {
    name,
    resolved,
    flat,
    lowered,
    plan,
    appearance,
    wire,
    diagnostics,
  };
}
