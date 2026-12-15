// Lowering: the resolved flat asset becomes one ordinary generated DSL document. Every piece is
// its own geometry (own cell size, own grid, origin = -min) attached by one part carrying the
// component frame; partitions become appearance layers. The result is validated by the real compiler.

import { compile, type ResolvedModel, type SourceSnapshot } from "../dsl";
import type { AssetPiece, FlatAsset } from "./model";
import { eulerDegrees, rotToQuarterTurns, sizeOf, type V3 } from "./spatial";
import { AuthoringError, type CellCm } from "./types";

export const MODEL_DOC = "__authoring/model.voxel";
/** Import path of a workspace-root document as seen from the generated model document. */
const relativeToModel = (doc: string): string =>
  `${"../".repeat(MODEL_DOC.split("/").length - 1)}${doc}`;

const m = (cm: number): string => {
  const v = cm / 100;
  return String(Object.is(v, -0) ? 0 : v);
};
const vec = (v: V3): string => `${m(v[0])} ${m(v[1])} ${m(v[2])}`;

/** Injective identifier encoding: letters/digits stay, every other character becomes _<hex>_. */
export const mangle = (text: string): string =>
  [...text]
    .map((c) =>
      /[A-Za-z0-9]/.test(c) ? c : `_${c.charCodeAt(0).toString(16)}_`,
    )
    .join("");
/** Stable DSL part name of a piece: derived from its qualified component path and key, never an index. */
export const partNameOf = (component: string, key: string): string =>
  `p_${mangle(`${component}|${key}`)}`;
const geometryNameOf = (component: string, key: string): string =>
  `g_${mangle(`${component}|${key}`)}`;

export const layerName = (partition: string): string =>
  /^[A-Za-z][A-Za-z0-9_]*$/.test(partition)
    ? partition
    : `p${[...partition].map((c) => c.charCodeAt(0).toString(16)).join("")}`;

const gcd = (a: number, b: number): number =>
  b === 0 ? Math.abs(a) : gcd(b, a % b);

/** The coarsest of {100,10,1} cm that divides every extent; an explicit request must divide them. */
export function cellFor(p: AssetPiece): CellCm {
  const size = sizeOf(p.local);
  const g = gcd(gcd(size[0], size[1]), size[2]);
  const divides = (c: number): boolean => g % c === 0;
  if (p.cellCm !== undefined) {
    if (!divides(p.cellCm))
      throw new AuthoringError(
        "lower.cell",
        `piece '${p.component}.${p.key}' extents ${JSON.stringify(size)} cm are not whole ${p.cellCm} cm cells; use a finer cell or change the dimensions`,
        p.component,
      );
    return p.cellCm;
  }
  return ([100, 10, 1] as const).find(divides) as CellCm;
}

export interface ProductionOptions {
  /** Pixels per meter of the generated default production profile (default 32). */
  readonly pixelsPerUnit?: number;
  readonly elevation?: number;
  /**
   * Source-owned production declarations: complete `.voxel` documents (workspace key -> text) that
   * are compiled alongside the generated model. Their productions are selectable by name; the
   * generated default remains available.
   */
  readonly documents?: Readonly<Record<string, string>>;
  /**
   * The keys of `documents` that are profile documents (compiled as entries). Other documents
   * are only their import dependencies. Default: every document.
   */
  readonly profiles?: readonly string[];
}

export interface PartInfo {
  readonly part: string;
  readonly component: string;
  readonly key: string;
  readonly partition: string;
  readonly layer: string;
  readonly cellCm: CellCm;
  /** Index of the piece in the flat asset. */
  readonly piece: number;
}

export interface Lowered {
  /** The compiled generated workspace (immutable). */
  readonly model: ResolvedModel;
  readonly snapshot: Record<string, string>;
  /** Text of the generated model document (derived debug output; its geometry imports live in the snapshot). */
  readonly modelText: string;
  readonly entries: readonly string[];
  readonly assetName: string;
  /** Declaration id of the asset (the realize target id). */
  readonly assetId: string;
  /** Name of the generated default production profile (front/left/back/right, color+depth). */
  readonly profile: string;
  /** Part name for each piece index; cube names carry it. */
  readonly partOfPiece: readonly string[];
  readonly cellOfPiece: readonly CellCm[];
  readonly parts: readonly PartInfo[];
  /** Every production declaration of the compiled workspace (generated default and source-owned). */
  readonly profiles: readonly {
    name: string;
    id: string;
    generated: boolean;
  }[];
  readonly layers: readonly {
    name: string;
    partition: string;
    priority: number;
  }[];
}

export function lower(
  flat: FlatAsset,
  assetName: string,
  colorOf: (material: string) => string,
  production: ProductionOptions = {},
): Lowered {
  if (flat.pieces.length === 0)
    throw new AuthoringError("lower.empty", "the model has no occupied pieces");
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(assetName))
    throw new AuthoringError(
      "lower.bad-name",
      `asset name '${assetName}' must be an identifier`,
    );
  const colors = new Map<string, string>();
  const colorId = (material: string): string => {
    const c = colorOf(material).toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(c))
      throw new AuthoringError(
        "lower.bad-color",
        `material '${material}' does not resolve to #RRGGBB`,
      );
    if (!colors.has(c)) colors.set(c, `c_${c.slice(1)}`);
    return colors.get(c) as string;
  };
  const geoms: string[] = [];
  const cells: CellCm[] = [];
  const partOf: string[] = [];
  const docs: Record<string, string> = {};
  const imports = new Map<string, string>();
  const refOf: string[] = [];
  flat.pieces.forEach((p) => {
    const cell = cellFor(p);
    cells.push(cell);
    partOf.push(partNameOf(p.component, p.key));
    const vx = p.voxels;
    if (vx) {
      for (const [k, text] of Object.entries(vx.docs)) {
        if (docs[k] !== undefined && docs[k] !== text)
          throw new AuthoringError(
            "lower.doc-conflict",
            `source document '${k}' has different content in two components`,
            p.component,
          );
        docs[k] = text;
      }
      let alias = imports.get(vx.doc);
      if (!alias) {
        alias = `d_${mangle(vx.doc)}`;
        imports.set(vx.doc, alias);
      }
      refOf.push(`${alias}.${vx.name}`);
      return;
    }
    const gname = geometryNameOf(p.component, p.key);
    refOf.push(gname);
    const size = sizeOf(p.local);
    const n: V3 = [size[0] / cell, size[1] / cell, size[2] / cell];
    geoms.push(
      `geometry ${gname}\n    size ${n[0]} ${n[1]} ${n[2]}\n    density ${100 / cell}\n    origin ${vec([-p.local.min[0], -p.local.min[1], -p.local.min[2]])}\n    fill ${colorId(p.material)} all\n`,
    );
  });
  const layers = flat.partitions.map((p) => ({
    name: layerName(p.name),
    partition: p.name,
    priority: p.priority,
  }));
  const seen = new Set<string>();
  for (const l of layers) {
    if (seen.has(l.name))
      throw new AuthoringError(
        "lower.layer-collision",
        `partitions collide on layer name '${l.name}'`,
      );
    seen.add(l.name);
  }
  const lines: string[] = [];
  for (const [doc, alias] of imports)
    lines.push(`import "${relativeToModel(doc)}" as ${alias}`);
  for (const [c, id] of colors) lines.push(`material ${id}\n    color ${c}\n`);
  lines.push(...geoms);
  lines.push(`rig_contract ${assetName}_contract\n    bone root parent none\n`);
  lines.push(
    `rig ${assetName}_rig\n    contract ${assetName}_contract\n    bone root\n        position 0 0 0\n`,
  );
  lines.push(`appearance ${assetName}_appearance\n    rig ${assetName}_rig`);
  for (const l of layers) {
    lines.push(`    layer ${l.name}\n        priority ${l.priority}`);
    flat.pieces.forEach((p, i) => {
      if (p.partition !== l.partition) return;
      const q = rotToQuarterTurns(p.frame.r);
      const e = eulerDegrees(q);
      lines.push(
        `        part ${partOf[i]}\n            geometry ${refOf[i]}\n            attach root\n            position ${vec(p.frame.t)}${e[0] || e[1] || e[2] ? `\n            rotation ${e[0]} ${e[1]} ${e[2]}` : ""}`,
      );
    });
  }
  lines.push("");
  const b = flat.bounds;
  lines.push(
    `asset ${assetName}\n    appearance ${assetName}_appearance${b ? `\n    bounds from ${vec(b.min)} to ${vec(b.max)}` : ""}\n`,
  );
  const ppu = production.pixelsPerUnit ?? 32;
  const elev = production.elevation ?? 0;
  lines.push(
    `production ${assetName}_production\n    projection orthographic\n    elevation ${elev}\n    views\n        front 0\n        left 90\n        back 180\n        right 270\n    pixels_per_unit ${ppu}\n    fps 10\n    depth_range -16 16\n    lighting_space world\n    ambient 1\n    channels\n        color\n        depth\n`,
  );
  const modelText = lines.join("\n");
  const snapshot: Record<string, string> = {
    ...docs,
    [MODEL_DOC]: modelText,
  };
  const extra = production.profiles ?? Object.keys(production.documents ?? {});
  for (const k of extra)
    if (production.documents?.[k] === undefined)
      throw new AuthoringError(
        "lower.profile-source",
        `profile document '${k}' is not among the supplied documents`,
      );
  for (const [k, text] of Object.entries(production.documents ?? {})) {
    if (k === MODEL_DOC || k.startsWith("__authoring/"))
      throw new AuthoringError(
        "lower.reserved-key",
        `document key '${k}' is reserved for the generated model`,
      );
    if (snapshot[k] !== undefined && snapshot[k] !== text)
      throw new AuthoringError(
        "lower.doc-conflict",
        `production document '${k}' collides with another source document`,
      );
    snapshot[k] = text;
  }
  const entries = [MODEL_DOC, ...extra];
  const r = compile(snapshot, { entries });
  if (!r.ok)
    throw new AuthoringError(
      "lower.invalid-dsl",
      `generated DSL was rejected: ${r.diagnostics
        .slice(0, 3)
        .map((d) => d.message)
        .join("; ")}`,
    );
  const asset = r.model.ofKind("asset").find((a) => a.name === assetName);
  const parts: PartInfo[] = flat.pieces.map((p, i) => ({
    part: partOf[i] as string,
    component: p.component,
    key: p.key,
    partition: p.partition,
    layer: layerName(p.partition),
    cellCm: cells[i] as CellCm,
    piece: i,
  }));
  return {
    model: r.model,
    snapshot,
    modelText,
    entries,
    assetName,
    assetId: asset?.id ?? assetName,
    profile: `${assetName}_production`,
    partOfPiece: partOf,
    cellOfPiece: cells,
    parts,
    profiles: r.model.ofKind("production").map((x) => ({
      name: x.name,
      id: x.id,
      generated: x.id.startsWith(`${MODEL_DOC}#`),
    })),
    layers,
  };
}
export type { SourceSnapshot };
