// Concrete voxel geometry as a first-class physical component: a typed geometry definition is
// evaluated by the real domain compiler/volume evaluator, so per-cell occupancy and materials are
// the actual ones (never reduced to a bounding box).

import { Bundler } from "../author/bundle";
import type { Materials } from "../author/physical";
import type { GeometryDef } from "../author/values";
import { BUNDLE_VERSION, compileBundle } from "../domain";
import type { Declarations } from "../domain/declarations";
import { declaredMaterial, materialKey } from "./materials";
import type { Box, V3 } from "./spatial";
import { AuthoringError, type CellCm, type VoxelGeo } from "./types";

/** Logical source of every declaration lowered from physical authoring. */
export const AUTHORED_SOURCE = "authoring";

/** FNV-1a, enough to give different configured geometry different, stable ids. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function declarationsOf(
  def: GeometryDef,
  slots: Materials,
  colorOf: (key: string) => string,
  at: string,
  prefix?: string,
): { id: string; declarations: Declarations[] } {
  const b = new Bundler(AUTHORED_SOURCE, {
    material: (m) => declaredMaterial(materialKey(m, slots, at), colorOf),
    ...(prefix ? { geometryPrefix: prefix } : {}),
  });
  const id = b.add(def);
  return { id, declarations: b.declarations() };
}

export function evaluateGeometry(
  def: GeometryDef,
  key: string,
  slots: Materials,
  colorOf: (key: string) => string,
  at: string,
): VoxelGeo {
  const plain = declarationsOf(def, slots, colorOf, at);
  const { id, declarations } = declarationsOf(
    def,
    slots,
    colorOf,
    at,
    `g${hash(JSON.stringify(plain.declarations))}`,
  );
  const r = compileBundle({
    version: BUNDLE_VERSION,
    entries: [],
    declarations,
  });
  if (!r.ok)
    throw new AuthoringError(
      "voxels.invalid",
      `geometry '${def.key}' is invalid: ${r.diagnostics
        .slice(0, 3)
        .map((d) => `${d.code}: ${d.message}`)
        .join("; ")}`,
      at,
    );
  const g = r.model.find("geometry", id);
  if (!g)
    throw new AuthoringError(
      "voxels.unknown-geometry",
      `geometry '${def.key}' did not resolve`,
      at,
    );
  const v = g.volume;
  const cellCm = 100 / v.density;
  const o = v.origin.map((x) => Math.round(x * 100)) as unknown as V3;
  const cells = v.cells();
  if (cells.length === 0)
    throw new AuthoringError(
      "voxels.empty",
      `geometry '${def.key}' has no occupied cells`,
      at,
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
  return {
    key,
    ref: id,
    name: def.key,
    declarations,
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
}
