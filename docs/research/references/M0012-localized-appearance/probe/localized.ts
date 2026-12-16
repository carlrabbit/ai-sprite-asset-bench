// M0012 Step 1 research probe: candidate A's logical representation. One entry per authored effect,
// holding only that effect's region lattice; surface color is an ordered fold evaluated at a sample
// point. No face-sized storage. Reuses the product effect operations (unchanged) to fill grids.

import { bindSchema } from "../../../../../src/author/config";
import type { Authored } from "../../../../../src/authoring/asset";
import { resolveFaces } from "../../../../../src/authoring/faces";
import {
  applyCell,
  type Grid,
  newGrid,
  type RGB,
} from "../../../../../src/authoring/effects";
import type { LoadedRegistry } from "../../../../../src/authoring/registry";
import { rotVec, type V3 } from "../../../../../src/authoring/spatial";
import { validateWire } from "../../../../../src/authoring/wire";

export interface Layer {
  readonly ref: string;
  readonly origin: V3;
  readonly u: V3;
  readonly v: V3;
  readonly n: V3;
  readonly sizeU: number;
  readonly sizeV: number;
  readonly step: number;
  readonly grid: Grid;
}

export function localize(reg: LoadedRegistry, a: Authored): Layer[] {
  return a.flat.effects.map((e) => {
    const i = e.region.lastIndexOf(":");
    const ref =
      i < 0
        ? `${e.component}:${e.region}`
        : `${e.component}/${e.region.slice(0, i)}:${e.region.slice(i + 1)}`;
    const region = a.flat.regions.find((r) => r.ref === ref);
    if (!region || !region.spec.stepCm) throw new Error(`no region ${ref}`);
    const [sizeU, sizeV] = region.spec.size as [number, number];
    const step = region.spec.stepCm;
    const grid = newGrid(sizeU / step, sizeV / step, step);
    const op = reg.operation("detailing", e.use).def;
    op.run(grid, bindSchema(op.config, e.parameters, ref), ref);
    const R = region.frame.r;
    return {
      ref,
      origin: region.frame.t,
      u: rotVec(R, [1, 0, 0]),
      v: rotVec(R, [0, 1, 0]),
      n: rotVec(R, [0, 0, 1]),
      sizeU,
      sizeV,
      step,
      grid,
    };
  });
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Ordered fold at an asset-frame cm point of a face; `undefined` = untouched (inherit base). */
export function sample(
  layers: readonly Layer[],
  p: V3,
  base: RGB,
): RGB | undefined {
  let cur = base;
  let wrote = false;
  for (const l of layers) {
    const d: V3 = [
      p[0] - l.origin[0],
      p[1] - l.origin[1],
      p[2] - l.origin[2],
    ];
    const ru = dot(l.u, d);
    const rv = dot(l.v, d);
    if (ru < 0 || rv < 0 || ru >= l.sizeU || rv >= l.sizeV) continue;
    const k = Math.floor(rv / l.step) * l.grid.width + Math.floor(ru / l.step);
    if (!l.grid.marked[k]) continue;
    cur = applyCell(l.grid, k, cur);
    wrote = true;
  }
  return wrote ? cur : undefined;
}

/** Binding of one physical box face: corner bits -> asset cm, and the ordered layers touching it. */
export interface FaceBinding {
  readonly instance: string;
  readonly part: string;
  readonly box: number;
  readonly face: string;
  readonly corners: Record<string, V3>;
  readonly layers: number[];
}

/**
 * Bindings for every face the product currently binds (targeting and plane tests are taken from the
 * product result), with the layers on that plane whose region is one of the face's regions.
 */
export function bindings(a: Authored, layers: readonly Layer[]): FaceBinding[] {
  if (!a.wire) return [];
  const decoded = validateWire(a.wire);
  if (!decoded.ok) throw new Error(decoded.error);
  const faces = resolveFaces(decoded.value, a.plan);
  if (!faces.ok) throw new Error(faces.error);
  const patches = new Map(a.appearance.patches.map((p) => [p.id, p]));
  return faces.faces.map((f) => {
    const patch = patches.get(f.patch);
    const report = a.appearance.report.find((r) => r.patch === f.patch);
    if (!patch || !report) throw new Error(`no patch ${f.patch}`);
    const corners: Record<string, V3> = {};
    for (const [bits, [s, t]] of f.corners)
      corners[bits] = [0, 1, 2].map((k) =>
        Math.round(
          (patch.origin[k] as number) +
            (patch.u[k] as number) * s * patch.width * patch.stepCm +
            (patch.v[k] as number) * t * patch.height * patch.stepCm,
        ),
      ) as unknown as V3;
    return {
      instance: f.instance,
      part: f.part,
      box: f.boxIndex,
      face: f.face,
      corners,
      layers: layers
        .map((l, i) => ({ l, i }))
        .filter(
          ({ l }) =>
            report.regions.includes(l.ref) &&
            dot(l.n, patch.normal) === 1 &&
            dot(l.n, l.origin) === dot(l.n, patch.origin),
        )
        .map((x) => x.i),
    };
  });
}

/** Cells and raw bytes a localized representation stores (grids only). */
export const layerCells = (layers: readonly Layer[]): number =>
  layers.reduce((n, l) => n + l.grid.width * l.grid.height, 0);
