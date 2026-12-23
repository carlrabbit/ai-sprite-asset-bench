// Native coordinate layout of a planned instance, still in physical units.
//
// Blockbench stores group origins, cube bounds, locator and null-object positions as "unrotated
// global" coordinates: a node's position is its parent's position plus the local offset, with no
// rotation applied; rotations are applied about each node's own origin at display time. The
// instance frame group sits at the placement position and carries the placement rotation, so all
// instance contents are laid out in asset space relative to it (instance-local unrotated sums).

import type { Vec3 } from "../domain/math";
import { apply, invert } from "./frames";
import type { PlanChain, PlanInstance } from "./plan";

export interface NativeBone {
  readonly name: string;
  readonly parent: string | null;
  readonly origin: Vec3;
  readonly rotation: Vec3;
}

export interface NativeCube {
  readonly part: string;
  readonly component: string;
  readonly partition: string;
  readonly bone: string;
  readonly index: number;
  readonly from: Vec3;
  readonly to: Vec3;
  readonly origin: Vec3;
  readonly rotation: Vec3;
  readonly material: string;
}

export interface NativeAnchor {
  readonly name: string;
  readonly bone: string;
  readonly position: Vec3;
  readonly rotation: Vec3;
}

export interface NativeController {
  readonly chain: string;
  readonly parent: string | null;
  /** Position in the controller parent's unrotated coordinates, at the end pivot (inactive/rest). */
  readonly restPosition: Vec3;
  /** Same for the authored target, or null when the pose has none. */
  readonly targetPosition: Vec3 | null;
}

export interface NativeInstanceLayout {
  readonly frame: { readonly origin: Vec3; readonly rotation: Vec3 };
  readonly bones: readonly NativeBone[];
  readonly cubes: readonly NativeCube[];
  readonly anchors: readonly NativeAnchor[];
  readonly poles: readonly {
    readonly chain: string;
    readonly position: Vec3;
  }[];
  readonly controllers: readonly NativeController[];
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Native (instance-local, unrotated) origin of every bone: sum of posed local positions along the path. */
function boneOrigins(inst: PlanInstance): Map<string, Vec3> {
  const origins = new Map<string, Vec3>();
  const byName = new Map(inst.bones.map((b) => [b.name, b]));
  const of = (name: string): Vec3 => {
    const have = origins.get(name);
    if (have) return have;
    const b = byName.get(name);
    if (!b) throw new Error(`unknown bone '${name}'`);
    const o = b.parent ? add(of(b.parent), b.posed.position) : b.posed.position;
    origins.set(name, o);
    return o;
  };
  for (const b of inst.bones) of(b.name);
  return origins;
}

/**
 * Convert an asset-space point to the coordinates of a node held by `parent` (a bone, or the
 * instance frame when null): the parent's native origin plus the point's offset in the parent's
 * own rotated frame.
 */
function inParent(
  inst: PlanInstance,
  origins: ReadonlyMap<string, Vec3>,
  parent: string | null,
  point: Vec3,
): Vec3 {
  if (parent === null) return point;
  const bone = inst.bones.find((b) => b.name === parent);
  if (!bone) throw new Error(`unknown bone '${parent}'`);
  const local = apply(invert(bone.frame), point);
  return add(origins.get(parent) as Vec3, local);
}

export function layoutInstance(inst: PlanInstance): NativeInstanceLayout {
  const origins = boneOrigins(inst);
  const bones: NativeBone[] = inst.bones.map((b) => ({
    name: b.name,
    parent: b.parent,
    origin: origins.get(b.name) as Vec3,
    rotation: b.posed.rotation,
  }));
  const cubes: NativeCube[] = [];
  for (const p of inst.parts) {
    const boneOrigin = origins.get(p.bone) as Vec3;
    const origin = add(boneOrigin, p.position);
    p.boxes.forEach((b, index) => {
      cubes.push({
        part: p.name,
        component: p.component,
        partition: p.partition,
        bone: p.bone,
        index,
        from: add(origin, b.lo),
        to: add(origin, b.hi),
        origin,
        rotation: p.rotation,
        material: b.material,
      });
    });
  }
  const anchors: NativeAnchor[] = inst.anchors.map((a) => ({
    name: a.name,
    bone: a.bone,
    position: add(origins.get(a.bone) as Vec3, a.position),
    rotation: a.rotation,
  }));
  const controllers = inst.chains.map(
    (c: PlanChain): NativeController => ({
      chain: c.name,
      parent: c.controllerParent,
      restPosition: inParent(inst, origins, c.controllerParent, c.endPivot),
      targetPosition: c.target
        ? inParent(inst, origins, c.controllerParent, c.target.asset)
        : null,
    }),
  );
  return {
    frame: {
      origin: inst.placement.position,
      rotation: inst.placement.rotation,
    },
    bones,
    cubes,
    anchors,
    poles: inst.chains.map((c) => ({ chain: c.name, position: c.pole })),
    controllers,
  };
}
