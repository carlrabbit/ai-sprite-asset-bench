// Appearance preparation: authored planar regions and ordered effects become sparse RGBA cell
// patches plus bindings to exact physical piece faces. Occupancy, partitions and depth never change.

import { EFFECTS, type Grid, type RGB } from "./effects";
import type { AssetPiece, FlatAsset } from "./model";
import { rotVec, type V3 } from "./spatial";
import { AuthoringError, type Diagnostic, type Json } from "./types";

/** Piece-local outward directions, named after the native cube faces (+X east, +Y up, +Z south). */
export type FaceName = "east" | "west" | "up" | "down" | "south" | "north";
const FACE_OF: Readonly<Record<string, FaceName>> = {
  "1,0,0": "east",
  "-1,0,0": "west",
  "0,1,0": "up",
  "0,-1,0": "down",
  "0,0,1": "south",
  "0,0,-1": "north",
};

export const MAX_PATCH_CELLS = 4096 * 4096;
export const MAX_APPEARANCE_BYTES = 128 * 1024 * 1024;

export interface Patch {
  readonly id: string;
  /** Qualified region reference the patch was authored on. */
  readonly region: string;
  /** Asset-frame (root bone) integer cm. */
  readonly origin: V3;
  readonly u: V3;
  readonly v: V3;
  readonly normal: V3;
  readonly width: number;
  readonly height: number;
  readonly stepCm: number;
  /** width*height*4, row j=0 is the region origin row (V up). alpha 0 = inherit. */
  readonly rgba: Uint8Array;
}
export interface Binding {
  /** DSL part of the piece. */
  readonly part: string;
  readonly face: FaceName;
  readonly patch: string;
  /** Provenance for inspection. */
  readonly piece: number;
}
export interface Appearance {
  readonly patches: readonly Patch[];
  readonly bindings: readonly Binding[];
  readonly report: readonly {
    region: string;
    patch: string;
    cells: number;
    marked: number;
    covered: number;
    faces: number;
    clipped: number;
  }[];
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const axis = (v: V3): number => (v[0] !== 0 ? 0 : v[1] !== 0 ? 1 : 2);

/** Target membership: `targets` are child paths relative to the declaring component (descendants included). */
function targeted(
  declPath: string,
  targets: readonly string[] | undefined,
  piece: AssetPiece,
): boolean {
  if (!targets || targets.length === 0) return piece.component === declPath;
  return targets.some((t) => {
    const full = t === "" || t === "." ? declPath : `${declPath}/${t}`;
    return piece.component === full || piece.component.startsWith(`${full}/`);
  });
}

export function prepareAppearance(
  flat: FlatAsset,
  partOf: readonly string[],
  colorOf: (material: string) => string,
  diagnostics: Diagnostic[],
): Appearance {
  const patches: Patch[] = [];
  const bindings: Binding[] = [];
  const report: Appearance["report"][number][] = [];
  const bound = new Map<string, string>();
  const rgb = (m: string): RGB => {
    const c = colorOf(m);
    return [
      parseInt(c.slice(1, 3), 16),
      parseInt(c.slice(3, 5), 16),
      parseInt(c.slice(5, 7), 16),
    ];
  };
  let totalBytes = 0;
  const byRegion = new Map<string, (typeof flat.effects)[number][]>();
  for (const e of flat.effects) {
    const i = e.region.lastIndexOf(":");
    const ref =
      i < 0
        ? `${e.component}:${e.region}`
        : `${e.component}/${e.region.slice(0, i)}:${e.region.slice(i + 1)}`;
    const list = byRegion.get(ref) ?? [];
    list.push(e);
    byRegion.set(ref, list);
  }
  for (const [ref, effects] of byRegion) {
    const region = flat.regions.find((r) => r.ref === ref);
    const first = effects[0] as (typeof effects)[number];
    if (!region)
      throw new AuthoringError(
        "appearance.unknown-region",
        `effect targets unknown region '${ref}'`,
        first.component,
      );
    if (region.spec.kind !== "planar_region")
      throw new AuthoringError(
        "appearance.not-planar",
        `region '${ref}' is a ${region.spec.kind}; surface effects need a planar_region`,
        first.component,
      );
    if (!region.spec.stepCm)
      throw new AuthoringError(
        "appearance.no-step",
        `planar region '${ref}' needs step_cm (1, 10 or 100) to be a cell grid`,
        first.component,
      );
    const step = region.spec.stepCm;
    const width = region.spec.size[0] / step;
    const height = region.spec.size[1] / step;
    if (width * height > MAX_PATCH_CELLS)
      throw new AuthoringError(
        "appearance.too-large",
        `region '${ref}' has ${width}x${height} cells, above the ${MAX_PATCH_CELLS} cell limit`,
        first.component,
      );
    const bytes = width * height * 4;
    totalBytes += bytes;
    if (totalBytes > MAX_APPEARANCE_BYTES)
      throw new AuthoringError(
        "appearance.budget",
        `decoded appearance data would exceed ${MAX_APPEARANCE_BYTES} bytes`,
        first.component,
      );
    const R = region.frame.r;
    const u = rotVec(R, [1, 0, 0]);
    const v = rotVec(R, [0, 1, 0]);
    const n = rotVec(R, [0, 0, 1]);
    const t = region.frame.t;
    const plane = dot(n, t);
    const nAxis = axis(n);
    const nPositive = dot(n, [1, 1, 1]) > 0;
    const declPath = region.component;
    const base: (RGB | null)[] = new Array(width * height).fill(null);
    const faces: { piece: number; face: FaceName }[] = [];
    flat.pieces.forEach((p, i) => {
      if (!targeted(declPath, region.spec.targets, p)) return;
      const coord = nPositive ? p.box.max[nAxis]! : p.box.min[nAxis]!;
      if (coord !== plane) return;
      // Face rectangle in region cm.
      const c0 = sub3(p.box.min, t);
      const c1 = sub3(p.box.max, t);
      const us = [dot(u, c0), dot(u, c1)];
      const vs = [dot(v, c0), dot(v, c1)];
      const u0 = Math.min(us[0]!, us[1]!),
        u1 = Math.max(us[0]!, us[1]!);
      const v0 = Math.min(vs[0]!, vs[1]!),
        v1 = Math.max(vs[0]!, vs[1]!);
      const disjoint =
        u1 <= 0 ||
        v1 <= 0 ||
        u0 >= region.spec.size[0] ||
        v0 >= region.spec.size[1];
      if (disjoint) return;
      if (
        u0 < 0 ||
        v0 < 0 ||
        u1 > region.spec.size[0] ||
        v1 > region.spec.size[1]
      )
        throw new AuthoringError(
          "appearance.partial-face",
          `piece '${p.component}.${p.key}' face [${u0},${u1})x[${v0},${v1}) cm is only partly inside region '${ref}' (${region.spec.size[0]}x${region.spec.size[1]} cm); detail applies to whole faces`,
          p.component,
        );
      // The face direction in piece-local coordinates: R^T * n.
      const rt = p.frame.r;
      const local: V3 = [
        dot([rt[0], rt[3], rt[6]], n),
        dot([rt[1], rt[4], rt[7]], n),
        dot([rt[2], rt[5], rt[8]], n),
      ];
      const face = FACE_OF[local.join(",")];
      if (!face)
        throw new AuthoringError(
          "appearance.bad-face",
          `piece '${p.component}.${p.key}' face direction ${local.join(",")} is not axis aligned`,
          p.component,
        );
      const bk = `${partOf[i]}|${face}`;
      if (bound.has(bk))
        throw new AuthoringError(
          "appearance.double-bound",
          `face ${face} of '${p.component}.${p.key}' is claimed by regions '${bound.get(bk)}' and '${ref}'`,
          p.component,
        );
      bound.set(bk, ref);
      faces.push({ piece: i, face });
      const base_ = rgb(p.material);
      // Cell centres covered by this face: cell k covers [k*step, (k+1)*step); a face is whole cells only when aligned.
      const ci0 = Math.floor(u0 / step),
        ci1 = Math.ceil(u1 / step);
      const cj0 = Math.floor(v0 / step),
        cj1 = Math.ceil(v1 / step);
      for (let j = cj0; j < cj1; j++)
        for (let k = ci0; k < ci1; k++) {
          const cu = (k + 0.5) * step,
            cv = (j + 0.5) * step;
          if (cu >= u0 && cu < u1 && cv >= v0 && cv < v1)
            base[j * width + k] = base_;
        }
    });
    if (faces.length === 0)
      throw new AuthoringError(
        "appearance.no-target",
        `region '${ref}' covers no face of its target components; effects need at least one targeted face on the region plane`,
        first.component,
      );
    const grid: Grid = {
      width,
      height,
      stepCm: step,
      base,
      cur: [...base],
      marked: new Uint8Array(width * height),
    };
    for (const e of effects) {
      const fn = EFFECTS[e.use];
      if (!fn)
        throw new AuthoringError(
          "appearance.unknown-effect",
          `unknown surface operation '${e.use}' (${Object.keys(EFFECTS).join(", ")})`,
          e.component,
        );
      fn(
        grid,
        (e.parameters ?? {}) as Record<string, Json>,
        `${e.component}:${e.region} ${e.use}`,
      );
    }
    const rgba = new Uint8Array(width * height * 4);
    let marked = 0;
    let covered = 0;
    for (let k = 0; k < width * height; k++) {
      if (base[k]) covered++;
      const c = grid.cur[k];
      if (!grid.marked[k] || !c) continue;
      rgba[k * 4] = c[0];
      rgba[k * 4 + 1] = c[1];
      rgba[k * 4 + 2] = c[2];
      rgba[k * 4 + 3] = 255;
      marked++;
    }
    const id = `patch${patches.length}`;
    const clipped = (grid as unknown as { clipped?: number }).clipped ?? 0;
    if (clipped > 0)
      diagnostics.push({
        severity: "warning",
        code: "appearance.clipped",
        message: `${clipped} cell(s) of '${ref}' fell outside the region and were clipped`,
        path: ref,
      });
    patches.push({
      id,
      region: ref,
      origin: t,
      u,
      v,
      normal: n,
      width,
      height,
      stepCm: step,
      rgba,
    });
    for (const f of faces)
      bindings.push({
        part: partOf[f.piece] as string,
        face: f.face,
        patch: id,
        piece: f.piece,
      });
    report.push({
      region: ref,
      patch: id,
      cells: width * height,
      marked,
      covered,
      faces: faces.length,
      clipped,
    });
  }
  return { patches, bindings, report };
}
