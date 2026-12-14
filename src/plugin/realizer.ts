// Blockbench adapter: builds a native Generic Model project from a RealizationPlan, re-lays it out
// for static poses and runs one native IK solve per targeted chain. All geometry and transform
// decisions come from the pure plan/layout; this file only talks to the host.

import type { Vec3 } from "../dsl/math";
import {
  apply,
  compose,
  distance,
  type Frame,
  invert,
} from "../realize/frames";
import { layoutInstance, type NativeInstanceLayout } from "../realize/layout";
import { names } from "../realize/names";
import {
  type EvaluatedAnchors,
  evaluatedAnchorKey,
  type PlanInstance,
  type RealizationPlan,
  type RealizeDiagnostic,
} from "../realize/plan";
import { settleLoop } from "../realize/settle";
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

/** The intended native project is not (or no longer) open, or cannot become the selected one. */
export class ProjectContextError extends Error {
  constructor(
    message: string,
    readonly leftover: readonly string[] = [],
  ) {
    super(message);
    this.name = "ProjectContextError";
  }
}

export const isOpen = (project: { uuid: string }): boolean =>
  hostApi().ModelProject.all.some((p) => p.uuid === project.uuid);

/**
 * Make `project` the selected native project and verify it. Blockbench's globals (Project, Texture.all,
 * Group.all, Outliner, Canvas) always refer to the selected project, so every native mutation is
 * preceded by this check.
 */
export function activate(project: NativeProject, what: string): void {
  if (!isOpen(project))
    throw new ProjectContextError(
      `${what}: the project '${project.name}' is no longer open`,
    );
  const selected = (): boolean => hostApi().getProject()?.uuid === project.uuid;
  if (!selected()) {
    let ok = false;
    try {
      ok = project.select() !== false;
    } catch (e) {
      throw new ProjectContextError(
        `${what}: selecting '${project.name}' failed: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    if (!ok || !selected())
      throw new ProjectContextError(
        `${what}: project '${project.name}' could not be selected (is the current or the intended project locked?)`,
      );
  }
}

/** Restore a previously selected, unrelated project if it is still open. Best effort, never throws. */
export function restoreSelection(prior: NativeProject | null): void {
  try {
    if (prior && isOpen(prior) && hostApi().getProject()?.uuid !== prior.uuid)
      prior.select();
  } catch {}
}

/** Run a native operation against `project`, then give the prior selection back. */
export function inProject<T>(
  project: NativeProject,
  what: string,
  fn: () => T,
): T {
  const prior = hostApi().getProject();
  activate(project, what);
  try {
    return fn();
  } finally {
    if (prior && prior.uuid !== project.uuid) restoreSelection(prior);
  }
}

/**
 * Close a project without a save prompt and verify it is gone. Returns null on success, otherwise
 * the reason. Never throws.
 */
export async function closeProject(
  project: NativeProject,
): Promise<string | null> {
  if (!isOpen(project)) return null;
  try {
    // force=true already skips the save prompt; a refused or failed close must not alter saved state.
    const result = await project.close(true);
    if (result === false)
      return `Blockbench refused to close '${project.name}' (locked project?)`;
  } catch (e) {
    return `closing '${project.name}' failed: ${e instanceof Error ? e.message : String(e)}`;
  }
  return isOpen(project) ? `'${project.name}' is still open after close` : null;
}

export interface BuildHooks {
  /** Test seam: called after each construction stage so a host failure can be injected. */
  readonly stage?: (name: string) => void;
}

export interface Settled {
  readonly owned: Owned;
  readonly ik: IkOutcome[];
  readonly warnings: RealizeDiagnostic[];
}

/** Replan after anchors were evaluated; the callback is the caller's pure planner. */
export type Replan = (evaluated: EvaluatedAnchors) => RealizationPlan | null;

/** Create the native project, objects, materials and collections; lay out; solve static IK. */
export async function buildProject(
  key: string,
  plan: RealizationPlan,
  projectName: string,
  replan: Replan,
  hooks: BuildHooks = {},
): Promise<Settled> {
  const H = hostApi();
  const stage = hooks.stage ?? (() => {});
  const before = new Set(H.ModelProject.all.map((p) => p.uuid));
  const prior = H.getProject();
  H.newProject(H.Formats.free);
  const project = H.getProject();
  // Never infer ownership from whatever happens to be selected: it must be a project that did not
  // exist before and that is the selected one.
  if (!project || before.has(project.uuid) || !isOpen(project)) {
    // A failed creation might still have opened something; only projects new since the call count.
    const stray = H.ModelProject.all.filter((p) => !before.has(p.uuid));
    const left: string[] = [];
    for (const p of stray) if (await closeProject(p)) left.push(p.uuid);
    restoreSelection(prior);
    throw new ProjectContextError(
      "Blockbench did not create a new project for the realization",
      left,
    );
  }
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
      // Textures are added to the selected project, and loading yields to the editor: verify the
      // candidate is the selected project before each native mutation.
      activate(project, "adding materials");
      const tex = new H.Texture({ name: names.material(m.id) })
        .fromDataURL(solidTexture(m.color))
        .add(false);
      await textureLoaded(tex, m.id);
      owned.textures.set(m.id, tex);
    }
    activate(project, "building the model");
    stage("textures");

    for (const inst of plan.instances) {
      owned.instances.set(inst.name, createInstance(H, owned, inst));
      stage(`instance:${inst.name}`);
    }
    createCollections(H, owned);
    stage("collections");
    const settled = settleStatic(H, owned, replan);
    stage("layout");
    stage("ik");
    return { owned, ik: settled.ik, warnings: settled.warnings };
  } catch (e) {
    const leftover = await closeProject(project);
    if (leftover) {
      throw new ProjectContextError(
        `${e instanceof Error ? e.message : String(e)}; candidate cleanup failed: ${leftover}`,
        [project.uuid],
      );
    }
    restoreSelection(prior);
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

/** Lay out a plan (rest or static pose) and run the native IK solves for it. */
function applyPlan(
  H: HostApi,
  owned: Owned,
  plan: RealizationPlan,
): IkOutcome[] {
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

const MAX_ALIGNMENT_PASSES = 4;
const FRAME_EPS = 1e-5;

/** Anchor frame in asset space as it actually is in the editor (after FK and any native IK). */
function evaluatedAnchor(
  H: HostApi,
  owned: Owned,
  instance: string,
  anchor: string,
): Frame {
  const nat = owned.instances.get(instance) as InstanceNatives;
  const w = (m: { matrixWorld: { elements: number[] } }): Frame => {
    const e = m.matrixWorld.elements as number[];
    const at = (i: number): number => e[i] as number;
    return {
      r: [at(0), at(4), at(8), at(1), at(5), at(9), at(2), at(6), at(10)],
      t: [at(12), at(13), at(14)],
    };
  };
  const f = compose(
    invert(w(nat.frame.mesh)),
    w((nat.anchors.get(anchor) as NativeLocator).mesh),
  );
  void H;
  return {
    r: f.r,
    t: [f.t[0] / HOST_SCALE, f.t[1] / HOST_SCALE, f.t[2] / HOST_SCALE],
  };
}

const frameDelta = (a: Frame, b: Frame): number => {
  let d = 0;
  for (let i = 0; i < 9; i++)
    d = Math.max(d, Math.abs((a.r[i] as number) - (b.r[i] as number)));
  for (let i = 0; i < 3; i++)
    d = Math.max(d, Math.abs((a.t[i] as number) - (b.t[i] as number)));
  return d;
};

/**
 * Lay out the plan, solve static IK and, where an instance is placed by alignment, re-place it
 * from the anchor frames the editor actually evaluated (FK plus native IK of both participants).
 * Placement can feed back into composition-space IK targets, so the pass repeats until the used
 * and evaluated anchor frames agree; if they do not, say so instead of claiming alignment.
 */
function settleStatic(
  H: HostApi,
  owned: Owned,
  replan: Replan,
): { ik: IkOutcome[]; warnings: RealizeDiagnostic[] } {
  let plan = owned.plan;
  let ik = applyPlan(H, owned, plan);
  const pairs = new Map<string, [string, string]>();
  for (const i of plan.instances)
    if (i.aligned) {
      pairs.set(evaluatedAnchorKey(i.name, i.aligned.anchor), [
        i.name,
        i.aligned.anchor,
      ]);
      pairs.set(
        evaluatedAnchorKey(i.aligned.targetInstance, i.aligned.targetAnchor),
        [i.aligned.targetInstance, i.aligned.targetAnchor],
      );
    }
  if (pairs.size === 0) return { ik, warnings: [] };
  let used: Map<string, Frame> | null = null; // null: the plan used FK-only anchor frames
  let evaluated = new Map<string, Frame>();
  const measure = (): number => {
    evaluated = new Map<string, Frame>();
    let worst = 0;
    for (const [k, [inst, anchor]] of pairs) {
      const e = evaluatedAnchor(H, owned, inst, anchor);
      evaluated.set(k, e);
      const fk = plan.instances
        .find((i) => i.name === inst)
        ?.anchors.find((x) => x.name === anchor);
      const was = used?.get(k) ?? (fk as { frame: Frame }).frame;
      worst = Math.max(worst, frameDelta(e, was));
    }
    return worst;
  };
  const step = (): boolean => {
    const next = replan(evaluated);
    if (!next) return false;
    used = evaluated;
    plan = next;
    ik = applyPlan(H, owned, plan);
    return true;
  };
  const outcome = settleLoop(MAX_ALIGNMENT_PASSES, FRAME_EPS, measure, step);
  if (outcome.status === "settled") return { ik, warnings: [] };
  if (outcome.status === "unplannable")
    return {
      ik,
      warnings: [
        {
          severity: "warning",
          code: "realize.alignment-unevaluated",
          message:
            "alignment could not be re-planned from the evaluated anchor frames",
        },
      ],
    };
  return {
    ik,
    warnings: [
      {
        severity: "warning",
        code: "realize.alignment-unconverged",
        message: `static alignment is not settled: after ${outcome.steps} re-placements the anchor frames used for placement still differ from the evaluated ones by ${outcome.residual.toExponential(2)} (physical units / matrix entries). Alignment is not claimed for the returned state. This can happen when an aligned instance's placement and an IK target in composition space constrain each other; an asset- or local-space target avoids that`,
      },
    ],
  };
}

/**
 * Re-lay out a realized project for another plan of the same structure (a static pose or rest).
 * The caller selects the owned project first (see `inProject`).
 */
export function repose(owned: Owned, plan: RealizationPlan): IkOutcome[] {
  return applyPlan(hostApi(), owned, plan);
}
