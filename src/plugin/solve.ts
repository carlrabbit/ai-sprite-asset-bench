// Native IK solving of one planned state: chain jobs in dependency order, each solved by the
// editor's own FABRIK (`NullObjectAnimator#displayIK`) against a target converted from its space
// into world coordinates at solve time from the frames the editor actually evaluated, so an
// upstream chain that moved a parent bone is honored. The scheduling itself is pure (see
// ../realize/schedule); this file only talks to the host.

import { matQuat, type Vec3 } from "../domain/math";
import {
  apply,
  compose,
  distance,
  type Frame,
  frameOf,
  IDENTITY_FRAME,
  invert,
  matrixToEuler,
} from "../realize/frames";
import type { PlanChain, PlanInstance, RealizationPlan } from "../realize/plan";
import {
  type ChainJob,
  chainJobs,
  orderJobs,
  writeConflicts,
} from "../realize/schedule";
import type {
  HostApi,
  NativeAnimation,
  NativeGroup,
  NativeNull,
  SceneObject,
} from "./native";
import type { InstanceNatives, Owned } from "./realizer";

/** One internal conversion: Blockbench units per physical (DSL) world unit. Not a DSL unit. */
export const HOST_SCALE = 16;
/** Operational tolerance for "target reached", measured against the host (see docs). Physical units. */
export const IK_TOLERANCE = 1e-3;
/** Operational angular tolerance of an oriented target, radians. */
export const IK_ORIENTATION_TOLERANCE = 0.01;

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
  /** What drove the target: a pose, a clip base pose or track, a follow or a plant. */
  readonly driver: string;
  /** Composition constraint index for a follow/plant. */
  readonly constraint: number | null;
  /**
   * Oriented jobs only. `error`, `target` and `end` then describe the requested anchor (the end
   * pivot without one); `reach` and `distanceFromRoot` still refer to the pivot target.
   */
  readonly oriented?: {
    readonly anchor: string | null;
    /** Angular distance between the achieved and desired frame, radians. */
    readonly orientationError: number;
    /** Distance of the end pivot from the pivot target implied by the desired frame. */
    readonly pivotError: number;
    /** Desired and achieved frame rotations, unit quaternions x y z w. */
    readonly target: readonly [number, number, number, number];
    readonly end: readonly [number, number, number, number];
  };
}

/** A schedule the evaluator can not honor: ambiguous writes, a dependency cycle, a missing capture. */
export class MotionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly members: readonly string[] = [],
  ) {
    super(message);
    this.name = "MotionError";
  }
}

export const worldFrame = (mesh: SceneObject): Frame => {
  const e = mesh.matrixWorld.elements as number[];
  const at = (i: number): number => e[i] as number;
  return {
    r: [at(0), at(4), at(8), at(1), at(5), at(9), at(2), at(6), at(10)],
    t: [at(12) / HOST_SCALE, at(13) / HOST_SCALE, at(14) / HOST_SCALE],
  };
};

export const worldPosition = (mesh: SceneObject): Vec3 => worldFrame(mesh).t;

const refresh = (H: HostApi): void => {
  H.Canvas.updateAllBones();
  H.Canvas.scene.updateMatrixWorld(true);
};

const qualified = (instance: string, chain: string): string =>
  `${instance}.${chain}`;

function instanceOf(owned: Owned, name: string): InstanceNatives {
  const n = owned.instances.get(name);
  if (!n) throw new Error(`instance '${name}' is not part of this project`);
  return n;
}

/** The target of a job in composition coordinates, from the frames the editor has right now. */
function targetWorld(
  owned: Owned,
  plan: RealizationPlan,
  inst: PlanInstance,
  chain: PlanChain,
  job: ChainJob,
): Vec3 {
  const nat = instanceOf(owned, inst.name);
  if (job.follow) {
    const target = instanceOf(owned, job.follow.instance);
    const anchor = target.anchors.get(job.follow.anchor);
    if (!anchor) throw new Error(`no anchor '${job.follow.anchor}'`);
    return worldPosition(anchor.mesh);
  }
  const t = chain.target;
  if (!t)
    throw new MotionError(
      "motion.plant-uncaptured",
      `chain '${qualified(inst.name, chain.name)}' has no target at time ${String(plan.motion.time)}`,
      [qualified(inst.name, chain.name)],
    );
  if (chain.driver === "plant" || t.space === "composition") return t.authored;
  if (t.space === "asset") return apply(worldFrame(nat.frame.mesh), t.authored);
  // local: the chain root's parent frame as the editor currently has it (the instance frame for a root bone)
  const holder = chain.controllerParent
    ? (nat.bones.get(chain.controllerParent) as NativeGroup)
    : nat.frame;
  return apply(worldFrame(holder.mesh), t.authored);
}

/** The source anchor relative to the end joint (rigid, so independent of the current pose). */
function gripLocal(inst: PlanInstance, name: string | null): Frame {
  if (name === null) return IDENTITY_FRAME;
  const a = inst.anchors.find((x) => x.name === name);
  if (!a) throw new Error(`no anchor '${name}' on instance '${inst.name}'`);
  return frameOf(a.position, a.rotation);
}

interface Goal {
  /** Where the end pivot is aimed, composition space. */
  readonly pivot: Vec3;
  /** Oriented jobs: the desired anchor frame and the implied end joint frame. */
  readonly frames: { readonly anchor: Frame; readonly joint: Frame } | null;
}

/** The goal of a job from the frames the editor has right now. */
function goalOf(
  owned: Owned,
  plan: RealizationPlan,
  inst: PlanInstance,
  chain: PlanChain,
  job: ChainJob,
): Goal {
  if (!chain.oriented)
    return {
      pivot: targetWorld(owned, plan, inst, chain, job),
      frames: null,
    };
  const nat = instanceOf(owned, inst.name);
  let anchor: Frame;
  if (job.follow) {
    const other = instanceOf(owned, job.follow.instance);
    const locator = other.anchors.get(job.follow.anchor);
    if (!locator) throw new Error(`no anchor '${job.follow.anchor}'`);
    anchor = compose(
      worldFrame(locator.mesh),
      chain.constraint?.offset ?? IDENTITY_FRAME,
    );
  } else {
    const t = chain.target as NonNullable<PlanChain["target"]>;
    const space = spaceFrame(nat, chain, t.space);
    anchor = compose(space, frameOf(t.authored, t.orientation as Vec3));
  }
  const joint = compose(
    anchor,
    invert(gripLocal(inst, chain.target?.anchor ?? null)),
  );
  return { pivot: joint.t, frames: { anchor, joint } };
}

/** The frame a target space denotes, from the editor's current state. */
function spaceFrame(
  nat: InstanceNatives,
  chain: PlanChain,
  space: "local" | "asset" | "composition",
): Frame {
  if (space === "composition") return IDENTITY_FRAME;
  if (space === "asset") return worldFrame(nat.frame.mesh);
  // local: the chain root's parent frame (the instance frame for a root bone)
  const holder = chain.controllerParent
    ? (nat.bones.get(chain.controllerParent) as NativeGroup)
    : nat.frame;
  return worldFrame(holder.mesh);
}

/**
 * Terminal correction: after the native solve placed the end pivot, set only the end bone's own
 * rotation so that its frame has the desired orientation under the solved parent. The editor's
 * local rotation is the whole local rotation (rest and offset), as the layout writes it.
 */
function orientEnd(
  H: HostApi,
  nat: InstanceNatives,
  chain: PlanChain,
  joint: Frame,
): void {
  const end = nat.bones.get(chain.end) as NativeGroup;
  const parent = nat.bones.get(
    chain.bones[chain.bones.length - 2] as string,
  ) as NativeGroup;
  const local = compose(invert(worldFrame(parent.mesh)), joint);
  end.rotation = [...matrixToEuler(local.r)] as [number, number, number];
  refresh(H);
}

const angleBetween = (a: Frame, b: Frame): number => {
  const p = matQuat(a.r);
  const q = matQuat(b.r);
  const dot = Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]);
  return 2 * Math.acos(Math.min(1, dot));
};

/**
 * Put the controller where the target is, expressed the way the editor stores it: the holder's
 * unrotated origin plus the point in the holder's own (rotated) frame.
 */
function placeController(
  H: HostApi,
  nat: InstanceNatives,
  chain: PlanChain,
  world: Vec3,
): void {
  const holder = chain.controllerParent
    ? (nat.bones.get(chain.controllerParent) as NativeGroup)
    : nat.frame;
  const m = holder.mesh.matrixWorld.elements as number[];
  const at = (i: number): number => m[i] as number;
  // inverse of a rigid world matrix: R^T (p - t)
  const w = [
    world[0] * HOST_SCALE - at(12),
    world[1] * HOST_SCALE - at(13),
    world[2] * HOST_SCALE - at(14),
  ] as const;
  const local: Vec3 = [
    at(0) * w[0] + at(1) * w[1] + at(2) * w[2],
    at(4) * w[0] + at(5) * w[1] + at(6) * w[2],
    at(8) * w[0] + at(9) * w[1] + at(10) * w[2],
  ];
  const o = holder.origin;
  const ctl = nat.controllers.get(chain.name) as NativeNull;
  ctl.position = [o[0] + local[0], o[1] + local[1], o[2] + local[2]];
  H.Canvas.updateAll();
  H.Canvas.scene.updateMatrixWorld(true);
}

export interface SolveOptions {
  /** Solve only these jobs (ids `instance.chain`); the rest of the plan stays at its FK baseline. */
  readonly only?: ReadonlySet<string>;
}

/** Jobs of the plan, validated and ordered; throws MotionError for what cannot be scheduled. */
export function scheduledJobs(
  plan: RealizationPlan,
  only?: ReadonlySet<string>,
): ChainJob[] {
  const at =
    plan.motion.time === null ? "" : ` at time ${String(plan.motion.time)}`;
  const jobs = chainJobs(plan).filter((j) => !only || only.has(j.id));
  const conflicts = writeConflicts(jobs);
  if (conflicts.length > 0) {
    const first = conflicts[0] as (typeof conflicts)[number];
    throw new MotionError(
      "motion.ambiguous-write",
      `chains ${first.jobs.map((j) => `'${j}'`).join(" and ")} both rotate bone '${first.instance}.${first.bone}'${at}; one bone cannot be solved by two chains at once (the result would depend on declaration order). Keep the chains' targets from being active together`,
      [...new Set(conflicts.flatMap((c) => c.jobs))],
    );
  }
  const order = orderJobs(jobs);
  if (!order.ok) {
    const names = order.cycle.map((j) => j.id);
    throw new MotionError(
      "motion.dependency-cycle",
      `IK chains depend on each other${at}: ${[...names, names[0]].join(" -> ")} (each one needs a transform the next one changes); break the cycle by giving one chain a target that does not depend on the others`,
      names,
    );
  }
  return [...order.order];
}

/**
 * Solve the plan's chains in dependency order. Every chain starts from the FK baseline the
 * layout wrote; a solved chain keeps its rotations (the editor owns them from then on) so a
 * downstream chain sees the transforms its parents really have. The outcomes are measured at the
 * end against targets recomputed from the final native state, not from an intermediate solve.
 */
export function solveChains(
  H: HostApi,
  owned: Owned,
  options: SolveOptions = {},
): IkOutcome[] {
  const plan = owned.plan;
  const order = scheduledJobs(plan, options.only);
  if (order.length === 0) return [];
  const anim: NativeAnimation = new H.Animation({
    name: "ai-sprite-asset-bench-solve",
    length: 0,
  }).add(false);
  try {
    for (const j of order) {
      const ctl = instanceOf(owned, j.instance).controllers.get(
        j.chain,
      ) as NativeNull;
      const animator = new H.NullObjectAnimator(ctl.uuid, anim, ctl.name);
      anim.animators[ctl.uuid] = animator;
      animator.addKeyframe({
        time: 0,
        channel: "position",
        data_points: [{ x: 0, y: 0, z: 0 }],
      });
    }
    refresh(H);
    for (const j of order) {
      const inst = plan.instances.find(
        (i) => i.name === j.instance,
      ) as PlanInstance;
      const chain = inst.chains.find((c) => c.name === j.chain) as PlanChain;
      const nat = instanceOf(owned, j.instance);
      const goal = goalOf(owned, plan, inst, chain, j);
      placeController(H, nat, chain, goal.pivot);
      anim
        .getBoneAnimator(nat.controllers.get(j.chain) as NativeNull)
        ?.displayIK();
      // Keep the solved rotations (all chain bones except the end bone) as the editor's state.
      for (const bone of chain.bones.slice(0, -1)) {
        const g = nat.bones.get(bone) as NativeGroup;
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
      refresh(H);
      if (goal.frames) orientEnd(H, nat, chain, goal.frames.joint);
    }
  } finally {
    anim.remove(false);
  }
  H.Canvas.updateAll();
  H.Canvas.scene.updateMatrixWorld(true);

  const rank = new Map(chainJobs(plan).map((j, i) => [j.id, i]));
  const solved = [...order].sort(
    (a, b) => (rank.get(a.id) as number) - (rank.get(b.id) as number),
  );
  return solved.map((j): IkOutcome => {
    const inst = plan.instances.find(
      (i) => i.name === j.instance,
    ) as PlanInstance;
    const chain = inst.chains.find((c) => c.name === j.chain) as PlanChain;
    const nat = instanceOf(owned, j.instance);
    const goal = goalOf(owned, plan, inst, chain, j);
    const pivot = worldPosition((nat.bones.get(chain.end) as NativeGroup).mesh);
    const root = worldPosition(
      (nat.bones.get(chain.bones[0] as string) as NativeGroup).mesh,
    );
    let target = goal.pivot;
    let end = pivot;
    let oriented: IkOutcome["oriented"];
    if (goal.frames) {
      const name = chain.target?.anchor ?? null;
      const actual = worldFrame(
        name === null
          ? (nat.bones.get(chain.end) as NativeGroup).mesh
          : (nat.anchors.get(name)?.mesh as SceneObject),
      );
      target = goal.frames.anchor.t;
      end = actual.t;
      oriented = {
        anchor: name,
        orientationError: angleBetween(actual, goal.frames.anchor),
        pivotError: distance(pivot, goal.pivot),
        target: matQuat(goal.frames.anchor.r),
        end: matQuat(actual.r),
      };
    }
    const error = distance(end, target);
    const satisfied =
      error <= IK_TOLERANCE &&
      (!oriented || oriented.orientationError <= IK_ORIENTATION_TOLERANCE);
    return {
      instance: j.instance,
      chain: j.chain,
      status: satisfied ? "satisfied" : "unsatisfied",
      error,
      reach: chain.reach,
      distanceFromRoot: distance(root, goal.pivot),
      target,
      end,
      driver: j.driver,
      constraint: j.constraint,
      ...(oriented ? { oriented } : {}),
    };
  });
}
