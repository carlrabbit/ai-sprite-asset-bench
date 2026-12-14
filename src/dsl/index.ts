// Host-independent language entrypoint: source snapshot -> resolved model with concrete voxel volumes.
//
//   const result = compile({ "a.voxel": "...", "b.voxel": "..." }, { entries: ["b.voxel"] });
//   if (result.ok) result.model.ofKind("geometry") ...
//   else result.diagnostics.map(formatDiagnostic)
//
// No filesystem, process, editor or global state is used; the snapshot is the only input.

import { Ctx } from "./context";
import { type Diagnostic, DiagnosticSink } from "./diagnostics";
import {
  findGeometryCycles,
  type GeomDef,
  geometryDeclaration,
  geometryDef,
  resolvePalette,
} from "./geometry";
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
import type { DeclarationNode } from "./syntax";
import {
  declId,
  type Found,
  type SourceSnapshot,
  Workspace,
} from "./workspace";

export interface CompileOptions {
  /** Entry document paths inside the snapshot; their explicit imports are loaded transitively. */
  readonly entries: readonly string[];
}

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
  documents: readonly string[],
  declarations: Declaration[],
): ResolvedModel {
  const byId = new Map(declarations.map((d) => [d.id, d]));
  const frozen = Object.freeze([...declarations].map((d) => deepFreeze(d)));
  return {
    entries: Object.freeze([...entries]),
    documents: Object.freeze([...documents]),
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

/**
 * Parses, resolves and evaluates the entry documents and everything they import.
 * Returns a resolved model only when every document in the closure is valid:
 * there is no partial success.
 */
export function compile(
  snapshot: SourceSnapshot,
  options: CompileOptions,
): CompileResult {
  const sink = new DiagnosticSink();
  const ws = new Workspace(snapshot, options.entries, sink);
  if (options.entries.length === 0) {
    sink.error(
      "resolve",
      "workspace.no-entries",
      "no entry documents were requested",
      null,
    );
  }
  const finish = (): CompileResult => ({
    ok: false,
    diagnostics: sortDiagnostics(sink.list, ws.order),
  });
  if (ws.entries.length === 0) return finish();
  ws.load();
  // Syntax errors leave partial trees; resolving them would only produce cascading false errors.
  if (sink.list.some((d) => d.phase === "parse" && d.severity === "error"))
    return finish();
  ws.index();

  const ctx = new Ctx(ws, sink);
  const indexed: { doc: string; node: DeclarationNode }[] = [];
  for (const path of ws.order) {
    const doc = ws.docs.get(path);
    if (!doc) continue;
    for (const node of doc.syntax.declarations) {
      if (doc.names.get(node.name.name) === node)
        indexed.push({ doc: path, node });
    }
  }
  const foundOf = <K extends DeclarationKind>(
    doc: string,
    node: Extract<DeclarationNode, { kind: K }>,
  ): Found<K> => ({
    id: declId(doc, node.name.name),
    doc,
    node,
  });

  // geometry definitions first, so expansion cycles are known before any evaluation
  const defs: GeomDef[] = [];
  for (const { doc, node } of indexed) {
    if (node.kind !== "geometry") continue;
    const f = foundOf(doc, node);
    ctx.geometries.set(f.id, f);
    const d = geometryDef(ctx, f);
    if (d) defs.push(d);
  }
  for (const id of findGeometryCycles(ctx, defs)) ctx.cyclic.add(id);

  const declarations: Declaration[] = [];
  const add = (d: Declaration | undefined): void => {
    if (d) declarations.push(d);
  };
  for (const { doc, node } of indexed) {
    switch (node.kind) {
      case "material":
        add(ctx.material(foundOf(doc, node)));
        break;
      case "palette":
        add(resolvePalette(ctx, foundOf(doc, node)));
        break;
      case "geometry":
        add(geometryDeclaration(ctx, foundOf(doc, node)));
        break;
      case "rig_contract":
        add(resolveContract(ctx, foundOf(doc, node)));
        break;
      case "rig":
        add(resolveRig(ctx, foundOf(doc, node)));
        break;
      case "appearance":
        add(resolveAppearance(ctx, foundOf(doc, node)));
        break;
      case "asset":
        add(resolveAsset(ctx, foundOf(doc, node)));
        break;
      case "pose":
        add(resolvePose(ctx, foundOf(doc, node)));
        break;
      case "animation":
        add(resolveAnimation(ctx, foundOf(doc, node)));
        break;
      case "composition":
        add(resolveComposition(ctx, foundOf(doc, node)));
        break;
      case "production":
        add(resolveProduction(ctx, foundOf(doc, node)));
        break;
    }
  }
  if (sink.hasErrors) return finish();
  return {
    ok: true,
    model: buildModel(ws.entries, ws.order, declarations),
    diagnostics: sortDiagnostics(sink.list, ws.order),
  };
}

function sortDiagnostics(
  list: readonly Diagnostic[],
  order: readonly string[],
): Diagnostic[] {
  const rank = { parse: 0, resolve: 1, evaluate: 2 } as const;
  const docIndex = (d: Diagnostic): number =>
    d.span ? Math.max(0, order.indexOf(d.span.document)) : -1;
  return list
    .map((d, i) => ({ d, i }))
    .sort(
      (a, b) =>
        rank[a.d.phase] - rank[b.d.phase] ||
        docIndex(a.d) - docIndex(b.d) ||
        (a.d.span?.line ?? 0) - (b.d.span?.line ?? 0) ||
        (a.d.span?.column ?? 0) - (b.d.span?.column ?? 0) ||
        a.i - b.i,
    )
    .map((x) => x.d);
}

export { type Diagnostic, formatDiagnostic, type Span } from "./diagnostics";
export type * from "./model";
export { parse } from "./parser";
export { CANONICAL_VIEWS } from "./production";
export type * as Syntax from "./syntax";
export { VoxelVolume } from "./volume";
export {
  normalizePath,
  resolveImportPath,
  type SourceSnapshot,
} from "./workspace";
