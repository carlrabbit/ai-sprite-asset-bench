// Selective inspection: frames of components and regions, and projection of an explicit asset-frame
// point through the selected production profile (the same camera used by previews and production).

import type { ResolvedModel } from "../dsl";
import { cameraBasis, dot, project } from "../preview/camera";
import type { FlatAsset } from "./model";
import { rotVec, type V3 } from "./spatial";
import { AuthoringError } from "./types";

export interface FrameReport {
  readonly origin_cm: V3;
  /** Region/component axes expressed in the asset frame. */
  readonly axes: { readonly u: V3; readonly v: V3; readonly n: V3 };
}

const axesOf = (r: Parameters<typeof rotVec>[0]): FrameReport["axes"] => ({
  u: rotVec(r, [1, 0, 0]),
  v: rotVec(r, [0, 1, 0]),
  n: rotVec(r, [0, 0, 1]),
});

export interface Selection {
  readonly components?: readonly string[];
  readonly regions?: readonly string[];
  readonly corners?: boolean;
}

/** Only the requested components/regions; unknown selections are errors that name the available ones. */
export function selectFrames(flat: FlatAsset, sel: Selection) {
  const comps = (sel.components ?? []).map((path) => {
    const c = flat.components.find((x) => x.path === path);
    if (!c)
      throw new AuthoringError(
        "inspect.unknown-component",
        `no component '${path}'; known: ${flat.components.map((x) => x.path).join(", ")}`,
      );
    return {
      path: c.path,
      ...(c.use ? { use: c.use } : {}),
      bounds: c.bounds ? { min: c.bounds.min, max: c.bounds.max } : null,
      frame: { origin_cm: c.frame.t as V3, axes: axesOf(c.frame.r) },
    };
  });
  const regs = (sel.regions ?? []).map((ref) => {
    const r = flat.regions.find((x) => x.ref === ref);
    if (!r)
      throw new AuthoringError(
        "inspect.unknown-region",
        `no region '${ref}'; known: ${flat.regions.map((x) => x.ref).join(", ")}`,
      );
    const axes = axesOf(r.frame.r);
    const [w, h] = r.spec.size;
    const at = (a: number, b: number): V3 => [
      r.frame.t[0] + axes.u[0] * a + axes.v[0] * b,
      r.frame.t[1] + axes.u[1] * a + axes.v[1] * b,
      r.frame.t[2] + axes.u[2] * a + axes.v[2] * b,
    ];
    return {
      ref: r.ref,
      kind: r.spec.kind,
      role: r.spec.role,
      size_cm: r.spec.size,
      frame: { origin_cm: r.frame.t as V3, axes },
      ...(sel.corners
        ? { corners_cm: [at(0, 0), at(w, 0), at(w, h), at(0, h)] }
        : {}),
    };
  });
  return { components: comps, regions: regs };
}

export interface ProfileView {
  readonly view: string;
  readonly azimuth: number;
  /** Origin-relative pixels (x right, y down) and camera-axis depth in meters (toward the camera positive). */
  readonly x: number;
  readonly y: number;
  readonly depth_m: number;
}

/** Project an asset-frame point (cm) through every view of the production with this name or id. */
export function projectPoint(
  model: ResolvedModel,
  profile: string,
  pointCm: V3,
): { profile: string; pixels_per_unit: number; views: ProfileView[] } {
  const prods = model.ofKind("production");
  const prod =
    prods.find((p) => p.id === profile) ??
    prods.find((p) => p.name === profile);
  if (!prod)
    throw new AuthoringError(
      "inspect.unknown-profile",
      `no production '${profile}'; available: ${prods.map((p) => p.id).join(", ")}`,
    );
  const m: V3 = [pointCm[0] / 100, pointCm[1] / 100, pointCm[2] / 100];
  const views = prod.views.map((v) => {
    const basis = cameraBasis(v.azimuth, prod.elevation);
    const q = project(m, [0, 0, 0], basis, prod.pixelsPerUnit);
    return {
      view: v.name,
      azimuth: v.azimuth,
      x: q.x,
      y: q.y,
      depth_m: dot(m, basis.C),
    };
  });
  return { profile: prod.id, pixels_per_unit: prod.pixelsPerUnit, views };
}
