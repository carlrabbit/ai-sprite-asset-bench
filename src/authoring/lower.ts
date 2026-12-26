// Lowering: the resolved flat asset becomes typed domain declarations. Every piece is its own
// geometry (own cell size, own grid, origin = -min) attached by one part carrying the component
// frame; partitions become appearance layers. The result is validated by the domain compiler; no
// source text is generated or parsed anywhere.

import { bundleOf, mergeBundles } from "../author/bundle";
import { generatedDefinitions } from "../author/origin";
import {
  appearance,
  asset,
  type DomainDef,
  fill,
  geometry,
  type Layer,
  layer,
  part,
  production as productionDef,
  rig,
  rigContract,
} from "../author/values";
import { compileBundle, type ResolvedModel } from "../domain";
import type { Bundle } from "../domain/declarations";
import {
  type Articulation,
  type ArticulationReport,
  articulate,
  rigIds,
} from "./articulate";
import { declaredMaterial, mangle, type TintDeclaration } from "./materials";
import type { AssetPiece, FlatAsset } from "./model";
import { eulerOf, sizeOf, type V3 } from "./spatial";
import { AuthoringError, type CellCm } from "./types";
import { AUTHORED_SOURCE } from "./voxels";

export { mangle };

const m = (cm: number): number => {
  const v = cm / 100;
  return Object.is(v, -0) ? 0 : v;
};
const vec = (v: V3): V3 => [m(v[0]), m(v[1]), m(v[2])];

/** Stable part name of a piece: derived from its qualified component path and key, never an index. */
export const partNameOf = (component: string, key: string): string =>
  `p_${mangle(`${component}|${key}`)}`;
const geometryNameOf = (component: string, key: string): string =>
  `g_${mangle(`${component}|${key}`)}`;

/**
 * Appearance layer id of a logical partition. A plain identifier stays itself; a qualified id (or one
 * starting with `p_`) is written as length-prefixed segments, so no two partitions share a layer.
 */
export const layerName = (partition: string): string => {
  if (/^[A-Za-z][A-Za-z0-9_]*$/.test(partition) && !partition.startsWith("p_"))
    return partition;
  const segment = (s: string): string => {
    if (/^[A-Za-z0-9_]*$/.test(s)) return `${s.length}_${s}`;
    const hex = [...s]
      .map((c) => c.charCodeAt(0).toString(16).padStart(4, "0"))
      .join("");
    return `x${hex.length}_${hex}`;
  };
  return `p_${partition.split("/").map(segment).join("_")}`;
};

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
   * Source-owned production declarations (from the selected profile source modules). Their
   * productions are selectable by name; the generated default remains available.
   */
  readonly sources?: readonly Bundle[];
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
  /** The compiled domain model (immutable). */
  readonly model: ResolvedModel;
  /** The data-only declaration bundle that realization receives. */
  readonly bundle: Bundle;
  readonly assetName: string;
  /** Declaration id of the asset (the realize target id). */
  readonly assetId: string;
  /** Name of the generated default production profile (front/left/back/right, color+depth). */
  readonly profile: string;
  /** Part name for each piece index; cube names carry it. */
  readonly partOfPiece: readonly string[];
  readonly cellOfPiece: readonly CellCm[];
  readonly parts: readonly PartInfo[];
  /** Every production declaration of the bundle (generated default and source-owned). */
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
  /** Present for an articulated asset: which joint carries which component. */
  readonly articulation: ArticulationReport | null;
}

export function lower(
  flat: FlatAsset,
  assetName: string,
  colorOf: (material: string) => string,
  production: ProductionOptions = {},
  articulation?: Articulation,
  /** Declaration source of the asset's own declarations (see `physicalSource`). */
  source: string = AUTHORED_SOURCE,
  /** Author-asserted compatibility set ids of the asset. */
  compatibility?: readonly string[],
  /** The identity of a material key that names a recolorable library material. */
  recolorableIdOf: (material: string) => string | null = () => null,
): Lowered {
  // everything lowering creates belongs to the asset; authored rigs keep their own sources
  return generatedDefinitions(() =>
    lowerGenerated(
      flat,
      assetName,
      colorOf,
      production,
      articulation,
      source,
      compatibility,
      recolorableIdOf,
    ),
  );
}

function lowerGenerated(
  flat: FlatAsset,
  assetName: string,
  colorOf: (material: string) => string,
  production: ProductionOptions,
  articulation: Articulation | undefined,
  source: string,
  compatibility: readonly string[] | undefined,
  recolorableIdOf: (material: string) => string | null,
): Lowered {
  if (flat.pieces.length === 0)
    throw new AuthoringError("lower.empty", "the model has no occupied pieces");
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(assetName))
    throw new AuthoringError(
      "lower.bad-name",
      `asset name '${assetName}' must be an identifier`,
    );
  const colorChecked = (key: string): string => {
    const c = colorOf(key).toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(c))
      throw new AuthoringError(
        "lower.bad-color",
        `material '${key}' does not resolve to #RRGGBB`,
      );
    return c;
  };
  const tints = new Map<string, TintDeclaration>();
  const materialOf = (key: string) =>
    declaredMaterial(key, { colorOf: colorChecked, recolorableIdOf }, tints);

  const cells: CellCm[] = [];
  const partOf: string[] = [];
  /** Declaration id of each piece's geometry. */
  const geometryIds: string[] = [];
  const geometryDefs: DomainDef[] = [];
  const voxelBundles: Bundle[] = [];
  const stubs = flat.pieces.map((p) => {
    const cell = cellFor(p);
    cells.push(cell);
    partOf.push(partNameOf(p.component, p.key));
    if (p.voxels) {
      voxelBundles.push({
        version: 1,
        entries: [AUTHORED_SOURCE],
        declarations: [...p.voxels.declarations],
      });
      geometryIds.push(p.voxels.ref);
      return geometry({
        key: p.voxels.ref.slice(p.voxels.ref.indexOf("#") + 1),
        size: [1, 1, 1],
        cellCm: cell,
        operations: [],
      });
    }
    const size = sizeOf(p.local);
    const key = geometryNameOf(p.component, p.key);
    const def = geometry({
      key,
      size: [size[0] / cell, size[1] / cell, size[2] / cell],
      cellCm: cell,
      originCm: [-p.local.min[0], -p.local.min[1], -p.local.min[2]],
      operations: [fill(materialOf(p.material))],
    });
    geometryIds.push(`${source}#${key}`);
    geometryDefs.push(def);
    return def;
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

  // a static asset keeps every part on the one root bone at its authored frame
  const bound = articulation ? articulate(flat, assetName, articulation) : null;
  const usedRig =
    bound?.rig ??
    rig({
      key: `${assetName}_rig`,
      contract: rigContract({
        key: `${assetName}_contract`,
        bones: [{ name: "root" }],
      }),
      bones: [{ name: "root", position: [0, 0, 0] }],
    });
  const placeOf = (p: Pick<AssetPiece, "component" | "frame">) => {
    if (bound) return bound.place(p);
    return {
      bone: "root",
      position: vec(p.frame.t),
      rotation: eulerOf(p.frame.r),
    };
  };
  const relative = (path: string): string =>
    path === assetName ? "" : path.slice(assetName.length + 1);
  const appearanceLayers: Layer[] = layers.map((l) =>
    layer(
      l.name,
      l.priority,
      flat.pieces.flatMap((p, i) => {
        if (p.partition !== l.partition) return [];
        const at = placeOf(p);
        const e = at.rotation;
        return [
          part(partOf[i] as string, stubs[i] as ReturnType<typeof geometry>, {
            attach: at.bone,
            position: at.position,
            ...(e[0] || e[1] || e[2] ? { rotation: e } : {}),
            component: relative(p.component),
          }),
        ];
      }),
    ),
  );
  const look = appearance({
    key: `${assetName}_appearance`,
    rig: usedRig,
    layers: appearanceLayers,
  });
  const b = flat.bounds;
  // regions travel with the bone that carries their component, like the pieces do
  const regions = flat.regions.map((r) => {
    const at = placeOf({ component: r.component, frame: r.frame });
    const [x, y, z] = r.spec.size;
    return {
      component: relative(r.component),
      id: r.spec.id,
      kind: r.spec.kind,
      role: r.spec.role,
      bone: at.bone,
      position: [...at.position] as [number, number, number],
      rotation: [...at.rotation] as [number, number, number],
      size: [...vec([x, y, z])] as [number, number, number],
      ...(r.spec.support ? { support: true } : {}),
    };
  });
  const root = asset({
    key: assetName,
    ...(compatibility ? { compatibility } : {}),
    appearance: look,
    components: flat.components.map((c) => relative(c.path)),
    ...(regions.length ? { regions } : {}),
    ...(b ? { bounds: { min: vec(b.min), max: vec(b.max) } } : {}),
  });
  const profile = productionDef({
    key: `${assetName}_production`,
    elevation: production.elevation ?? 0,
    views: [
      { name: "front", azimuth: 0 },
      { name: "left", azimuth: 90 },
      { name: "back", azimuth: 180 },
      { name: "right", azimuth: 270 },
    ],
    pixelsPerUnit: production.pixelsPerUnit ?? 32,
    fps: 10,
    depthRange: [-16, 16],
    lightingSpace: "world",
    ambient: 1,
    channels: ["color", "depth"],
  });

  // voxel geometry is already declared under its content id: parts name that, not the stub
  const stubIds = new Map<string, string>(
    flat.pieces.flatMap((p, i) =>
      p.voxels
        ? [
            [
              `${source}#${(stubs[i] as { key: string }).key}`,
              geometryIds[i] as string,
            ] as const,
          ]
        : [],
    ),
  );
  const locate = articulation?.locate;
  const own = bundleOf(
    source,
    [...geometryDefs, root, profile],
    locate ? { locate } : undefined,
  );
  const owned: Bundle = {
    ...own,
    declarations: [
      // recolorable materials keep their own source identity, not the asset's
      ...tints.values(),
      ...own.declarations
        .filter((d) => !(d.kind === "geometry" && stubIds.has(d.id)))
        .map((d) =>
          d.kind === "appearance"
            ? {
                ...d,
                layers: d.layers.map((l) => ({
                  ...l,
                  // lowered layers hold parts only, never sublayers
                  parts: l.parts?.map((q) => ({
                    ...q,
                    geometry: stubIds.get(q.geometry) ?? q.geometry,
                  })),
                })),
              }
            : d,
        ),
    ],
  };
  const sources = production.sources ?? [];
  const reserved = [`${AUTHORED_SOURCE}#`, `${AUTHORED_SOURCE}/`];
  for (const s of sources)
    for (const d of s.declarations)
      if (reserved.some((p) => d.id.startsWith(p)))
        throw new AuthoringError(
          "lower.reserved-key",
          `source name '${AUTHORED_SOURCE}' is reserved for the lowered model`,
        );
  const bundle = mergeBundles([owned, ...voxelBundles, ...sources]);

  const r = compileBundle(bundle);
  if (!r.ok)
    throw new AuthoringError(
      "lower.invalid",
      `the lowered declarations were rejected: ${r.diagnostics
        .slice(0, 3)
        .map((d) => `${d.code}: ${d.message}`)
        .join("; ")}`,
    );
  const assetId = `${source}#${assetName}`;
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
    bundle,
    assetName,
    assetId,
    profile: `${assetName}_production`,
    partOfPiece: partOf,
    cellOfPiece: cells,
    parts,
    profiles: r.model.ofKind("production").map((x) => ({
      name: x.name,
      id: x.id,
      generated: x.id.startsWith(`${source}#`),
    })),
    layers,
    articulation:
      bound && articulation
        ? {
            ...rigIds(source, bound.rig, locate),
            ...bound.report,
          }
        : null,
  };
}
