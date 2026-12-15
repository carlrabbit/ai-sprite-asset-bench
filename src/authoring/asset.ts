// End-to-end pure authoring: reusable/inline root -> resolved tree -> flat asset -> generated
// DSL snapshot -> prepared appearance -> wire extension. No process, host or bridge involved.

import { planRealization, type RealizationPlan } from "../realize/plan";
import { type Appearance, prepareAppearance } from "./appearance";
import type { RGB } from "./effects";
import { type Lowered, lower, type ProductionOptions } from "./lower";
import {
  type FlatAsset,
  flatten,
  type Resolved,
  resolveSpec,
  resolveUse,
} from "./model";
import type { LoadedRegistry } from "./registry";
import { parseComponent } from "./spec";
import { AuthoringError, type Diagnostic, type Json } from "./types";
import { type AuthoringWire, toWire } from "./wire";

export interface AuthorRequest {
  /** A reusable model id; or `inline` component JSON. */
  readonly use?: string;
  readonly inline?: Json;
  readonly parameters?: Record<string, Json>;
  readonly variant?: string;
  /** DSL asset identifier (default derived from the reusable id). */
  readonly name?: string;
  readonly production?: ProductionOptions;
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

export const defaultName = (use: string | undefined): string =>
  use ? `a_${use.replace(/[^A-Za-z0-9]/g, "_")}` : "a_inline";

export function author(reg: LoadedRegistry, req: AuthorRequest): Authored {
  const diagnostics: Diagnostic[] = [];
  const ctx = { registry: reg, diagnostics, stack: [] as string[] };
  const name = req.name ?? defaultName(req.use);
  let resolved: Resolved;
  if ((req.use === undefined) === (req.inline === undefined))
    throw new AuthoringError(
      "author.source",
      "give exactly one of use or inline",
    );
  if (req.use !== undefined)
    resolved = resolveUse(ctx, req.use, req.parameters, req.variant, name);
  else
    resolved = resolveSpec(
      ctx,
      parseComponent(req.inline as Json, reg.vocab, name),
      name,
    );
  const flat = flatten(resolved, name);
  const lowered = lower(flat, name, reg.colorOf, req.production);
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
  const rgbOf = (id: string): RGB => {
    const m = plan.materials.find((x) => x.id === id);
    const c = m?.color ?? "#FF00FF";
    return [
      Number.parseInt(c.slice(1, 3), 16),
      Number.parseInt(c.slice(3, 5), 16),
      Number.parseInt(c.slice(5, 7), 16),
    ];
  };
  const appearance = prepareAppearance(
    flat,
    lowered.parts,
    plan,
    rgbOf,
    (id) => reg.operation("detailing", id),
    diagnostics,
  );
  const wire =
    appearance.patches.length > 0 ? toWire(appearance, lowered.assetId) : null;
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
