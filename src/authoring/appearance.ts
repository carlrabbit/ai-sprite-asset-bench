// Appearance preparation. Authored planar regions and ordered effects are evaluated on the actual
// planned geometry: every affected physical box face gets one RGBA patch on its own cell lattice
// (finest permitted step of the regions touching it, aligned) and a binding by part, box and
// outward face. Occupancy, partitions, coverage and depth never change; nothing is split for texture.

import { apply, compose, frameOf, type Vec3 } from "../realize/frames";
import type { RealizationPlan } from "../realize/plan";
import { applyCell, type Grid, newGrid, type RGB } from "./effects";
import type { PartInfo } from "./lower";
import type { Manifest } from "./manifest";
import type { FlatAsset } from "./model";
import { bindOperation } from "./ops/invoke";
import { rotVec, type V3 } from "./spatial";
import { AuthoringError, type Diagnostic, type Json } from "./types";

/** Part-local outward directions, named after the native cube faces (+X east, +Y up, +Z south). */
export type FaceName = "east" | "west" | "up" | "down" | "south" | "north";
export const FACE_NAMES: readonly FaceName[] = [
  "east",
  "west",
  "up",
  "down",
  "south",
  "north",
];
const DIRECTION: Readonly<Record<FaceName, Vec3>> = {
  east: [1, 0, 0],
  west: [-1, 0, 0],
  up: [0, 1, 0],
  down: [0, -1, 0],
  south: [0, 0, 1],
  north: [0, 0, -1],
};
const AXIS_OF: Readonly<Record<FaceName, readonly [number, number]>> = {
  east: [0, 1],
  west: [0, 0],
  up: [1, 1],
  down: [1, 0],
  south: [2, 1],
  north: [2, 0],
};

/** Bounds shared with the wire contract and the plugin. Decoded data is bounded; base64 adds a third. */
export const MAX_PATCH_CELLS = 4096 * 4096;
export const MAX_REGION_CELLS = 1 << 22;
export const MAX_APPEARANCE_BYTES = 64 * 1024 * 1024;

export interface Patch {
  readonly id: string;
  /** Provenance: `<part>#<box> <face>`. */
  readonly region: string;
  /** Asset-frame (root bone) integer cm of the patch origin (face minimum corner). */
  readonly origin: V3;
  readonly u: V3;
  readonly v: V3;
  readonly normal: V3;
  readonly width: number;
  readonly height: number;
  readonly stepCm: number;
  /** width*height*4, row j=0 is the origin row (V up). alpha 0 = inherit the base material. */
  readonly rgba: Uint8Array;
}
export interface Binding {
  /** DSL part. */
  readonly part: string;
  /** Index of the box inside the part's merged plan boxes. */
  readonly box: number;
  readonly face: FaceName;
  readonly patch: string;
}
export interface Appearance {
  readonly patches: readonly Patch[];
  readonly bindings: readonly Binding[];
  readonly report: readonly {
    readonly part: string;
    readonly component: string;
    readonly box: number;
    readonly face: FaceName;
    readonly patch: string;
    readonly stepCm: number;
    readonly cells: number;
    readonly marked: number;
    /** Qualified region refs (global effect order) that touch the face. */
    readonly regions: readonly string[];
  }[];
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (axis: number, sign: number): V3 => [
  axis === 0 ? sign : 0,
  axis === 1 ? sign : 0,
  axis === 2 ? sign : 0,
];

/** Target membership: `targets` are child paths relative to the declaring component (descendants included). */
function targeted(
  declPath: string,
  targets: readonly string[] | undefined,
  component: string,
): boolean {
  if (!targets || targets.length === 0) return component === declPath;
  return targets.some((t) => {
    const full = t === "" || t === "." ? declPath : `${declPath}/${t}`;
    return component === full || component.startsWith(`${full}/`);
  });
}

interface PreparedEffect {
  readonly order: number;
  readonly ref: string;
  readonly at: string;
  readonly component: string;
  readonly targets: readonly string[] | undefined;
  readonly origin: V3;
  readonly u: V3;
  readonly v: V3;
  readonly n: V3;
  readonly sizeU: number;
  readonly sizeV: number;
  readonly step: number;
  readonly grid: Grid;
  readonly clipped: number;
}

export type DetailingResolver = (id: string) => {
  manifest: Manifest;
  fn: (grid: Grid, parameters: Record<string, unknown>, at: string) => unknown;
};

interface Face {
  readonly part: string;
  readonly component: string;
  readonly box: number;
  readonly face: FaceName;
  readonly n: V3;
  /** Plane coordinate along the normal axis, and the rectangle in the two other axes (integer cm). */
  readonly plane: number;
  readonly axis: number;
  readonly ub: number;
  readonly vb: number;
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
  readonly base: RGB;
}

function prepareEffects(
  flat: FlatAsset,
  detailing: DetailingResolver,
  diagnostics: Diagnostic[],
): PreparedEffect[] {
  const out: PreparedEffect[] = [];
  let totalCells = 0;
  flat.effects.forEach((e, order) => {
    const i = e.region.lastIndexOf(":");
    const ref =
      i < 0
        ? `${e.component}:${e.region}`
        : `${e.component}/${e.region.slice(0, i)}:${e.region.slice(i + 1)}`;
    const at = `${e.component}:${e.region} ${e.use}`;
    const region = flat.regions.find((r) => r.ref === ref);
    if (!region)
      throw new AuthoringError(
        "appearance.unknown-region",
        `effect targets unknown region '${ref}'`,
        e.component,
      );
    if (region.spec.kind !== "planar_region")
      throw new AuthoringError(
        "appearance.not-planar",
        `region '${ref}' is a ${region.spec.kind}; surface effects need a planar_region`,
        e.component,
      );
    const step = region.spec.stepCm;
    if (!step)
      throw new AuthoringError(
        "appearance.no-step",
        `planar region '${ref}' needs step_cm (1, 10 or 100) to be a cell lattice`,
        e.component,
      );
    const sizeU = region.spec.size[0];
    const sizeV = region.spec.size[1];
    if (sizeU % step !== 0 || sizeV % step !== 0)
      throw new AuthoringError(
        "appearance.not-cell-aligned",
        `region '${ref}' is ${sizeU}x${sizeV} cm, not whole ${step} cm cells`,
        e.component,
      );
    const width = sizeU / step;
    const height = sizeV / step;
    totalCells += width * height;
    if (width * height > MAX_REGION_CELLS || totalCells > 4 * MAX_REGION_CELLS)
      throw new AuthoringError(
        "appearance.too-large",
        `region '${ref}' has ${width}x${height} cells; the limit is ${MAX_REGION_CELLS} per region (${4 * MAX_REGION_CELLS} per model)`,
        e.component,
      );
    const op = detailing(e.use);
    const bound = bindOperation(
      op.manifest,
      (e.parameters ?? {}) as Record<string, Json>,
      at,
    );
    const grid = newGrid(width, height, step);
    op.fn(grid, bound, at);
    const R = region.frame.r;
    out.push({
      order,
      ref,
      at,
      component: region.component,
      targets: region.spec.targets,
      origin: region.frame.t,
      u: rotVec(R, [1, 0, 0]),
      v: rotVec(R, [0, 1, 0]),
      n: rotVec(R, [0, 0, 1]),
      sizeU,
      sizeV,
      step,
      grid,
      clipped: (grid as unknown as { clipped?: number }).clipped ?? 0,
    });
    const clipped = (grid as unknown as { clipped?: number }).clipped ?? 0;
    if (clipped > 0)
      diagnostics.push({
        severity: "warning",
        code: "appearance.clipped",
        message: `${clipped} cell(s) of '${ref}' fell outside the region and were clipped`,
        path: ref,
      });
  });
  return out;
}

/** Every outward box face of the planned asset, in the asset frame (integer cm). */
function planFaces(
  plan: RealizationPlan,
  parts: ReadonlyMap<string, PartInfo>,
  colorOf: (id: string) => RGB,
): Face[] {
  const faces: Face[] = [];
  const inst = plan.instances[0];
  if (!inst) return faces;
  for (const part of inst.parts) {
    const info = parts.get(part.name);
    if (!info) continue;
    const bone = inst.bones.find((b) => b.name === part.bone);
    if (!bone) continue;
    const frame = compose(bone.frame, frameOf(part.position, part.rotation));
    part.boxes.forEach((box, boxIdx) => {
      for (const face of FACE_NAMES) {
        const w = apply({ r: frame.r, t: [0, 0, 0] }, DIRECTION[face]);
        const n: V3 = [Math.round(w[0]), Math.round(w[1]), Math.round(w[2])];
        const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
        const sign = n[axis] as number;
        const [la, hi] = AXIS_OF[face];
        const pts: V3[] = [];
        for (let bits = 0; bits < 8; bits++) {
          const bit = [(bits >> 2) & 1, (bits >> 1) & 1, bits & 1];
          if (bit[la] !== hi) continue;
          const local = [0, 1, 2].map(
            (a) => (bit[a] ? box.hi[a] : box.lo[a]) as number,
          ) as unknown as Vec3;
          const p = apply(frame, local);
          const cm = [p[0] * 100, p[1] * 100, p[2] * 100];
          if (cm.some((x) => Math.abs(x - Math.round(x)) > 1e-6))
            throw new AuthoringError(
              "appearance.off-lattice",
              `part '${part.name}' is not on the centimeter lattice`,
            );
          pts.push(cm.map(Math.round) as unknown as V3);
        }
        const [ub, vb] =
          sign > 0
            ? [(axis + 1) % 3, (axis + 2) % 3]
            : [(axis + 2) % 3, (axis + 1) % 3];
        const us = pts.map((p) => p[ub] as number);
        const vs = pts.map((p) => p[vb] as number);
        faces.push({
          part: part.name,
          component: info.component,
          box: boxIdx,
          face,
          n,
          plane: (pts[0] as V3)[axis] as number,
          axis,
          ub,
          vb,
          u0: Math.min(...us),
          u1: Math.max(...us),
          v0: Math.min(...vs),
          v1: Math.max(...vs),
          base: colorOf(box.material),
        });
      }
    });
  }
  return faces;
}

const faceCorner = (f: Face, u: number, v: number): V3 => {
  const p: [number, number, number] = [0, 0, 0];
  p[f.axis] = f.plane;
  p[f.ub] = u;
  p[f.vb] = v;
  return p;
};

/** Region-space extents of a face and whether the face lies on the region plane and faces outward the same way. */
function touches(e: PreparedEffect, f: Face): boolean {
  if (e.n[0] !== f.n[0] || e.n[1] !== f.n[1] || e.n[2] !== f.n[2]) return false;
  if (dot(e.n, faceCorner(f, f.u0, f.v0)) !== dot(e.n, e.origin)) return false;
  if (!targeted(e.component, e.targets, f.component)) return false;
  const cs = [faceCorner(f, f.u0, f.v0), faceCorner(f, f.u1, f.v1)];
  const rel = cs.map((c) => [
    dot(e.u, [c[0] - e.origin[0], c[1] - e.origin[1], c[2] - e.origin[2]]),
    dot(e.v, [c[0] - e.origin[0], c[1] - e.origin[1], c[2] - e.origin[2]]),
  ]);
  const ru0 = Math.min(rel[0]![0]!, rel[1]![0]!);
  const ru1 = Math.max(rel[0]![0]!, rel[1]![0]!);
  const rv0 = Math.min(rel[0]![1]!, rel[1]![1]!);
  const rv1 = Math.max(rel[0]![1]!, rel[1]![1]!);
  return ru1 > 0 && rv1 > 0 && ru0 < e.sizeU && rv0 < e.sizeV;
}

export function prepareAppearance(
  flat: FlatAsset,
  parts: readonly PartInfo[],
  plan: RealizationPlan,
  colorOfMaterial: (id: string) => RGB,
  detailing: DetailingResolver,
  diagnostics: Diagnostic[],
): Appearance {
  const effects = prepareEffects(flat, detailing, diagnostics);
  if (effects.length === 0) return { patches: [], bindings: [], report: [] };
  const info = new Map(parts.map((p) => [p.part, p]));
  const faces = planFaces(plan, info, colorOfMaterial);
  const patches: Patch[] = [];
  const bindings: Binding[] = [];
  const report: Appearance["report"][number][] = [];
  let totalBytes = 0;
  const touched = new Set<number>();
  for (const f of faces) {
    const hit = effects.filter((e) => touches(e, f));
    if (hit.length === 0) continue;
    for (const e of hit) touched.add(e.order);
    const extU = f.u1 - f.u0;
    const extV = f.v1 - f.v0;
    // Finest permitted step among the touching regions; coarser only if every lattice boundary aligns.
    let step = Math.min(...hit.map((e) => e.step));
    const aligned = (s: number): boolean =>
      extU % s === 0 &&
      extV % s === 0 &&
      hit.every((e) =>
        [faceCorner(f, f.u0, f.v0), faceCorner(f, f.u1, f.v1)].every((c) => {
          const d: V3 = [
            c[0] - e.origin[0],
            c[1] - e.origin[1],
            c[2] - e.origin[2],
          ];
          return dot(e.u, d) % s === 0 && dot(e.v, d) % s === 0;
        }),
      );
    if (step > 1 && !aligned(step)) step = 1;
    const width = extU / step;
    const height = extV / step;
    if (width * height > MAX_PATCH_CELLS)
      throw new AuthoringError(
        "appearance.too-large",
        `face ${f.face} of '${f.part}' needs ${width}x${height} cells (limit ${MAX_PATCH_CELLS})`,
        f.component,
      );
    totalBytes += width * height * 4;
    if (totalBytes > MAX_APPEARANCE_BYTES)
      throw new AuthoringError(
        "appearance.budget",
        `decoded appearance data would exceed ${MAX_APPEARANCE_BYTES} bytes`,
        f.component,
      );
    const rgba = new Uint8Array(width * height * 4);
    let marked = 0;
    const cm: [number, number, number] = [0, 0, 0];
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const cu = f.u0 + (i + 0.5) * step;
        const cv = f.v0 + (j + 0.5) * step;
        cm[f.axis] = f.plane;
        cm[f.ub] = cu;
        cm[f.vb] = cv;
        let cur = f.base;
        let wrote = false;
        for (const e of hit) {
          const d: V3 = [
            cm[0] - e.origin[0],
            cm[1] - e.origin[1],
            cm[2] - e.origin[2],
          ];
          const ru = dot(e.u, d);
          const rv = dot(e.v, d);
          if (ru < 0 || rv < 0 || ru >= e.sizeU || rv >= e.sizeV) continue;
          const k =
            Math.floor(rv / e.step) * e.grid.width + Math.floor(ru / e.step);
          if (!e.grid.marked[k]) continue;
          cur = applyCell(e.grid, k, cur);
          wrote = true;
        }
        if (!wrote) continue;
        const o = (j * width + i) * 4;
        rgba[o] = cur[0];
        rgba[o + 1] = cur[1];
        rgba[o + 2] = cur[2];
        rgba[o + 3] = 255;
        marked++;
      }
    const id = `patch${patches.length}`;
    patches.push({
      id,
      region: `${f.part}#${f.box} ${f.face}`,
      origin: faceCorner(f, f.u0, f.v0),
      u: unit(f.ub, 1),
      v: unit(f.vb, 1),
      normal: f.n,
      width,
      height,
      stepCm: step,
      rgba,
    });
    bindings.push({ part: f.part, box: f.box, face: f.face, patch: id });
    report.push({
      part: f.part,
      component: f.component,
      box: f.box,
      face: f.face,
      patch: id,
      stepCm: step,
      cells: width * height,
      marked,
      regions: hit.map((e) => e.ref),
    });
  }
  for (const e of effects)
    if (!touched.has(e.order))
      throw new AuthoringError(
        "appearance.no-target",
        `effect '${e.at}' on region '${e.ref}' covers no face of its target components; effects need at least one targeted face on the region plane`,
        e.component,
      );
  return { patches, bindings, report };
}
