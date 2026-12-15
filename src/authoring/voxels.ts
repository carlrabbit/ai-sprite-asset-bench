// Concrete voxel geometry as a first-class physical component: an explicitly selected declaration
// in a current `.voxel` source document is evaluated by the real compiler/volume evaluator, so
// per-cell occupancy and materials are the actual ones (never reduced to a bounding box).

import { compile, resolveImportPath } from "../dsl";
import { joinConfined } from "./registry-paths";
import type { FileSource } from "./source";
import type { Box, V3 } from "./spatial";
import { AuthoringError, type CellCm, type VoxelGeo } from "./types";

const IMPORT = /^\s*import\s+"([^"]+)"/gm;
const MAX_DOCS = 64;
const MAX_BYTES = 8 * 1024 * 1024;

/** The import closure of a document, read from the source relative to the library/workspace root. */
function closure(src: FileSource, first: string): Record<string, string> {
  const docs: Record<string, string> = {};
  const todo = [first];
  let bytes = 0;
  while (todo.length > 0) {
    const key = todo.shift() as string;
    if (key in docs) continue;
    const text = src.read(key);
    if (text === null)
      throw new AuthoringError(
        "voxels.missing-source",
        `source document '${key}' was not found`,
      );
    bytes += text.length;
    if (Object.keys(docs).length >= MAX_DOCS || bytes > MAX_BYTES)
      throw new AuthoringError(
        "voxels.too-large",
        `the source closure of '${first}' exceeds ${MAX_DOCS} documents or ${MAX_BYTES} bytes`,
      );
    docs[key] = text;
    for (const m of text.matchAll(IMPORT)) {
      const next = resolveImportPath(key, m[1] as string);
      if (next === null)
        throw new AuthoringError(
          "voxels.invalid",
          `'${key}' imports '${m[1]}', which is not a relative path inside the workspace`,
        );
      todo.push(next);
    }
  }
  return docs;
}

export type VoxelCache = Map<string, VoxelGeo>;

export function loadVoxel(
  src: FileSource,
  dir: string,
  key: string,
  ref: string,
  cache: VoxelCache,
): VoxelGeo {
  const hash = ref.lastIndexOf("#");
  const path = ref.slice(0, hash);
  const name = ref.slice(hash + 1);
  const doc = joinConfined(dir, path);
  const id = `${doc}#${name}`;
  const hit = cache.get(id);
  if (hit) return { ...hit, key };
  const docs = closure(src, doc);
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
  if (!g || !g.volume) {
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
