// The one authoritative motion evaluator on the host: any requested time of a generated project
// is evaluated from the immutable definitions (never from a previous sample) and written to the
// native model, with plant baselines captured at their own start times. Interactive playback,
// programmatic evaluation and preview all go through `evaluateAt`.
//
// Everything here runs synchronously against the selected native project: callers wrap it in
// `inProject` inside the exclusive operation lane.

import type { Quat, Vec3 } from "../domain/math";
import { matQuat } from "../domain/math";
import type { ResolvedModel } from "../domain/model";
import type { Frame } from "../realize/frames";
import { activeConstraints, sceneEvents } from "../realize/motion";
import {
  type MotionRequest,
  planRealization,
  type RealizationPlan,
  type RealizeOptions,
  type RealizeTarget,
} from "../realize/plan";
import { chainJobs, prerequisiteJobs } from "../realize/schedule";
import {
  type NativeGroup as Group,
  hostApi,
  type NativeLocator,
} from "./native";
import { applyPlan, type Owned } from "./realizer";
import {
  type IkOutcome,
  MotionError,
  worldFrame,
  worldPosition,
} from "./solve";

/** Immutable source plus the state derived from it for one generated, animated project. */
export interface MotionSession {
  readonly model: ResolvedModel;
  /** Target identity (kind, id, pose, animation); the time is separate state. */
  readonly target: RealizeTarget;
  readonly options: RealizeOptions;
  /** Placement frozen after the time-zero evaluation (initial alignment only). */
  placements: ReadonlyMap<string, Frame>;
  /** Captured plant positions by constraint index; scoped to this immutable context. */
  readonly plants: Map<number, Vec3>;
  /** The time the native model currently represents. */
  time: number;
  /** The last evaluation written to the native model (its IK outcomes), for state reads. */
  last: Evaluation | null;
}

/** Whether the realized plan was evaluated as motion (and therefore has a session). */
export const isMotion = (plan: RealizationPlan): boolean =>
  plan.motion.evaluated;

function planFor(
  session: MotionSession,
  time: number,
  extra: Pick<MotionRequest, "skip"> = {},
): RealizationPlan {
  const planned = planRealization(
    session.model,
    session.target,
    session.options,
    undefined,
    {
      time,
      placements: session.placements,
      plants: session.plants,
      ...extra,
    },
  );
  if (!planned.ok) {
    const d = planned.diagnostics[0];
    throw new MotionError(
      d?.code ?? "realize.failed",
      planned.diagnostics.map((x) => x.message).join("; "),
      d?.member ? [d.member] : [],
    );
  }
  return planned.plan;
}

/**
 * Baseline plan used for alignment: motion channels at time zero, no follow/plant. The initial
 * placement is computed from it (full anchor frames), then frozen.
 */
export function baselineRequest(
  model: ResolvedModel,
  target: RealizeTarget,
): MotionRequest {
  const planned = planRealization(model, target, {}, undefined, { time: 0 });
  const count = planned.ok ? planned.plan.motion.constraints.length : 0;
  return {
    time: 0,
    skip: new Set(Array.from({ length: count }, (_, i) => i)),
  };
}

const at = (n: number): string => String(n);

/**
 * Capture the composition-space end position a plant holds: the chain end at the plant's start
 * time with the plant itself excluded but every other applicable dependency (baseline pose/clip
 * IK, other chains that move its parents, other plants at their own start times) evaluated.
 * Independent of any previous sample; memoized for the immutable session. A genuine temporal
 * cycle is diagnosed.
 */
function capturePlant(
  owned: Owned,
  session: MotionSession,
  index: number,
  stack: number[],
): Vec3 {
  const have = session.plants.get(index);
  if (have) return have;
  const plan0 = planFor(session, 0, { skip: new Set() });
  const c = plan0.motion.constraints[index];
  if (c?.kind !== "plant")
    throw new MotionError(
      "composition.plant-missing",
      `constraint ${at(index)} is not a plant`,
    );
  const label = `${c.instance}.${c.chain}`;
  if (stack.includes(index)) {
    const names = [...stack.slice(stack.indexOf(index)), index].map((i) => {
      const k = plan0.motion.constraints[i];
      return k ? `plant ${k.instance}.${k.chain}@${at(k.start)}` : `#${at(i)}`;
    });
    throw new MotionError(
      "composition.plant-cycle",
      `plant start positions depend on each other: ${names.join(" -> ")}; a plant's held position cannot depend on its own result`,
      names,
    );
  }
  stack.push(index);
  try {
    const s = c.start;
    const skip = new Set([index]);
    let plan = planFor(session, s, { skip });
    const need = prerequisiteJobs(chainJobs(plan), plan, c.instance, c.chain);
    for (const j of chainJobs(plan))
      if (need.has(j.id) && j.driver === "plant" && j.constraint !== null)
        capturePlant(owned, session, j.constraint, stack);
    plan = planFor(session, s, { skip });
    applyPlan(hostApi(), owned, plan, { only: need });
    const nat = owned.instances.get(c.instance);
    const bone = nat?.bones.get(
      plan.instances
        .find((i) => i.name === c.instance)
        ?.chains.find((x) => x.name === c.chain)?.end as string,
    );
    if (!bone)
      throw new MotionError(
        "composition.plant-missing",
        `plant target '${label}' has no end bone in this project`,
      );
    const pos = worldPosition(bone.mesh);
    session.plants.set(index, pos);
    return pos;
  } finally {
    stack.pop();
  }
}

export interface Evaluation {
  readonly plan: RealizationPlan;
  readonly ik: IkOutcome[];
}

/**
 * Evaluate `time` and leave the native model in that state. Every call starts from the
 * definitions and the frozen placement; nothing depends on the previously evaluated time.
 * Throws MotionError for schedules that cannot be honored (the native state is then undefined
 * until the caller restores it).
 */
export function evaluateAt(
  owned: Owned,
  session: MotionSession,
  time: number,
): Evaluation {
  const H = hostApi();
  const probe = planFor(session, time);
  for (const i of probe.motion.active) {
    const c = probe.motion.constraints[i];
    if (c?.kind === "plant") capturePlant(owned, session, i, []);
  }
  const plan = planFor(session, time);
  const ik = applyPlan(H, owned, plan);
  session.time = time;
  const evaluation = { plan, ik };
  session.last = evaluation;
  return evaluation;
}

/** Frozen placements of a freshly settled (time-zero baseline) project. */
export function freezePlacements(plan: RealizationPlan): Map<string, Frame> {
  return new Map(plan.instances.map((i) => [i.name, i.placementFrame]));
}

// ---- scene samples --------------------------------------------------------------------------------

export interface FrameSample {
  /** Physical scene coordinates (composition space; a standalone asset is its own scene). */
  readonly position: Vec3;
  /** Unit quaternion, x y z w, w >= 0. */
  readonly rotation: Quat;
}

export interface SampledInstance {
  readonly name: string;
  readonly asset: string;
  readonly rig: string;
  readonly placement: FrameSample;
  /** Root bone, including the instance placement and any root-bone motion. */
  readonly root: FrameSample & { readonly bone: string };
  readonly anchors: readonly (FrameSample & {
    readonly name: string;
    readonly bone: string;
  })[];
  /** Selected joints (inspection requests only): evaluated native world frames. */
  readonly joints?: readonly (FrameSample & {
    readonly name: string;
    readonly parent: string | null;
  })[];
  readonly clip: {
    readonly animation: string;
    readonly start: number;
    readonly end: number;
    readonly duration: number;
    readonly loop: boolean;
    readonly phase: "before" | "active";
    readonly localTime: number;
    readonly iteration: number;
    readonly holding: boolean;
  } | null;
}

export interface SampledConstraint {
  readonly index: number;
  readonly kind: "follow" | "plant";
  readonly instance: string;
  readonly chain: string;
  readonly start: number;
  readonly end: number;
  readonly active: boolean;
  readonly targetInstance?: string;
  readonly targetAnchor?: string;
  /** Plant: the composition-space position held from the interval start. */
  readonly held?: Vec3;
}

export interface SceneSample {
  readonly time: number;
  readonly mode: "clip" | "composition";
  readonly instances: readonly SampledInstance[];
  readonly ik: readonly IkOutcome[];
  readonly constraints: readonly SampledConstraint[];
}

const quatOf = (f: Frame): Quat => matQuat(f.r);
const sampleOf = (f: Frame): FrameSample => ({
  position: f.t,
  rotation: quatOf(f),
});

/**
 * Roots, anchors and clip clocks of every instance, read from the actual native world frames of
 * the owned project (the same reader serves evaluated motion and static/pose states, so static
 * production metadata never comes from a second FK/IK implementation).
 */
export function readInstances(
  owned: Owned,
  plan: RealizationPlan,
  joints?: ReadonlySet<string> | "all",
): SampledInstance[] {
  return plan.instances.map((inst): SampledInstance => {
    const nat = owned.instances.get(inst.name);
    if (!nat)
      throw new Error(`instance '${inst.name}' is not part of this project`);
    const rootBone = inst.bones.find((b) => b.parent === null);
    const root = rootBone ? nat.bones.get(rootBone.name) : undefined;
    const info = plan.motion.clips.find((c) => c.instance === inst.name);
    return {
      name: inst.name,
      asset: inst.asset,
      rig: inst.rig,
      placement: sampleOf(worldFrame(nat.frame.mesh)),
      root: {
        bone: rootBone?.name ?? "",
        ...(root
          ? sampleOf(worldFrame(root.mesh))
          : sampleOf(inst.placementFrame)),
      },
      anchors: inst.anchors.map((a) => ({
        name: a.name,
        bone: a.bone,
        ...sampleOf(
          worldFrame((nat.anchors.get(a.name) as NativeLocator).mesh),
        ),
      })),
      ...(joints
        ? {
            joints: inst.bones
              .filter((b) => joints === "all" || joints.has(b.name))
              .map((b) => ({
                name: b.name,
                parent: b.parent,
                ...sampleOf(worldFrame((nat.bones.get(b.name) as Group).mesh)),
              })),
          }
        : {}),
      clip: info?.clock
        ? {
            animation: info.animation,
            start: info.start,
            end: info.end,
            duration: info.duration,
            loop: info.loop,
            phase: info.clock.phase,
            localTime: info.clock.localTime,
            iteration: info.clock.iteration,
            holding: info.clock.holding,
          }
        : null,
    };
  });
}

/** Read the evaluated native state of the project into plain data (physical coordinates). */
export function readSample(
  owned: Owned,
  session: MotionSession,
  evaluation: Evaluation,
  joints?: ReadonlySet<string> | "all",
): SceneSample {
  const plan = evaluation.plan;
  const instances = readInstances(owned, plan, joints);
  const active = new Set(plan.motion.active);
  const constraints = plan.motion.constraints.map(
    (c, index): SampledConstraint => ({
      index,
      kind: c.kind,
      instance: c.instance,
      chain: c.chain,
      start: c.start,
      end: c.end,
      active: active.has(index),
      ...(c.kind === "follow"
        ? { targetInstance: c.targetInstance, targetAnchor: c.targetAnchor }
        : {}),
      // The held target is part of the sample only while the plant is active at this time; whether
      // the capture cache happens to be warm is never observable.
      ...(c.kind === "plant" && active.has(index) && session.plants.has(index)
        ? { held: session.plants.get(index) as Vec3 }
        : {}),
    }),
  );
  return {
    time: plan.motion.time as number,
    mode: plan.motion.mode === "clip" ? "clip" : "composition",
    instances,
    ik: evaluation.ik,
    constraints,
  };
}

/** Event occurrences in the closed composition interval [from, to] for the session's scene. */
export function eventsFor(
  session: MotionSession,
  plan: RealizationPlan,
  from: number,
  to: number,
  maxBytes?: number,
) {
  const clips = plan.motion.clips.flatMap((c) => {
    const anim = session.model.find("animation", c.animation);
    return anim
      ? [{ instance: c.instance, animation: anim, start: c.start }]
      : [];
  });
  return sceneEvents(clips, from, to, maxBytes);
}

export { activeConstraints };
