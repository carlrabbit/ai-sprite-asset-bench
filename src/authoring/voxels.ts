// Concrete voxel geometry as a first-class physical component: an explicitly selected declaration
// in a current `.voxel` source document is evaluated by the real compiler/volume evaluator, so
// per-cell occupancy and materials are the actual ones (never reduced to a bounding box).
//
// Documents live in two bounded roots with distinct snapshot namespaces: library documents keep
// their library-relative key; documents of the current authoring workspace are keyed
// `workspace/<workspace-relative path>`. Only the selected import closure is ever read.

import { compile, resolveImportPath } from "../dsl";
import { joinConfined } from "./registry-paths";
import type { FileSource } from "./source";
import type { Box, V3 } from "./spatial";
import {
  AuthoringError,
  type CellCm,
  type SourceRef,
  type VoxelGeo,
} from "./types";

const IMPORT = /^\s*import\s+"([^"]+)"/gm;
const MAX_DOCS = 64;
const MAX_BYTES = 8 * 1024 * 1024;

/** Snapshot-key namespace of workspace documents (reserved: library documents may not use it). */
export const WORKSPACE_NS = "workspace/";

/** Snapshot-key namespace of the generated model document. */
const GENERATED_NS = "__authoring/";

export interface SourceRoots {
  readonly library?: FileSource;
  /** The bounded authoring workspace, when the request has one. */
  readonly workspace?: FileSource;
}

/** The qualified snapshot key of workspace-relative path `rel`. */
export const workspaceKey = (rel: string): string => `${WORKSPACE_NS}${rel}`;
const isWorkspaceKey = (key: string): boolean => key.startsWith(WORKSPACE_NS);

/** Library keys may not use the workspace namespace or the generated-document namespace. */
function reserved(key: string): void {
  if (isWorkspaceKey(key) || key.startsWith(GENERATED_NS))
    throw new AuthoringError(
      "voxels.reserved-key",
      `library path '${key}' uses a reserved namespace ('${WORKSPACE_NS}', '${GENERATED_NS}')`,
    );
}

/** The qualified document key of `rel`, resolved against the directory of `at` and confined to its root. */
export function documentKey(at: SourceRef, rel: string): string {
  if (at.root === "workspace") {
    const inside = joinConfined(at.dir, rel, "workspace root");
    return workspaceKey(inside);
  }
  const inside = joinConfined(at.dir, rel, "library root");
  reserved(inside);
  return inside;
}

function readDoc(roots: SourceRoots, key: string, from: string): string {
  let text: string | null;
  if (isWorkspaceKey(key)) {
    if (!roots.workspace)
      throw new AuthoringError(
        "voxels.no-workspace",
        `'${from}' needs workspace document '${key.slice(WORKSPACE_NS.length)}', but this request has no workspace (pass a workspace root)`,
      );
    text = roots.workspace.read(key.slice(WORKSPACE_NS.length));
  } else if (roots.library) text = roots.library.read(key);
  else
    throw new AuthoringError(
      "voxels.no-library",
      `'${from}' needs library document '${key}', but this request has no library`,
    );
  if (text === null)
    throw new AuthoringError(
      "voxels.missing-source",
      `${isWorkspaceKey(key) ? "workspace" : "library"} source document '${isWorkspaceKey(key) ? key.slice(WORKSPACE_NS.length) : key}' was not found (needed by '${from}')`,
    );
  return text;
}

/**
 * The import closure of the given documents (qualified key -> text). Imports are relative to the
 * importing document and must stay inside that document's own root.
 */
export function readClosure(
  roots: SourceRoots,
  first: readonly string[],
): Record<string, string> {
  const docs: Record<string, string> = {};
  const todo = first.map((key) => ({ key, from: key }));
  let bytes = 0;
  for (let item = todo.shift(); item; item = todo.shift()) {
    const { key, from } = item;
    if (key in docs) continue;
    const text = readDoc(roots, key, from);
    bytes += text.length;
    if (Object.keys(docs).length >= MAX_DOCS || bytes > MAX_BYTES)
      throw new AuthoringError(
        "voxels.too-large",
        `the source closure of '${first.join("', '")}' exceeds ${MAX_DOCS} documents or ${MAX_BYTES} bytes`,
      );
    docs[key] = text;
    for (const m of text.matchAll(IMPORT)) {
      const next = resolveImportPath(key, m[1] as string);
      if (
        next === null ||
        (isWorkspaceKey(key) && !isWorkspaceKey(next)) ||
        (!isWorkspaceKey(key) && isWorkspaceKey(next)) ||
        next.startsWith(GENERATED_NS)
      )
        throw new AuthoringError(
          "voxels.invalid",
          `'${key}' imports '${m[1]}', which is not a relative path inside its own ${isWorkspaceKey(key) ? "workspace" : "library"} root`,
        );
      todo.push({ key: next, from: key });
    }
  }
  return docs;
}

export type VoxelCache = Map<string, VoxelGeo>;
export type VoxelLoader = (at: SourceRef, key: string, ref: string) => VoxelGeo;

/** A loader over the given roots with its own geometry cache (keyed by the qualified declaration id). */
export function createVoxelLoader(roots: SourceRoots): VoxelLoader {
  const cache: VoxelCache = new Map();
  return (at, key, ref) => loadVoxel(roots, at, key, ref, cache);
}

export function loadVoxel(
  roots: SourceRoots,
  at: SourceRef,
  key: string,
  ref: string,
  cache: VoxelCache,
): VoxelGeo {
  const hash = ref.lastIndexOf("#");
  if (hash < 1 || hash === ref.length - 1)
    throw new AuthoringError(
      "voxels.bad-ref",
      `voxel reference '${ref}' must be 'path/to.voxel#geometry'`,
    );
  const path = ref.slice(0, hash);
  const name = ref.slice(hash + 1);
  const doc = documentKey(at, path);
  const id = `${doc}#${name}`;
  const hit = cache.get(id);
  if (hit) return { ...hit, key };
  const docs = readClosure(roots, [doc]);
  const r = compile(docs, { entries: [doc] });
  if (!r.ok)
    throw new AuthoringError(
      "voxels.invalid",
      `'${doc}' does not compile: ${r.diagnostics
        .slice(0, 3)
        .map((d) => d.message)
        .join("; ")}`,
    );
  const g = r.model.find("geometry", id);
  if (!g?.volume) {
    const known = r.model
      .ofKind("geometry")
      .filter((x) => x.id.startsWith(`${doc}#`) && x.volume)
      .map((x) => x.name);
    throw new AuthoringError(
      "voxels.unknown-geometry",
      `'${doc}' has no concrete geometry '${name}' (has: ${known.join(", ") || "none"})`,
    );
  }
  const v = g.volume;
  const cellCm = 100 / v.density;
  if (![1, 10, 100].includes(cellCm))
    throw new AuthoringError(
      "voxels.bad-grid",
      `geometry '${id}' has density ${v.density}; physical authoring needs 1, 10 or 100 voxels per meter (100, 10 or 1 cm cells)`,
    );
  const originCm = v.origin.map((o) => o * 100) as unknown as V3;
  if (originCm.some((o) => !Number.isInteger(Math.round(o * 1e6) / 1e6)))
    throw new AuthoringError(
      "voxels.bad-origin",
      `geometry '${id}' origin is not on the integer centimeter lattice`,
    );
  const o = originCm.map(Math.round) as unknown as V3;
  const cells = v.cells();
  if (cells.length === 0)
    throw new AuthoringError(
      "voxels.empty",
      `geometry '${id}' has no occupied cells`,
    );
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const materials: Record<string, number> = {};
  for (const c of cells) {
    const p = [c.x, c.y, c.z];
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(
        min[a] as number,
        (p[a] as number) * cellCm - (o[a] as number),
      );
      max[a] = Math.max(
        max[a] as number,
        ((p[a] as number) + 1) * cellCm - (o[a] as number),
      );
    }
    materials[c.material.id] = (materials[c.material.id] ?? 0) + 1;
  }
  const bounds: Box = { min, max };
  const geo: VoxelGeo = {
    key,
    ref: id,
    doc,
    name,
    docs,
    cellCm: cellCm as CellCm,
    bounds,
    occupiedCells: cells.length,
    allocatedCm3: v.size[0] * v.size[1] * v.size[2] * cellCm ** 3,
    occupiedCm3: cells.length * cellCm ** 3,
    materials,
    contains: (pt) => {
      const c = [0, 1, 2].map((a) =>
        Math.floor(((pt[a] as number) + (o[a] as number)) / cellCm),
      );
      return v.isOccupied(c[0] as number, c[1] as number, c[2] as number);
    },
  };
  cache.set(id, geo);
  return geo;
}
