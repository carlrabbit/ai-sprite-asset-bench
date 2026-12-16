// Appearance preparation. Every authored effect is prepared once on its own region lattice and bound
// to the planned physical faces it touches. Nothing is allocated or traversed per face cell, nothing
// is split for texture, and occupancy, partitions, coverage and depth never change.

import { bindSchema } from "../author/config";
import type { DetailingDef } from "../author/physical";
import { fitsBase64 } from "../domain/representation";
import type { RealizationPlan } from "../realize/plan";
import { newGrid } from "./effects";
import {
  FACE_NAMES,
  type FaceName,
  type FaceRect,
  faceRect,
  intersects,
  restFrames,
} from "./faces";
import type { PartInfo } from "./lower";
import type { FlatAsset } from "./model";
import { encodeCells, markedCells, type RegionalLayer } from "./regional";
import { rotVec } from "./spatial";
import { AuthoringError, type Diagnostic } from "./types";

export { FACE_NAMES, type FaceName } from "./faces";
export type { RegionalLayer } from "./regional";

export interface Binding {
  /** DSL part. */
  readonly part: string;
  /** Index of the box inside the part's merged plan boxes. */
  readonly box: number;
  readonly face: FaceName;
  /** Ids of the layers touching this face, in authored order. */
  readonly layers: readonly string[];
}
export interface Appearance {
  readonly layers: readonly RegionalLayer[];
  readonly bindings: readonly Binding[];
  readonly report: {
    readonly layers: readonly {
      readonly id: string;
      /** Qualified region ref of the authored effect. */
      readonly region: string;
      readonly component: string;
      readonly stepCm: number;
      readonly width: number;
      readonly height: number;
      readonly cells: number;
      readonly marked: number;
      /** Physical faces this layer is bound to. */
      readonly faces: number;
    }[];
    readonly faces: readonly {
      readonly part: string;
      readonly component: string;
      readonly box: number;
      readonly face: FaceName;
      readonly layers: readonly string[];
    }[];
    readonly totals: {
      readonly layers: number;
      readonly cells: number;
      readonly bytes: number;
      readonly boundFaces: number;
    };
  };
}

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
  readonly ref: string;
  readonly at: string;
  readonly component: string;
  readonly targets: readonly string[] | undefined;
  readonly layer: RegionalLayer;
}

export type DetailingResolver = (id: string) => DetailingDef;

interface Face extends FaceRect {
  readonly part: string;
  readonly component: string;
  readonly box: number;
  readonly face: FaceName;
}

function prepareEffects(
  flat: FlatAsset,
  detailing: DetailingResolver,
  diagnostics: Diagnostic[],
): PreparedEffect[] {
  const out: PreparedEffect[] = [];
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
        `planar region '${ref}' needs stepCm (1, 10 or 100) to be a cell lattice`,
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
    if (!fitsBase64(width * height * 4))
      throw new AuthoringError(
        "appearance.too-large",
        `region '${ref}' has ${width}x${height} cells, more than one layer can carry as base64 text`,
        e.component,
      );
    const op = detailing(e.use);
    const bound = bindSchema(op.config, e.parameters, `${at} <${e.use}>`);
    const grid = newGrid(width, height, step);
    op.run(grid, bound, at);
    const R = region.frame.r;
    out.push({
      ref,
      at,
      component: region.component,
      targets: region.spec.targets,
      layer: {
        id: `layer${order}`,
        region: ref,
        origin: region.frame.t,
        u: rotVec(R, [1, 0, 0]),
        v: rotVec(R, [0, 1, 0]),
        width,
        height,
        stepCm: step,
        cells: encodeCells(grid),
      },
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

/** Every outward box face of the planned asset in asset rest coordinates (integer cm). */
function planFaces(
  plan: RealizationPlan,
  parts: ReadonlyMap<string, PartInfo>,
): Face[] {
  const faces: Face[] = [];
  const inst = plan.instances[0];
  if (!inst) return faces;
  const frames = restFrames(inst);
  for (const part of inst.parts) {
    const info = parts.get(part.name);
    const bone = frames.get(part.bone);
    if (!info || !bone) continue;
    part.boxes.forEach((box, boxIdx) => {
      for (const face of FACE_NAMES)
        faces.push({
          part: part.name,
          component: info.component,
          box: boxIdx,
          face,
          ...faceRect(bone, part, box, face),
        });
    });
  }
  return faces;
}

export function prepareAppearance(
  flat: FlatAsset,
  parts: readonly PartInfo[],
  plan: RealizationPlan,
  detailing: DetailingResolver,
  diagnostics: Diagnostic[],
): Appearance {
  const effects = prepareEffects(flat, detailing, diagnostics);
  const info = new Map(parts.map((p) => [p.part, p]));
  const faces = effects.length > 0 ? planFaces(plan, info) : [];
  const bindings: Binding[] = [];
  const bound: Appearance["report"]["faces"][number][] = [];
  const count = new Map<string, number>();
  for (const f of faces) {
    const hit = effects.filter(
      (e) =>
        targeted(e.component, e.targets, f.component) && intersects(e.layer, f),
    );
    if (hit.length === 0) continue;
    const layers = hit.map((e) => e.layer.id);
    for (const id of layers) count.set(id, (count.get(id) ?? 0) + 1);
    const at = { part: f.part, box: f.box, face: f.face, layers };
    bindings.push(at);
    bound.push({ ...at, component: f.component });
  }
  for (const e of effects)
    if (!count.has(e.layer.id))
      throw new AuthoringError(
        "appearance.no-target",
        `effect '${e.at}' on region '${e.ref}' covers no face of its target components; effects need at least one targeted face on the region plane`,
        e.component,
      );
  const layers = effects.map((e) => e.layer);
  const cells = layers.reduce((n, l) => n + l.width * l.height, 0);
  return {
    layers,
    bindings,
    report: {
      layers: effects.map((e) => ({
        id: e.layer.id,
        region: e.ref,
        component: e.component,
        stepCm: e.layer.stepCm,
        width: e.layer.width,
        height: e.layer.height,
        cells: e.layer.width * e.layer.height,
        marked: markedCells(e.layer),
        faces: count.get(e.layer.id) ?? 0,
      })),
      faces: bound,
      totals: {
        layers: layers.length,
        cells,
        bytes: cells * 4,
        boundFaces: bindings.length,
      },
    },
  };
}
