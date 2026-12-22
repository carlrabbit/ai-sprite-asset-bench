// Selective inspection: frames of components and regions, and projection of an explicit asset-frame
// point through the selected production profile (the same camera used by previews and production).

import type { ResolvedModel } from "../domain";
import { mulVec } from "../domain/math";
import { cameraBasis, dot, project } from "../preview/camera";
import { resolveDeclarationId } from "../realize/plan";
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
}

const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Support designation of a box region: its local W = 0 face and the direction items rest toward. */
export interface SupportReport {
  readonly corners_cm: readonly V3[];
  /** Region +Z (into the volume): the direction items are placed along, away from the support face. */
  readonly normal: V3;
}

export interface RegionReport {
  readonly ref: string;
  readonly kind: string;
  readonly role: string;
  readonly size_cm: V3;
  readonly frame: FrameReport;
  /**
   * Actual geometry in the asset frame (integer cm): a box region's eight corners, a planar/face
   * region's four corners; absent for a frame. Corner order is documented in docs/PHYSICAL-AUTHORING.md.
   */
  readonly corners_cm?: readonly V3[];
  /** Planar/face regions: the outward surface normal (region +Z). */
  readonly normal?: V3;
  /** Box regions with an authored support face. */
  readonly support?: SupportReport;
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
      ...(c.intent ? { intent: c.intent } : {}),
      bounds: c.bounds ? { min: c.bounds.min, max: c.bounds.max } : null,
      frame: { origin_cm: c.frame.t as V3, axes: axesOf(c.frame.r) },
    };
  });
  const regs = (sel.regions ?? []).map((ref): RegionReport => {
    const r = flat.regions.find((x) => x.ref === ref);
    if (!r)
      throw new AuthoringError(
        "inspect.unknown-region",
        `no region '${ref}'; known: ${flat.regions.map((x) => x.ref).join(", ")}`,
      );
    const axes = axesOf(r.frame.r);
    const [w, h, d] = r.spec.size;
    // Region-local point -> asset frame.
    const at = (x: number, y: number, z: number): V3 =>
      add(r.frame.t, add(mul(axes.u, x), add(mul(axes.v, y), mul(axes.n, z))));
    const base = {
      ref: r.ref,
      kind: r.spec.kind,
      role: r.spec.role,
      size_cm: r.spec.size,
      frame: { origin_cm: r.frame.t as V3, axes },
    };
    switch (r.spec.kind) {
      case "box":
        return {
          ...base,
          corners_cm: [
            at(0, 0, 0),
            at(w, 0, 0),
            at(w, h, 0),
            at(0, h, 0),
            at(0, 0, d),
            at(w, 0, d),
            at(w, h, d),
            at(0, h, d),
          ],
          ...(r.spec.support
            ? {
                support: {
                  corners_cm: [
                    at(0, 0, 0),
                    at(w, 0, 0),
                    at(w, h, 0),
                    at(0, h, 0),
                  ],
                  normal: axes.n,
                },
              }
            : {}),
        };
      case "planar_region":
      case "face":
        return {
          ...base,
          corners_cm: [at(0, 0, 0), at(w, 0, 0), at(w, h, 0), at(0, h, 0)],
          normal: axes.n,
        };
      default:
        return base;
    }
  });
  return { components: comps, regions: regs };
}

export interface ProfileView {
  /** The profile's orientation sample the point is rotated by before projection. */
  readonly orientation: string;
  readonly view: string;
  readonly azimuth: number;
  /** Origin-relative pixels (x right, y down) and camera-axis depth in meters (toward the camera positive). */
  readonly x: number;
  readonly y: number;
  readonly depth_m: number;
}

/** The production selected by name or qualified id, through the same resolver as preview and produce. */
function productionOf(model: ResolvedModel, profile: string) {
  const id = resolveDeclarationId(model, "production", profile);
  const prod = id.ok ? model.find("production", id.id) : undefined;
  if (!id.ok || !prod)
    throw new AuthoringError(
      id.ok
        ? "inspect.unknown-target"
        : id.diagnostic.code.replace("realize.", "inspect."),
      id.ok ? `no production '${profile}'` : id.diagnostic.message,
    );
  return prod;
}

type Pixel = Pick<ProfileView, "x" | "y" | "depth_m">;

/**
 * A point projector per orientation sample and view of the selected production (the cameras and
 * whole-target rotations used by previews and production), in declaration order.
 */
function projector(model: ResolvedModel, profile: string) {
  const prod = productionOf(model, profile);
  const views = prod.orientations.flatMap((o) =>
    prod.views.map((v) => ({
      orientation: o.name,
      matrix: o.matrix,
      view: v.name,
      azimuth: v.azimuth,
      basis: cameraBasis(v.azimuth, prod.elevation),
    })),
  );
  const at = (sample: (typeof views)[number], pointCm: V3): Pixel => {
    const m = mulVec(sample.matrix, [
      pointCm[0] / 100,
      pointCm[1] / 100,
      pointCm[2] / 100,
    ]);
    const q = project(m, [0, 0, 0], sample.basis, prod.pixelsPerUnit);
    return { x: q.x, y: q.y, depth_m: dot(m, sample.basis.C) };
  };
  return { prod, views, at };
}

/** Project an asset-frame point (cm) through every orientation and view of the production with this name or id. */
export function projectPoint(
  model: ResolvedModel,
  profile: string,
  pointCm: V3,
): { profile: string; pixels_per_unit: number; views: ProfileView[] } {
  const p = projector(model, profile);
  return {
    profile: p.prod.id,
    pixels_per_unit: p.prod.pixelsPerUnit,
    views: p.views.map((v) => ({
      orientation: v.orientation,
      view: v.view,
      azimuth: v.azimuth,
      ...p.at(v, pointCm),
    })),
  };
}

/** Length (cm) of the axis vectors whose tips are projected for frames. */
export const AXIS_TIP_CM = 10;

/**
 * Project the geometry of the selected components and regions through the profile with the same
 * camera: every origin, every region corner, and the tips of the frame axes (origin + 10 cm along
 * each axis). Pixels are origin-relative; depth is the physical distance along the camera axis.
 */
export function projectSelection(
  model: ResolvedModel,
  profile: string,
  sel: ReturnType<typeof selectFrames>,
) {
  const p = projector(model, profile);
  const frames = (f: FrameReport, corners?: readonly V3[]) =>
    p.views.map((v) => ({
      orientation: v.orientation,
      view: v.view,
      origin: p.at(v, f.origin_cm),
      ...(corners ? { corners: corners.map((c) => p.at(v, c)) } : {}),
      axes: {
        u: p.at(v, add(f.origin_cm, mul(f.axes.u, AXIS_TIP_CM))),
        v: p.at(v, add(f.origin_cm, mul(f.axes.v, AXIS_TIP_CM))),
        n: p.at(v, add(f.origin_cm, mul(f.axes.n, AXIS_TIP_CM))),
      },
    }));
  return {
    profile: p.prod.id,
    pixels_per_unit: p.prod.pixelsPerUnit,
    axis_tip_cm: AXIS_TIP_CM,
    components: sel.components.map((c) => ({
      path: c.path,
      views: frames(c.frame),
    })),
    regions: sel.regions.map((r) => ({
      ref: r.ref,
      views: frames(r.frame, r.corners_cm),
    })),
  };
}
