// End-to-end pure authoring: reusable/inline root -> resolved tree -> flat asset -> generated
// DSL snapshot -> prepared appearance -> wire extension. No process, host or bridge involved.

import { planRealization, type RealizationPlan } from "../realize/plan";
import { type Appearance, prepareAppearance } from "./appearance";
import type { RGB } from "./effects";
import { type Lowered, lower, type ProductionOptions } from "./lower";
import {
  type Context,
  type FlatAsset,
  flatten,
  type Resolved,
  resolveSpec,
  resolveUse,
} from "./model";
import type { LoadedRegistry } from "./registry";
import type { FileSource } from "./source";
import { parseComponent } from "./spec";
import { AuthoringError, type Diagnostic, type Json } from "./types";
import { createVoxelLoader } from "./voxels";
import { type AuthoringWire, toWire } from "./wire";

/**
 * A bounded authoring workspace: the current production's own files (model JSON, geometry and
 * profile documents), distinct from the reusable library. Only the selected import closure is read.
 */
export interface AuthorWorkspace {
  readonly files: FileSource;
  /** Workspace-relative directory of the selected inline model document ("" = the workspace root). */
  readonly dir: string;
}

export interface AuthorRequest {
  /** A reusable model id; or `inline` component JSON. */
  readonly use?: string;
  readonly inline?: Json;
  /**
   * The workspace that holds the inline model's source files. Relative voxel references of the inline
   * model (and of components nested inline in it) resolve from `workspace.dir`; reusables invoked from it
   * resolve from their own library source. Without a workspace an inline model resolves from the library root.
   */
  readonly workspace?: AuthorWorkspace;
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
  const registry: LoadedRegistry = req.workspace
    ? {
        ...reg,
        voxel: createVoxelLoader({
          library: reg.librarySource,
          workspace: req.workspace.files,
        }),
      }
    : reg;
  const ctx: Context = {
    registry,
    diagnostics,
    stack: [],
    ...(req.workspace && req.inline !== undefined
      ? { source: { root: "workspace", dir: req.workspace.dir } }
      : {}),
  };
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
