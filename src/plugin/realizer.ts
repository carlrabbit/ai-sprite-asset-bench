// Blockbench adapter: builds a native Generic Model project from a RealizationPlan, re-lays it out
// for static poses and runs one native IK solve per targeted chain. All geometry and transform
// decisions come from the pure plan/layout; this file only talks to the host.

import type { Vec3 } from "../dsl/math";
import { apply, distance } from "../realize/frames";
import { layoutInstance, type NativeInstanceLayout } from "../realize/layout";
import { names } from "../realize/names";
import type { PlanInstance, RealizationPlan } from "../realize/plan";
import {
  type HostApi,
  hostApi,
  type NativeAnimation,
  type NativeCollection,
  type NativeCube,
  type NativeGroup,
  type NativeLocator,
  type NativeNull,
  type NativeProject,
  type NativeTexture,
} from "./native";

/** One internal conversion: Blockbench units per physical (DSL) world unit. Not a DSL unit. */
export const HOST_SCALE = 16;
/** Edge length in pixels of each generated solid-color material texture. */
export const TEXTURE_SIZE = 16;

export interface InstanceNatives {
  readonly plan: PlanInstance;
  readonly frame: NativeGroup;
  readonly bones: Map<string, NativeGroup>;
  /** Same order as `layoutInstance(...).cubes`. */
  readonly cubes: NativeCube[];
  readonly anchors: Map<string, NativeLocator>;
  readonly poles: Map<string, NativeNull>;
  readonly controllers: Map<string, NativeNull>;
}

export interface Owned {
  readonly key: string;
  readonly project: NativeProject;
  plan: RealizationPlan;
  readonly instances: Map<string, InstanceNatives>;
  readonly textures: Map<string, NativeTexture>;
  readonly collections: Map<string, NativeCollection>;
}

export interface IkOutcome {
  readonly instance: string;
  readonly chain: string;
  readonly status: "satisfied" | "unsatisfied";
  /** Distance between the solved end pivot and the target, physical units, composition space. */
  readonly error: number;
  readonly reach: number;
  readonly distanceFromRoot: number;
  readonly target: Vec3;
  readonly end: Vec3;
}

/** Operational tolerance for "target reached", measured against the host (see docs). Physical units. */
export const IK_TOLERANCE = 1e-3;

const scaled = (base: Vec3, v: Vec3): [number, number, number] => [
  (base[0] + v[0]) * HOST_SCALE,
  (base[1] + v[1]) * HOST_SCALE,
  (base[2] + v[2]) * HOST_SCALE,
];
const rot = (v: Vec3): [number, number, number] => [v[0], v[1], v[2]];

function solidTexture(color: string): string {
  const c = document.createElement("canvas");
  c.width = TEXTURE_SIZE;
  c.height = TEXTURE_SIZE;
  const ctx = c.getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  return c.toDataURL("image/png");
}

async function textureLoaded(tex: NativeTexture, label: string): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!(tex.width > 0 && tex.img?.complete)) {
    if (Date.now() > deadline)
      throw new Error(`texture '${label}' did not load`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

export interface BuildHooks {
  /** Test seam: called after each construction stage so a host failure can be injected. */
  readonly stage?: (name: string) => void;
}

/** Create the native project, objects, materials and collections; lay out; solve static IK. */
export async function buildProject(
  key: string,
  plan: RealizationPlan,
  projectName: string,
  hooks: BuildHooks = {},
): Promise<{ owned: Owned; ik: IkOutcome[] }> {
  const H = hostApi();
  const stage = hooks.stage ?? (() => {});
  H.newProject(H.Formats.free);
  const project = H.getProject() as NativeProject;
  project.name = projectName;
  const owned: Owned = {
    key,
    project,
    plan,
    instances: new Map(),
    textures: new Map(),
    collections: new Map(),
  };
  try {
    for (const m of plan.materials) {
      const tex = new H.Texture({ name: names.material(m.id) })
        .fromDataURL(solidTexture(m.color))
        .add(false);
      await textureLoaded(tex, m.id);
      owned.textures.set(m.id, tex);
    }
    stage("textures");

    for (const inst of plan.instances) {
      owned.instances.set(inst.name, createInstance(H, owned, inst));
      stage(`instance:${inst.name}`);
    }
    createCollections(H, owned);
    stage("collections");
    applyLayout(H, owned);
    stage("layout");
    const ik = solveStaticIk(H, owned);
    stage("ik");
    return { owned, ik };
  } catch (e) {
    discard(owned);
    throw e;
  }
}

function createInstance(
  H: HostApi,
  owned: Owned,
  inst: PlanInstance,
): InstanceNatives {
  const frame = new H.Group({ name: names.frame(inst.name) }).init();
  const bones = new Map<string, NativeGroup>();
  const byName = new Map(inst.bones.map((b) => [b.name, b]));
  const make = (name: string): NativeGroup => {
    const have = bones.get(name);
    if (have) return have;
    const b = byName.get(name);
    if (!b) throw new Error(`unknown bone '${name}'`);
    const parent = b.parent ? make(b.parent) : frame;
    const g = new H.Group({ name: names.bone(inst.name, name) })
      .addTo(parent)
      .init();
    bones.set(name, g);
    return g;
  };
  for (const b of inst.bones) make(b.name);

  const cubes: NativeCube[] = [];
  const lay = layoutInstance(inst);
  for (const c of lay.cubes) {
    const cube = new H.Cube({
      name: names.cube(inst.name, c.partition, c.part, c.index),
      autouv: 0,
      box_uv: false,
    })
      .addTo(bones.get(c.bone))
      .init();
    const tex = owned.textures.get(c.material);
    if (!tex) throw new Error(`no texture for material '${c.material}'`);
    for (const face of Object.values(cube.faces)) {
      face.texture = tex.uuid;
      face.uv = [0, 0, TEXTURE_SIZE, TEXTURE_SIZE];
    }
    cubes.push(cube);
  }

  const anchors = new Map<string, NativeLocator>();
  for (const a of inst.anchors) {
    anchors.set(
      a.name,
      new H.Locator({ name: names.anchor(inst.name, a.name) })
        .addTo(bones.get(a.bone))
        .init(),
    );
  }
  const poles = new Map<string, NativeNull>();
  const controllers = new Map<string, NativeNull>();
  for (const c of inst.chains) {
    const pole = new H.NullObject({ name: names.pole(inst.name, c.name) })
      .addTo(frame)
      .init();
    poles.set(c.name, pole);
    const holder = c.controllerParent ? bones.get(c.controllerParent) : frame;
    const ctl = new H.NullObject({
      name: names.controller(inst.name, c.name),
      ik_source: (bones.get(c.source) as NativeGroup).uuid,
      ik_target: (bones.get(c.end) as NativeGroup).uuid,
      ik_pole: pole.uuid,
    })
      .addTo(holder)
      .init();
    controllers.set(c.name, ctl);
  }
  return { plan: inst, frame, bones, cubes, anchors, poles, controllers };
}

function createCollections(H: HostApi, owned: Owned): void {
  for (const inst of owned.plan.instances) {
    const nat = owned.instances.get(inst.name) as InstanceNatives;
    const lay = layoutInstance(inst);
    for (const p of inst.partitions) {
      const children = nat.cubes
        .filter(
          (_, i) => (lay.cubes[i] as { partition: string }).partition === p.id,
        )
        .map((c) => c.uuid);
      const coll = new H.Collection({
        name: names.collection(inst.name, p.id, p.priority),
        children,
      }).add();
      owned.collections.set(`${inst.name}:${p.id}`, coll);
    }
  }
}

/** Write every native coordinate from the plan (rest or static pose). Idempotent; starts from the plan, not the previous state. */
export function applyLayout(H: HostApi, owned: Owned): void {
  for (const inst of owned.plan.instances) {
    const nat = owned.instances.get(inst.name) as InstanceNatives;
    const lay: NativeInstanceLayout = layoutInstance(inst);
    const base = lay.frame.origin;
    const zero: Vec3 = [0, 0, 0];
    nat.frame.origin = scaled(zero, base);
    nat.frame.rotation = rot(lay.frame.rotation);
    for (const b of lay.bones) {
      const g = nat.bones.get(b.name) as NativeGroup;
      g.origin = scaled(base, b.origin);
      g.rotation = rot(b.rotation);
    }
    lay.cubes.forEach((c, i) => {
      const cube = nat.cubes[i] as NativeCube;
      cube.from = scaled(base, c.from);
      cube.to = scaled(base, c.to);
      cube.origin = scaled(base, c.origin);
      cube.rotation = rot(c.rotation);
    });
    for (const a of lay.anchors) {
      const l = nat.anchors.get(a.name) as NativeLocator;
      l.position = scaled(base, a.position);
      l.rotation = rot(a.rotation);
    }
    for (const p of lay.poles)
      (nat.poles.get(p.chain) as NativeNull).position = scaled(
        base,
        p.position,
      );
    for (const c of lay.controllers)
      (nat.controllers.get(c.chain) as NativeNull).position = scaled(
        base,
        c.targetPosition ?? c.restPosition,
      );
  }
  H.Canvas.updateAll();
  H.Canvas.scene.updateMatrixWorld(true);
}

const worldPos = (
  H: HostApi,
  g: { mesh: { getWorldPosition(t: never): unknown } },
): Vec3 => {
  const v = g.mesh.getWorldPosition(new H.THREE.Vector3() as never) as {
    x: number;
    y: number;
    z: number;
  };
  return [v.x / HOST_SCALE, v.y / HOST_SCALE, v.z / HOST_SCALE];
};

/**
 * One temporary one-key setup per targeted controller inside the editor, one native solve
 * (`NullObjectAnimator#displayIK`, FABRIK), then the solved chain rotations are kept as the
 * static pose and the temporary animation is removed. Chains without a target are never keyed
 * and therefore never activate.
 */
export function solveStaticIk(H: HostApi, owned: Owned): IkOutcome[] {
  const jobs: { inst: InstanceNatives; chain: string; ctl: NativeNull }[] = [];
  for (const inst of owned.plan.instances) {
    const nat = owned.instances.get(inst.name) as InstanceNatives;
    for (const c of inst.chains)
      if (c.target)
        jobs.push({
          inst: nat,
          chain: c.name,
          ctl: nat.controllers.get(c.name) as NativeNull,
        });
  }
  if (jobs.length === 0) return [];
  const anim: NativeAnimation = new H.Animation({
    name: "ai-sprite-asset-bench-static-solve",
    length: 0,
  }).add(false);
  try {
    for (const j of jobs) {
      const animator = new H.NullObjectAnimator(j.ctl.uuid, anim, j.ctl.name);
      anim.animators[j.ctl.uuid] = animator;
      animator.addKeyframe({
        time: 0,
        channel: "position",
        data_points: [{ x: 0, y: 0, z: 0 }],
      });
    }
    H.Canvas.updateAllBones();
    H.Canvas.scene.updateMatrixWorld(true);
    for (const n of H.NullObjectAnimator.sortByIKDependencies(
      jobs.map((j) => j.ctl),
    ))
      anim.getBoneAnimator(n)?.displayIK();
    // Keep the solved rotations as the static pose (all chain bones except the end bone).
    for (const j of jobs) {
      const chain = j.inst.plan.chains.find((c) => c.name === j.chain);
      for (const bone of (chain?.bones ?? []).slice(0, -1)) {
        const g = j.inst.bones.get(bone) as NativeGroup;
        const e = new H.THREE.Euler().setFromQuaternion(
          g.mesh.quaternion,
          "ZYX",
        );
        g.rotation = [e.x, e.y, e.z].map((r) => (r * 180) / Math.PI) as [
          number,
          number,
          number,
        ];
      }
    }
  } finally {
    anim.remove(false);
  }
  H.Canvas.updateAll();
  H.Canvas.scene.updateMatrixWorld(true);

  const outcomes: IkOutcome[] = [];
  for (const j of jobs) {
    const chain = j.inst.plan.chains.find((c) => c.name === j.chain);
    if (!chain?.target) continue;
    const end = worldPos(H, j.inst.bones.get(chain.end) as NativeGroup);
    const target = apply(j.inst.plan.placementFrame, chain.target.asset);
    const error = distance(end, target);
    outcomes.push({
      instance: j.inst.plan.name,
      chain: chain.name,
      status: error <= IK_TOLERANCE ? "satisfied" : "unsatisfied",
      error,
      reach: chain.reach,
      distanceFromRoot: chain.target.distanceFromRoot,
      target,
      end,
    });
  }
  return outcomes;
}

/** Re-lay out a realized project for another plan of the same structure (a static pose or rest). */
export function repose(owned: Owned, plan: RealizationPlan): IkOutcome[] {
  const H = hostApi();
  for (const inst of plan.instances) {
    const have = owned.instances.get(inst.name);
    if (!have)
      throw new Error(`instance '${inst.name}' is not part of this project`);
    (have as { plan: PlanInstance }).plan = inst;
  }
  owned.plan = plan;
  applyLayout(H, owned);
  return solveStaticIk(H, owned);
}

/** Close a candidate or owned project without any save prompt. Never throws. */
export function discard(owned: { project: NativeProject }): void {
  try {
    owned.project.saved = true;
    owned.project.close(true);
  } catch {
    // best effort: a failed discard must not mask the original failure
  }
}
