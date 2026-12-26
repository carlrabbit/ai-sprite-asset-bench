// Appearance preparation. Every authored effect is prepared once on its own region lattice and bound
// to the planned physical faces it touches, in each target part's own frame, where the lattice must
// lie on whole centimeters along the part's axes. Placement and motion therefore carry detail with
// the geometry. Nothing is allocated or traversed per face cell, nothing is split for texture, and
// occupancy, partitions, coverage and depth never change.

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
} from "./faces";
import type { PartInfo } from "./lower";
import type { FlatAsset } from "./model";
import {
  encodeCells,
  type LayerMap,
  markedCells,
  type RegionalLayer,
} from "./regional";
import {
  compose,
  type Frame,
  IDENTITY_FRAME,
  invert,
  rotVec,
  type V3,
} from "./spatial";
import { AuthoringError, type Diagnostic } from "./types";

export { FACE_NAMES, type FaceName } from "./faces";
export type { LayerMap, RegionalLayer } from "./regional";

export interface Binding {
  /** DSL part. */
  readonly part: string;
  /** Index of the box inside the part's merged plan boxes. */
  readonly box: number;
  readonly face: FaceName;
  /** The layers touching this face, in authored order, placed in the part's local frame. */
  readonly layers: readonly (LayerMap & { readonly layer: string })[];
}
export interface Skipped {
  readonly component: string;
  readonly reason: string;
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
      /** Targeted components whose own axes the region lattice does not align with. */
      readonly skipped?: readonly Skipped[];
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
  /** The region frame inside its owning component. */
  readonly frame: Frame;
  readonly layer: RegionalLayer;
  /** True when a cell is replaced by a color that is not a neutral gray. */
  readonly colored: boolean;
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
    const colored = grid.cur.some(
      ([r, g, b], k) => grid.marked[k] === 1 && !(r === g && g === b),
    );
    out.push({
      ref,
      at,
      component: region.component,
      targets: region.spec.targets,
      frame: region.spec.frame,
      layer: {
        id: `layer${order}`,
        region: ref,
        width,
        height,
        stepCm: step,
        cells: encodeCells(grid),
      },
      colored,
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

/** Every outward box face of the planned asset, each in its part's local frame (integer cm). */
function planFaces(
  plan: RealizationPlan,
  parts: ReadonlyMap<string, PartInfo>,
): Face[] {
  const faces: Face[] = [];
  const inst = plan.instances[0];
  if (!inst) return faces;
  for (const part of inst.parts) {
    const info = parts.get(part.name);
    if (!info) continue;
    part.boxes.forEach((box, boxIdx) => {
      for (const face of FACE_NAMES)
        faces.push({
          part: part.name,
          component: info.component,
          box: boxIdx,
          face,
          ...faceRect(part, box, face),
        });
    });
  }
  return faces;
}

type Relative =
  | { readonly map: LayerMap; readonly reason?: undefined }
  | { readonly map?: undefined; readonly reason: string };

/**
 * A region lattice seen from a part's component, composed below their common ancestor so that
 * whatever places or turns the two together cancels before any rounding. Eligible only as whole
 * centimeters along the component's own axes.
 */
function relativeMaps(flat: FlatAsset) {
  const local = new Map(flat.components.map((c) => [c.path, c.local]));
  const below = (path: string, depth: number): Frame => {
    const segments = path.split("/");
    let frame = IDENTITY_FRAME;
    for (let n = depth + 1; n <= segments.length; n++)
      frame = compose(
        frame,
        local.get(segments.slice(0, n).join("/")) ?? IDENTITY_FRAME,
      );
    return frame;
  };
  const cache = new Map<string, Relative>();
  return (effect: PreparedEffect, component: string): Relative => {
    const key = `${effect.layer.id}|${component}`;
    const have = cache.get(key);
    if (have) return have;
    const a = effect.component.split("/");
    const b = component.split("/");
    let shared = 0;
    while (shared < a.length && shared < b.length && a[shared] === b[shared])
      shared++;
    const f = compose(
      invert(below(component, shared)),
      compose(below(effect.component, shared), effect.frame),
    );
    const axis = (v: V3): V3 | null => {
      const d = rotVec(f.r, v);
      return d.every((x) => Math.abs(x - Math.round(x)) <= 1e-9)
        ? (d.map((x) => Math.round(x) || 0) as unknown as V3)
        : null;
    };
    const u = axis([1, 0, 0]);
    const v = axis([0, 1, 0]);
    const whole = f.t.every((x) => Math.abs(x - Math.round(x)) <= 1e-6);
    const found: Relative = !(u && v)
      ? {
          reason:
            "the region is turned against the part's axes by other than a whole quarter turn",
        }
      : !whole
        ? {
            reason: `the region origin is [${f.t.map((x) => Math.round(x * 1e4) / 1e4).join(", ")}] cm in the part's frame, not whole centimeters`,
          }
        : {
            map: {
              origin: f.t.map((x) => Math.round(x) || 0) as unknown as V3,
              u,
              v,
            },
          };
    cache.set(key, found);
    return found;
  };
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
  const relative = relativeMaps(flat);
  const bindings: Binding[] = [];
  const tintable = new Set(
    plan.materials.filter((m) => m.recolorable).map((m) => m.id),
  );
  const boxes = new Map(
    (plan.instances[0]?.parts ?? []).map((p) => [p.name, p.boxes]),
  );
  const bound: Appearance["report"]["faces"][number][] = [];
  const count = new Map<string, number>();
  const skipped = new Map<string, Map<string, string>>();
  for (const f of faces) {
    const layers: (LayerMap & { layer: string })[] = [];
    for (const e of effects) {
      if (!targeted(e.component, e.targets, f.component)) continue;
      const r = relative(e, f.component);
      if (!r.map) {
        const list = skipped.get(e.layer.id) ?? new Map<string, string>();
        list.set(f.component, r.reason);
        skipped.set(e.layer.id, list);
      } else if (intersects({ ...e.layer, ...r.map }, f))
        layers.push({ layer: e.layer.id, ...r.map });
    }
    if (layers.length === 0) continue;
    const material = boxes.get(f.part)?.[f.box]?.material;
    if (material !== undefined && tintable.has(material)) {
      const bad = effects.find(
        (e) => e.colored && layers.some((l) => l.layer === e.layer.id),
      );
      if (bad)
        throw new AuthoringError(
          "appearance.colored-on-recolorable",
          `effect '${bad.at}' on region '${bad.ref}' replaces cells with a color that is not neutral gray and reaches a recolorable surface of '${f.component || "(root)"}'; use gray or brighten/darken there, and put colored decoration on its own non-recolorable geometry`,
          bad.component,
        );
    }
    for (const l of layers) count.set(l.layer, (count.get(l.layer) ?? 0) + 1);
    const at = { part: f.part, box: f.box, face: f.face };
    bindings.push({ ...at, layers });
    bound.push({
      ...at,
      layers: layers.map((l) => l.layer),
      component: f.component,
    });
  }
  const skippedOf = (id: string): Skipped[] =>
    [...(skipped.get(id) ?? [])].map(([component, reason]) => ({
      component,
      reason,
    }));
  for (const e of effects) {
    const out = skippedOf(e.layer.id);
    const why = out.map((s) => `${s.component}: ${s.reason}`).join("; ");
    if (!count.has(e.layer.id))
      throw new AuthoringError(
        "appearance.no-target",
        `effect '${e.at}' on region '${e.ref}' covers no face of its target components; effects need at least one targeted face on the region plane, on the part's own centimeter lattice${why ? ` (${why})` : ""}`,
        e.component,
      );
    if (out.length > 0)
      diagnostics.push({
        severity: "warning",
        code: "appearance.skipped-target",
        message: `'${e.ref}' is not applied to ${out.length} targeted component(s): ${why}`,
        path: e.ref,
        details: out,
      });
  }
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
        ...(skipped.has(e.layer.id) ? { skipped: skippedOf(e.layer.id) } : {}),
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
