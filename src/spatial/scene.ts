// The evaluated physical scene that spatial outputs are derived from, the package-local component
// and region dictionaries, and the resolution of map selections against them. The scene is either
// read from the native model or, for static targets without IK, computed from the plan. Pure.

import {
  canonicalQuat,
  type Mat3,
  matQuat,
  mulMat,
  mulVec,
  type Quat,
  type Vec3,
} from "../domain/math";
import type { ResolvedMap, ResolvedRegion } from "../domain/model";
import type { CameraBasis } from "../preview/camera";
import { project } from "../preview/camera";
import { layerId, tidy, tidyVec } from "../preview/production";
import { apply, compose, type Frame, frameOf } from "../realize/frames";
import type { RealizationPlan } from "../realize/plan";
import { ProductionError } from "./package";
import { convexHull, type P2 } from "./raster";

/** One evaluated cuboid: its owning component and its eight world corners in meters. */
export interface SolidCube {
  readonly instance: string;
  readonly component: string;
  readonly corners: readonly Vec3[];
}

export interface EvaluatedInstance {
  readonly name: string;
  /** World frame of the root bone. */
  readonly root: Frame;
  readonly anchors: readonly { readonly name: string; readonly frame: Frame }[];
  /** World frames of every bone (regions are carried by these). */
  readonly bones: ReadonlyMap<string, Frame>;
}

export interface EvaluatedScene {
  readonly instances: readonly EvaluatedInstance[];
  readonly cubes: readonly SolidCube[];
}

// ---- dictionaries -----------------------------------------------------------------------------------

export interface ComponentEntry {
  /** Package-local identity, 1 based; 0 is the background of identity images. */
  readonly id: number;
  readonly instanceId: string;
  /** Component path inside the asset; "" is the asset root. */
  readonly path: string;
  /** `instance` or `instance/path`. */
  readonly name: string;
  readonly assetId: string;
  readonly parentId: number | null;
  /** Materials of the component's own geometry. */
  readonly materials: readonly { id: string; color: string }[];
  /** Render partitions that hold the component's own geometry. */
  readonly partitions: readonly string[];
}

export interface RegionEntry {
  /** `instance:ref`, unique in the package. */
  readonly id: string;
  readonly instanceId: string;
  readonly componentId: number;
  /** `id` on the asset root, `component/path:id` below it. */
  readonly ref: string;
  readonly kind: ResolvedRegion["kind"];
  readonly role: string;
  readonly support: boolean;
  /** Meters in region axes. */
  readonly size: Vec3;
  /** Bone of the instance's rig that carries the region. */
  readonly carrier: string;
}

export interface Dictionary {
  readonly components: readonly ComponentEntry[];
  readonly regions: readonly RegionEntry[];
  /** Identity of an owner; the pair is unique. */
  idOf(instance: string, component: string): number;
}

const key = (instance: string, component: string): string =>
  `${instance}\u0000${component}`;
export const regionRef = (r: {
  readonly component: string;
  readonly id: string;
}): string => (r.component ? `${r.component}:${r.id}` : r.id);

export function dictionaryOf(plan: RealizationPlan): Dictionary {
  const colors = new Map(plan.materials.map((m) => [m.id, m.color]));
  const components: ComponentEntry[] = [];
  const regions: RegionEntry[] = [];
  const ids = new Map<string, number>();
  for (const inst of plan.instances) {
    const own = new Map<
      string,
      { materials: Set<string>; partitions: Set<string> }
    >();
    for (const p of inst.parts) {
      let at = own.get(p.component);
      if (!at) {
        at = { materials: new Set(), partitions: new Set() };
        own.set(p.component, at);
      }
      at.partitions.add(layerId(inst.name, p.partition));
      for (const b of p.boxes) at.materials.add(b.material);
    }
    for (const path of inst.components) {
      const id = components.length + 1;
      ids.set(key(inst.name, path), id);
      const slash = path.lastIndexOf("/");
      const parent = path === "" ? null : path.slice(0, Math.max(0, slash));
      components.push({
        id,
        instanceId: inst.name,
        path,
        name: path ? `${inst.name}/${path}` : inst.name,
        assetId: inst.asset,
        parentId:
          parent === null ? null : (ids.get(key(inst.name, parent)) ?? null),
        materials: [...(own.get(path)?.materials ?? [])].map((m) => ({
          id: m,
          color: colors.get(m) ?? "#FF00FF",
        })),
        partitions: [...(own.get(path)?.partitions ?? [])],
      });
    }
    for (const r of inst.regions) {
      const ref = regionRef(r);
      regions.push({
        id: `${inst.name}:${ref}`,
        instanceId: inst.name,
        componentId: ids.get(key(inst.name, r.component)) as number,
        ref,
        kind: r.kind,
        role: r.role,
        support: r.support,
        size: tidyVec(r.size),
        carrier: r.bone,
      });
    }
  }
  return {
    components,
    regions,
    idOf: (instance, component) => {
      const id = ids.get(key(instance, component));
      if (id === undefined)
        throw new ProductionError(
          "production.component-unknown",
          `geometry of '${instance}' belongs to the undeclared component '${component}'`,
        );
      return id;
    },
  };
}

// ---- selections -------------------------------------------------------------------------------------

export interface MapSelection {
  readonly map: ResolvedMap;
  /** Selected component ids (subtrees expanded) and region ids. */
  readonly components: ReadonlySet<number>;
  readonly regions: ReadonlySet<string>;
}

/** Resolve every map's selectors against the target; an unknown reference is an error. */
export function selectMaps(
  maps: readonly ResolvedMap[],
  dictionary: Dictionary,
): MapSelection[] {
  const instances = new Set(dictionary.components.map((c) => c.instanceId));
  return maps.map((map) => {
    const components = new Set<number>();
    const regions = new Set<string>();
    for (const s of map.select) {
      const fail = (why: string): never => {
        throw new ProductionError(
          "production.map-selection",
          `map '${map.name}': ${why}. Nothing was written`,
        );
      };
      if (s.instance !== null && !instances.has(s.instance))
        fail(
          `unknown instance '${s.instance}' (instances: ${[...instances].join(", ")})`,
        );
      const scope = (instance: string): boolean =>
        s.instance === null || s.instance === instance;
      if (s.component !== null) {
        const path = s.component;
        const roots = new Set(
          dictionary.components
            .filter((c) => scope(c.instanceId) && c.path === path)
            .map((c) => c.instanceId),
        );
        if (roots.size === 0)
          fail(
            `unknown component '${path}' (components: ${
              [
                ...new Set(
                  dictionary.components
                    .filter((c) => scope(c.instanceId) && c.path)
                    .map((c) => c.path),
                ),
              ].join(", ") || "only the root"
            })`,
          );
        for (const c of dictionary.components)
          if (
            roots.has(c.instanceId) &&
            (path === "" || c.path === path || c.path.startsWith(`${path}/`))
          )
            components.add(c.id);
      } else {
        const found = dictionary.regions.filter(
          (r) => scope(r.instanceId) && r.ref === s.region,
        );
        if (found.length === 0)
          fail(
            `unknown region '${s.region}' (regions: ${[...new Set(dictionary.regions.map((r) => r.ref))].join(", ") || "none"})`,
          );
        for (const r of found) regions.add(r.id);
      }
    }
    return { map, components, regions };
  });
}

// ---- evaluated geometry -----------------------------------------------------------------------------

/** Vertices of a region in its own frame: box corners, rectangle corners, nothing for a frame. */
function regionVertices(r: ResolvedRegion): Vec3[] {
  const [w, h, d] = r.size;
  switch (r.kind) {
    case "box":
      return [0, w].flatMap((x) =>
        [0, h].flatMap((y) => [0, d].map((z): Vec3 => [x, y, z])),
      );
    case "planar_region":
    case "face":
      return [
        [0, 0, 0],
        [w, 0, 0],
        [w, h, 0],
        [0, h, 0],
      ];
    default:
      return [];
  }
}

export interface PlacedRegion {
  readonly id: string;
  readonly kind: ResolvedRegion["kind"];
  readonly frame: Frame;
  readonly vertices: readonly Vec3[];
}

/** Every region in world space, carried by its bone's evaluated frame. */
export function placeRegions(
  plan: RealizationPlan,
  scene: EvaluatedScene,
): PlacedRegion[] {
  return plan.instances.flatMap((inst) => {
    const at = scene.instances.find((i) => i.name === inst.name);
    return inst.regions.map((r) => {
      const bone = at?.bones.get(r.bone);
      if (!bone)
        throw new ProductionError(
          "production.missing-geometry",
          `region '${regionRef(r)}' of '${inst.name}' is carried by bone '${r.bone}', which could not be read`,
        );
      const frame = compose(bone, frameOf(r.position, r.rotation));
      return {
        id: `${inst.name}:${regionRef(r)}`,
        kind: r.kind,
        frame,
        vertices: regionVertices(r).map((v) => apply(frame, v)),
      };
    });
  });
}

/** A world frame under a whole-target rotation about the scene origin. */
export const turnFrame = (m: Mat3, f: Frame): Frame => ({
  r: mulMat(m, f.r),
  t: mulVec(m, f.t),
});

export interface Transform {
  readonly position: Vec3;
  readonly orientation: Quat;
}
export const transformOf = (f: Frame): Transform => ({
  position: tidyVec(f.t),
  orientation: canonicalQuat(matQuat(f.r)).map(tidy) as unknown as Quat,
});

export interface Bounds {
  readonly min: Vec3;
  readonly max: Vec3;
}
export function boundsOf(points: Iterable<Vec3>): Bounds | null {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (const p of points) {
    any = true;
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a] as number, p[a] as number);
      max[a] = Math.max(max[a] as number, p[a] as number);
    }
  }
  return any ? { min: tidyVec(min), max: tidyVec(max) } : null;
}

/** Metric X/Z cell coordinates: columns along +X, rows along +Z, from the scene origin. */
export const groundShape = (points: readonly Vec3[], cellSize: number): P2[] =>
  points.map((p) => [p[0] / cellSize, p[2] / cellSize]);

/** Sprite lattice pixel coordinates of world points (the production camera). */
export const spriteShape = (
  points: readonly Vec3[],
  basis: CameraBasis,
  pixelsPerUnit: number,
): P2[] =>
  points.map((p) => {
    const q = project(p, [0, 0, 0], basis, pixelsPerUnit);
    return [q.x, q.y];
  });

/** Projected outline (pixels) of a region's vertices; empty for a frame region. */
export const spriteOutline = (
  points: readonly Vec3[],
  basis: CameraBasis,
  pixelsPerUnit: number,
): [number, number][] =>
  convexHull(spriteShape(points, basis, pixelsPerUnit)).map(([x, y]) => [
    tidy(x),
    tidy(y),
  ]);

/**
 * The frame's local axes on the sprite lattice: pixels (right, down) that 1 m along each axis
 * moves on screen. An axis parallel to the viewing direction is [0, 0]; a shorter vector is
 * foreshortened.
 */
export function spriteAxes(
  frame: Frame,
  basis: CameraBasis,
  pixelsPerUnit: number,
): { x: [number, number]; y: [number, number]; z: [number, number] } {
  const axis = (v: Vec3): [number, number] => {
    const p = project(mulVec(frame.r, v), [0, 0, 0], basis, pixelsPerUnit);
    return [tidy(p.x), tidy(p.y)];
  };
  return { x: axis([1, 0, 0]), y: axis([0, 1, 0]), z: axis([0, 0, 1]) };
}
