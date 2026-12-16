// Host-independent domain compiler: a typed declaration bundle -> resolved model with concrete
// voxel volumes. Shared by the Bun side and the editor plugin; the plugin never loads source.
//
//   const result = compileBundle(bundle);
//   if (result.ok) result.model.ofKind("geometry") ...
//   else result.diagnostics.map(formatDiagnostic)

import { Ctx } from "./context";
import { type Bundle, bundleSchema, type Declarations } from "./declarations";
import { type Diagnostic, DiagnosticSink } from "./diagnostics";
import { geometryDeclaration } from "./geometry";
import type {
  Declaration,
  DeclarationKind,
  OfKind,
  ResolvedModel,
} from "./model";
import { resolveAnimation, resolvePose } from "./motion";
import { resolveProduction } from "./production";
import {
  resolveAppearance,
  resolveAsset,
  resolveContract,
  resolveRig,
} from "./rigs";
import { resolveComposition } from "./scene";

export type CompileResult =
  | {
      readonly ok: true;
      readonly model: ResolvedModel;
      readonly diagnostics: readonly Diagnostic[];
    }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] };

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== Array.prototype) return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const v of Object.values(value)) deepFreeze(v);
  return value;
}

function buildModel(
  entries: readonly string[],
  declarations: Declaration[],
): ResolvedModel {
  const byId = new Map(declarations.map((d) => [d.id, d]));
  const frozen = Object.freeze([...declarations].map((d) => deepFreeze(d)));
  return {
    entries: Object.freeze([...entries]),
    documents: Object.freeze([...new Set(declarations.map((d) => d.document))]),
    declarations: frozen,
    get: (id) => byId.get(id),
    find: <K extends DeclarationKind>(kind: K, id: string) => {
      const d = byId.get(id);
      return d && d.kind === kind ? (d as OfKind<K>) : undefined;
    },
    ofKind: <K extends DeclarationKind>(kind: K) =>
      frozen.filter((d): d is OfKind<K> => d.kind === kind),
  };
}

/** Structural validation of untrusted data; at most the first 20 problems are reported. */
export function parseBundle(
  input: unknown,
): { ok: true; bundle: Bundle } | { ok: false; diagnostics: Diagnostic[] } {
  const r = bundleSchema.safeParse(input);
  if (r.success) return { ok: true, bundle: r.data };
  return {
    ok: false,
    diagnostics: r.error.issues.slice(0, 20).map((i) => ({
      severity: "error",
      phase: "validate",
      code: "bundle.invalid",
      message: `${i.path.join(".") || "bundle"}: ${i.message}`,
    })),
  };
}

/**
 * Validates and evaluates a declaration bundle. Returns a resolved model only when every
 * declaration is valid: there is no partial success.
 */
export function compileBundle(input: unknown): CompileResult {
  const parsed = parseBundle(input);
  if (!parsed.ok) return parsed;
  const { bundle } = parsed;
  const sink = new DiagnosticSink();
  const index = new Map<string, Declarations>();
  for (const d of bundle.declarations) {
    if (index.has(d.id))
      sink.error(
        "resolve",
        "decl.duplicate",
        `'${d.id}' is declared more than once`,
        { declaration: d.id },
      );
    else index.set(d.id, d);
  }
  if (sink.hasErrors) return { ok: false, diagnostics: sink.list };

  const ctx = new Ctx(index, sink);
  const declarations: Declaration[] = [];
  for (const node of index.values()) {
    let d: Declaration | undefined;
    switch (node.kind) {
      case "material":
        d = ctx.materialDeclaration(node);
        break;
      case "geometry":
        d = geometryDeclaration(ctx, node);
        break;
      case "rig_contract":
        d = resolveContract(ctx, node);
        break;
      case "rig":
        d = resolveRig(ctx, node);
        break;
      case "appearance":
        d = resolveAppearance(ctx, node);
        break;
      case "asset":
        d = resolveAsset(ctx, node);
        break;
      case "pose":
        d = resolvePose(ctx, node);
        break;
      case "animation":
        d = resolveAnimation(ctx, node);
        break;
      case "composition":
        d = resolveComposition(ctx, node);
        break;
      case "production":
        d = resolveProduction(ctx, node);
        break;
    }
    if (d) declarations.push(d);
  }
  if (sink.hasErrors) return { ok: false, diagnostics: sink.list };
  return {
    ok: true,
    model: buildModel(bundle.entries, declarations),
    diagnostics: sink.list,
  };
}

export { splitId } from "./context";
export {
  BUNDLE_VERSION,
  type Bundle,
  type Declarations,
} from "./declarations";
export { type Diagnostic, formatDiagnostic } from "./diagnostics";
export type * from "./model";
export { CANONICAL_VIEWS } from "./production";
export { VoxelVolume } from "./volume";
