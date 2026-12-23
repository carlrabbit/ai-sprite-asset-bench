// Pure realization planning: resolved DSL model + target -> everything a host adapter must build.
// No Blockbench dependency. Units are physical (DSL) units; the host scale lives in the adapter.

import { eulerMatrix, mulMat, type Vec3 } from "../domain/math";
import type {
  ContractChain,
  DeclId,
  MaterialIdentity,
  ResolvedAnimation,
  ResolvedAppearance,
  ResolvedAsset,
  ResolvedComposition,
  ResolvedConstraint,
  ResolvedInstance,
  ResolvedModel,
  ResolvedPartition,
  ResolvedPose,
  ResolvedRegion,
  ResolvedRig,
  SpaceName,
} from "../domain/model";
import { cuboidPhysical, decomposeCuboids } from "./cuboids";
import {
  apply,
  compose,
  type Frame,
  frameOf,
  IDENTITY_FRAME,
  invert,
  matrixToEuler,
} from "./frames";
import {
  activeConstraints,
  type ClipClock,
  type ClipInput,
  type PoseData,
  sampleInstance,
  type TimeDomain,
  timeProblem,
} from "./motion";

export type TargetKind = "asset" | "composition";

export interface RealizeTarget {
  readonly kind: TargetKind;
  /** Qualified declaration id (`doc#name`) or a name that is unique among the model's declarations of that kind. */
  readonly id: string;
  /**
   * Standalone asset only: a named static pose. Together with `animation` it is the initial
   * (instance) pose the clip's channels replace.
   */
  readonly pose?: string;
  /** Standalone asset only: a compatible animation, evaluated by continuous time. */
  readonly animation?: string;
  /**
   * Time in seconds the realized state represents (default 0). Needs an animation (asset) or a
   * composition that declares motion; a composition accepts 0..duration, a standalone clip any
   * finite non-negative time (loop wraps, otherwise the terminal pose holds).
   */
  readonly time?: number;
}

/**
 * How one plan is evaluated in time. Internal to the evaluator: the plan for a time depends on
 * the frozen placement, which constraints take part, and the plant positions captured for them.
 */
export interface MotionRequest {
  /** Overrides `target.time`. */
  readonly time?: number;
  /** Frozen instance placements (composition space). Absent: placed by alignment at time zero. */
  readonly placements?: ReadonlyMap<string, Frame>;
  /** Constraint indexes that do not take part (all of them for the baseline used by alignment). */
  readonly skip?: ReadonlySet<number>;
  /** Captured composition-space plant positions by constraint index. */
  readonly plants?: ReadonlyMap<number, Vec3>;
}

export interface RealizeOptions {
  /**
   * Explicitly request rest/instance-pose-only structural inspection of a composition that
   * declares clips or constraints. Without it such a composition is refused: motion is not evaluated.
   */
  readonly staticInspection?: boolean;
}

/**
 * Anchor frames evaluated after the static pose (native IK included), in asset space, keyed by
 * `evaluatedAnchorKey`. Placement by alignment uses these instead of the FK-only frames.
 */
export type EvaluatedAnchors = ReadonlyMap<string, Frame>;
export const evaluatedAnchorKey = (instance: string, anchor: string): string =>
  `${instance}\u0000${anchor}`;

export interface RealizeDiagnostic {
  readonly severity: "error" | "warning";
  /** Stable dotted code, `realize.*` family. */
  readonly code: string;
  readonly message: string;
  readonly target?: string;
  readonly member?: string;
}

export interface PlanBox {
  /** Geometry-frame physical bounds (lo/density - origin, hi/density - origin). */
  readonly lo: Vec3;
  readonly hi: Vec3;
  /** Integer cell bounds, half-open. */
  readonly cellLo: Vec3;
  readonly cellHi: Vec3;
  readonly material: string;
}

export interface PlanPart {
  readonly name: string;
  /** Owning physical component path of the asset ("" is its root). */
  readonly component: string;
  readonly partition: string;
  readonly layer: string;
  readonly sublayer: string | null;
  readonly geometry: DeclId;
  readonly bone: string;
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly boxes: readonly PlanBox[];
}

export interface PlanBone {
  readonly name: string;
  readonly parent: string | null;
  /** Authored rest local transform. */
  readonly rest: { readonly position: Vec3; readonly rotation: Vec3 };
  /** Local transform after the static pose's FK offsets (equal to rest without a pose). */
  readonly posed: { readonly position: Vec3; readonly rotation: Vec3 };
  /** Posed world frame in asset space. */
  readonly frame: Frame;
}

export interface PlanAnchor {
  readonly name: string;
  readonly bone: string;
  readonly position: Vec3;
  readonly rotation: Vec3;
  /** Posed world frame in asset space. */
  readonly frame: Frame;
}

export type TargetSource = "pose" | "base" | "track" | "follow" | "plant";

export interface PlanChain {
  readonly name: string;
  /** What currently drives the chain's target (null: no target, the chain is plain FK). */
  readonly driver: TargetSource | null;
  /** The active composition constraint driving this chain, when any. */
  readonly constraint: {
    readonly index: number;
    readonly kind: "follow" | "plant";
    readonly targetInstance?: string;
    readonly targetAnchor?: string;
    /** Oriented follow: the target-anchor-local mating frame. */
    readonly offset?: Frame;
  } | null;
  /** Root-to-end bone path, inclusive. */
  readonly bones: readonly string[];
  readonly source: string;
  readonly end: string;
  /** Pole in asset space. */
  readonly pole: Vec3;
  readonly segmentLengths: readonly number[];
  readonly reach: number;
  /** Bone whose frame holds the controller (the chain root's parent); null = the instance frame. */
  readonly controllerParent: string | null;
  /** End bone pivot in asset space after FK offsets (the inactive controller position). */
  readonly endPivot: Vec3;
  readonly rootPivot: Vec3;
  readonly target: {
    readonly space: SpaceName;
    readonly authored: Vec3;
    /** Same point in asset space. */
    readonly asset: Vec3;
    /** Distance from the chain root pivot, for context only. */
    readonly distanceFromRoot: number;
    /**
     * Oriented targets: desired rotation (Euler degrees in `space`; a follow takes it from the
     * followed anchor at solve time) and the source anchor on the end bone (null: the pivot).
     */
    readonly orientation: Vec3 | null;
    readonly anchor: string | null;
  } | null;
  /** Whether this chain's job also rotates the end bone (an oriented target is in effect). */
  readonly oriented: boolean;
}

export interface PlanInstance {
  readonly name: string;
  readonly asset: DeclId;
  readonly appearance: DeclId;
  readonly rig: DeclId;
  readonly pose: DeclId | null;
  /** Instance frame in composition space (position + Euler degrees). */
  readonly placement: { readonly position: Vec3; readonly rotation: Vec3 };
  readonly placementFrame: Frame;
  readonly aligned: {
    readonly anchor: string;
    readonly targetInstance: string;
    readonly targetAnchor: string;
  } | null;
  readonly clip: ResolvedInstance["clip"];
  /** Clip clock at the evaluated time (null without a clip or when motion is not evaluated). */
  readonly clock: ClipClock | null;
  readonly bones: readonly PlanBone[];
  readonly anchors: readonly PlanAnchor[];
  readonly chains: readonly PlanChain[];
  readonly parts: readonly PlanPart[];
  readonly partitions: readonly ResolvedPartition[];
  /** Component paths of the asset in authored preorder, and its carried regions. */
  readonly components: readonly string[];
  readonly regions: readonly ResolvedRegion[];
}

export interface RealizationPlan {
  readonly target: {
    readonly kind: TargetKind;
    readonly id: DeclId;
    readonly pose: DeclId | null;
    /** Standalone asset clip, or null. */
    readonly animation: DeclId | null;
  };
  /** Unique materials in first-use order. */
  readonly materials: readonly MaterialIdentity[];
  readonly instances: readonly PlanInstance[];
  /** Motion definitions and, when evaluated, the time and clocks the plan represents. */
  readonly motion: {
    /** The plan represents an evaluation at `time` (false: static rest/instance-pose inspection). */
    readonly evaluated: boolean;
    readonly mode: "static" | "clip" | "composition";
    readonly time: number | null;
    /** Clip duration (standalone clip) or composition duration. */
    readonly duration: number;
    readonly domain: TimeDomain | null;
    readonly clips: readonly {
      readonly instance: string;
      readonly animation: DeclId;
      readonly start: number;
      readonly end: number;
      readonly duration: number;
      readonly loop: boolean;
      readonly clock: ClipClock | null;
    }[];
    readonly constraints: readonly ResolvedConstraint[];
    /** Constraint indexes active at the evaluated time and taking part in this plan. */
    readonly active: readonly number[];
  };
  readonly warnings: readonly RealizeDiagnostic[];
}

export type PlanResult =
  | { readonly ok: true; readonly plan: RealizationPlan }
  | { readonly ok: false; readonly diagnostics: readonly RealizeDiagnostic[] };

const ZERO: Vec3 = [0, 0, 0];
const isZero = (v: Vec3): boolean => v[0] === 0 && v[1] === 0 && v[2] === 0;

/** Resolve a caller-supplied declaration reference to a unique qualified id, or explain why not. */
export function resolveDeclarationId(
  model: ResolvedModel,
  kind: "asset" | "composition" | "pose" | "production" | "animation",
  id: string,
): { ok: true; id: DeclId } | { ok: false; diagnostic: RealizeDiagnostic } {
  const all = model.ofKind(kind);
  if (id.includes("#")) {
    const d = model.find(kind, id);
    if (d) return { ok: true, id: d.id };
  } else {
    const same = all.filter((d) => d.name === id);
    if (same.length === 1)
      return { ok: true, id: (same[0] as { id: DeclId }).id };
    if (same.length > 1) {
      return {
        ok: false,
        diagnostic: {
          severity: "error",
          code: "realize.ambiguous-target",
          message: `${kind} '${id}' is declared in several documents (${same.map((d) => d.id).join(", ")}); use the qualified id`,
          target: id,
        },
      };
    }
  }
  return {
    ok: false,
    diagnostic: {
      severity: "error",
      code: "realize.unknown-target",
      message: `no ${kind} '${id}' in the compiled workspace (available: ${all.map((d) => d.id).join(", ") || "none"})`,
      target: id,
    },
  };
}

interface InstanceInput {
  readonly name: string;
  readonly asset: ResolvedAsset;
  readonly pose: ResolvedPose | null;
  /** Clip sampled by time when motion is evaluated. */
  readonly motionClip: ClipInput | null;
  readonly explicit: { position: Vec3; rotation: Vec3 };
  readonly aligned: PlanInstance["aligned"];
  readonly clip: ResolvedInstance["clip"];
  readonly partitions: readonly ResolvedPartition[];
}

interface Posed {
  readonly bones: PlanBone[];
  readonly anchors: PlanAnchor[];
  readonly byBone: Map<string, PlanBone>;
}

/** FK baseline: rest transforms plus the pose's translation and rotation offsets. */
function posedRig(rig: ResolvedRig, pose: PoseData | null): Posed {
  const trans = new Map(pose?.translations.map((t) => [t.bone, t.value]));
  const rots = new Map(pose?.rotations.map((r) => [r.bone, r.value]));
  const byName = new Map(rig.bones.map((b) => [b.name, b]));
  const done = new Map<string, PlanBone>();
  const build = (name: string): PlanBone => {
    const have = done.get(name);
    if (have) return have;
    const b = byName.get(name);
    if (!b) throw new Error(`rig '${rig.id}' lacks bone '${name}'`);
    const parent = b.parent ? build(b.parent) : null;
    const t = trans.get(name);
    const o = rots.get(name);
    const position: Vec3 = t
      ? [b.position[0] + t[0], b.position[1] + t[1], b.position[2] + t[2]]
      : b.position;
    // Rrest * Roffset: the offset is applied after the rest orientation.
    const rotation: Vec3 =
      o && !isZero(o)
        ? matrixToEuler(mulMat(eulerMatrix(b.rotation), eulerMatrix(o)))
        : b.rotation;
    const local = frameOf(position, rotation);
    const frame = parent ? compose(parent.frame, local) : local;
    const out: PlanBone = {
      name,
      parent: b.parent,
      rest: { position: b.position, rotation: b.rotation },
      posed: { position, rotation },
      frame,
    };
    done.set(name, out);
    return out;
  };
  const bones = rig.bones.map((b) => build(b.name));
  const anchors = rig.anchors.map((a): PlanAnchor => {
    const bone = done.get(a.bone) as PlanBone;
    return {
      name: a.name,
      bone: a.bone,
      position: a.position,
      rotation: a.rotation,
      frame: compose(bone.frame, frameOf(a.position, a.rotation)),
    };
  });
  return { bones, anchors, byBone: done };
}

const boxCache = new WeakMap<ResolvedModel, Map<DeclId, PlanBox[]>>();

/** Cuboid decomposition of a geometry, computed once per compiled model (never per sample). */
function boxesFor(model: ResolvedModel, id: DeclId): PlanBox[] | undefined {
  let byId = boxCache.get(model);
  if (!byId) {
    byId = new Map();
    boxCache.set(model, byId);
  }
  const have = byId.get(id);
  if (have) return have;
  const g = model.find("geometry", id);
  if (!g?.volume) return undefined;
  const vol = g.volume;
  const list = decomposeCuboids(vol).map((c): PlanBox => {
    const p = cuboidPhysical(c, vol);
    return {
      lo: p.lo,
      hi: p.hi,
      cellLo: c.lo,
      cellHi: c.hi,
      material: c.material.id,
    };
  });
  byId.set(id, list);
  return list;
}

/**
 * Plan the realization of one target from a compiled model. Pure; performs no host operation.
 * With an animation or a composition that declares motion (and no static inspection) the plan
 * represents the evaluation at one time: channels are sampled from the definitions, placement is
 * frozen from time zero, and active follow/plant constraints are marked on their chains.
 */
export function planRealization(
  model: ResolvedModel,
  target: RealizeTarget,
  options: RealizeOptions = {},
  evaluated?: EvaluatedAnchors,
  request?: MotionRequest,
): PlanResult {
  const fail = (
    code: string,
    message: string,
    member?: string,
  ): PlanResult => ({
    ok: false,
    diagnostics: [
      {
        severity: "error",
        code,
        message,
        target: `${target.kind}:${target.id}`,
        ...(member ? { member } : {}),
      },
    ],
  });
  const warnings: RealizeDiagnostic[] = [];
  const inputs: InstanceInput[] = [];
  let targetId: DeclId;
  let poseId: DeclId | null = null;
  let animationId: DeclId | null = null;
  let duration = 0;
  let constraints: readonly ResolvedConstraint[] = [];
  let mode: "static" | "clip" | "composition" = "static";
  let domain: TimeDomain | null = null;
  let hasMotion = false;
  const clipAnimations = new Map<string, ResolvedAnimation>();

  if (target.kind === "asset") {
    const r = resolveDeclarationId(model, "asset", target.id);
    if (!r.ok) return { ok: false, diagnostics: [r.diagnostic] };
    targetId = r.id;
    const asset = model.find("asset", r.id) as ResolvedAsset;
    let pose: ResolvedPose | null = null;
    if (target.pose !== undefined) {
      const p = resolveDeclarationId(model, "pose", target.pose);
      if (!p.ok) return { ok: false, diagnostics: [p.diagnostic] };
      pose = model.find("pose", p.id) as ResolvedPose;
      poseId = pose.id;
      if (pose.contract !== asset.contract) {
        return fail(
          "realize.pose-incompatible",
          `pose '${pose.id}' is for contract '${pose.contract}' but asset '${asset.id}' uses contract '${asset.contract}'`,
          pose.id,
        );
      }
    }
    let motionClip: ClipInput | null = null;
    let clip: ResolvedInstance["clip"] = null;
    if (target.animation !== undefined) {
      const a = resolveDeclarationId(model, "animation", target.animation);
      if (!a.ok) return { ok: false, diagnostics: [a.diagnostic] };
      const anim = model.find("animation", a.id) as ResolvedAnimation;
      if (anim.contract !== asset.contract)
        return fail(
          "realize.animation-incompatible",
          `animation '${anim.id}' is for contract '${anim.contract}' but asset '${asset.id}' uses contract '${asset.contract}'`,
          anim.id,
        );
      const base = anim.basePose
        ? (model.find("pose", anim.basePose) ?? null)
        : null;
      motionClip = { animation: anim, basePose: base, start: 0 };
      clip = { animation: anim.id, start: 0, end: anim.duration };
      animationId = anim.id;
      mode = "clip";
      hasMotion = true;
      duration = anim.duration;
      domain = {
        kind: "asset",
        duration: anim.duration,
        bounded: false,
        loops: anim.loop ? [{ duration: anim.duration, start: 0 }] : [],
      };
      clipAnimations.set(asset.name, anim);
    }
    const appearance = model.find("appearance", asset.appearance);
    inputs.push({
      name: asset.name,
      asset,
      pose,
      motionClip,
      explicit: { position: ZERO, rotation: ZERO },
      aligned: null,
      clip,
      partitions: appearance?.partitions ?? [],
    });
  } else {
    if (target.pose !== undefined)
      return fail(
        "realize.pose-not-allowed",
        "a composition takes poses per instance from its source; 'pose' applies only to an asset target",
      );
    if (target.animation !== undefined)
      return fail(
        "realize.animation-not-allowed",
        "a composition plays the clips its instances declare; 'animation' applies only to an asset target",
      );
    const r = resolveDeclarationId(model, "composition", target.id);
    if (!r.ok) return { ok: false, diagnostics: [r.diagnostic] };
    targetId = r.id;
    const comp = model.find("composition", r.id) as ResolvedComposition;
    duration = comp.duration;
    constraints = comp.constraints;
    const clipped = comp.instances.filter((i) => i.clip);
    if (
      (clipped.length > 0 || comp.constraints.length > 0) &&
      !options.staticInspection
    ) {
      mode = "composition";
      hasMotion = true;
      domain = {
        kind: "composition",
        duration: comp.duration,
        bounded: true,
        loops: comp.instances.flatMap((i) => {
          const anim = i.clip
            ? model.find("animation", i.clip.animation)
            : undefined;
          return i.clip && anim?.loop
            ? [{ duration: anim.duration, start: i.clip.start }]
            : [];
        }),
      };
    }
    for (const i of comp.instances) {
      const asset = model.find("asset", i.asset) as ResolvedAsset;
      let motionClip: ClipInput | null = null;
      if (i.clip) {
        const anim = model.find("animation", i.clip.animation);
        if (anim) {
          clipAnimations.set(i.name, anim);
          if (hasMotion)
            motionClip = {
              animation: anim,
              basePose: anim.basePose
                ? (model.find("pose", anim.basePose) ?? null)
                : null,
              start: i.clip.start,
            };
        }
      }
      inputs.push({
        name: i.name,
        asset,
        pose: i.pose ? (model.find("pose", i.pose) ?? null) : null,
        motionClip,
        explicit: { position: i.position, rotation: i.rotation },
        aligned: i.align,
        clip: i.clip,
        partitions: i.partitions,
      });
    }
  }

  const requested = request?.time ?? target.time;
  if (requested !== undefined && !hasMotion)
    return fail(
      "realize.time-without-motion",
      target.kind === "asset"
        ? "a time needs an animation: this asset target has none (name an animation, or omit the time)"
        : options.staticInspection
          ? "static inspection does not evaluate motion, so it has no time; omit the time or the static inspection request"
          : "this composition declares no clips or constraints, so it has no time axis; omit the time",
    );
  const time = hasMotion ? (requested ?? 0) : null;
  if (hasMotion && domain) {
    const problem = timeProblem(domain, time);
    if (problem) return fail("realize.time-invalid", problem);
  }
  const t = time ?? 0;
  const skip = request?.skip ?? new Set<number>();
  const activeIdx = hasMotion
    ? activeConstraints(constraints, t).filter((i) => !skip.has(i))
    : [];

  // Sampled (or static) pose data per instance at the requested time, and at time zero for placement.
  const sampled = new Map<string, ReturnType<typeof sampleInstance>>();
  const sampledZero = new Map<string, ReturnType<typeof sampleInstance>>();
  for (const inp of inputs) {
    if (hasMotion) {
      sampled.set(inp.name, sampleInstance(inp.pose, inp.motionClip, t));
      sampledZero.set(
        inp.name,
        t === 0
          ? (sampled.get(inp.name) as ReturnType<typeof sampleInstance>)
          : sampleInstance(inp.pose, inp.motionClip, 0),
      );
    } else {
      const staticPose: PoseData | null = inp.pose;
      const one = { pose: staticPose ?? EMPTY_POSE, clock: null };
      sampled.set(inp.name, one);
      sampledZero.set(inp.name, one);
    }
  }

  // Posed rigs: alignment needs anchor frames of the instances it relates (at time zero).
  const rigsT = new Map<string, Posed>();
  const rigsZero = new Map<string, Posed>();
  for (const inp of inputs) {
    const rig = model.find("rig", inp.asset.rig);
    if (!rig)
      return fail("realize.missing-rig", `rig '${inp.asset.rig}' not found`);
    const st = sampled.get(inp.name) as ReturnType<typeof sampleInstance>;
    const s0 = sampledZero.get(inp.name) as ReturnType<typeof sampleInstance>;
    const posedT = posedRig(rig, st.pose);
    rigsT.set(inp.name, posedT);
    rigsZero.set(inp.name, t === 0 ? posedT : posedRig(rig, s0.pose));
  }

  // Placement frames, resolving initial alignment target-before-source (acyclic by the compiler).
  const placements = new Map<string, Frame>();
  const resolving = new Set<string>();
  const placementOf = (name: string): Frame | undefined => {
    const have = placements.get(name);
    if (have) return have;
    const frozen = hasMotion ? request?.placements?.get(name) : undefined;
    if (frozen) {
      placements.set(name, frozen);
      return frozen;
    }
    const inp = inputs.find((i) => i.name === name);
    if (!inp || resolving.has(name)) return undefined;
    resolving.add(name);
    let frame: Frame;
    if (inp.aligned) {
      const tgt = placementOf(inp.aligned.targetInstance);
      const tAnchor = rigsZero
        .get(inp.aligned.targetInstance)
        ?.anchors.find((a) => a.name === inp.aligned?.targetAnchor);
      const own = rigsZero
        .get(name)
        ?.anchors.find((a) => a.name === inp.aligned?.anchor);
      if (!tgt || !tAnchor || !own) {
        resolving.delete(name);
        return undefined;
      }
      // P = target anchor frame (composition) * inverse(own anchor frame in asset space), using
      // the evaluated (post-IK) anchor frames when the caller supplies them.
      const tFrame =
        evaluated?.get(
          evaluatedAnchorKey(inp.aligned.targetInstance, tAnchor.name),
        ) ?? tAnchor.frame;
      const oFrame =
        evaluated?.get(evaluatedAnchorKey(name, own.name)) ?? own.frame;
      frame = compose(compose(tgt, tFrame), invert(oFrame));
      if (!hasMotion)
        for (const n of [name, inp.aligned.targetInstance]) {
          if (inputs.find((i) => i.name === n)?.clip) {
            warnings.push({
              severity: "warning",
              code: "realize.alignment-unevaluated-motion",
              message: `alignment of '${name}' to '${inp.aligned.targetInstance}.${inp.aligned.targetAnchor}' was computed from rest/instance pose; '${n}' has a clip whose time-zero evaluation was not requested (static inspection)`,
              member: name,
            });
          }
        }
    } else {
      frame = frameOf(inp.explicit.position, inp.explicit.rotation);
    }
    resolving.delete(name);
    placements.set(name, frame);
    return frame;
  };

  const materialSeen = new Map<string, MaterialIdentity>();
  const instances: PlanInstance[] = [];

  for (const inp of inputs) {
    const posed = rigsT.get(inp.name) as Posed;
    const placementFrame = placementOf(inp.name);
    if (!placementFrame)
      return fail(
        "realize.alignment",
        `cannot place instance '${inp.name}': its alignment references an unknown instance or anchor, or is cyclic`,
        inp.name,
      );
    const rig = model.find("rig", inp.asset.rig) as ResolvedRig;
    const appearance = model.find(
      "appearance",
      inp.asset.appearance,
    ) as ResolvedAppearance;

    // Parts keep authored layer/sublayer/part order, which is also the partition membership order.
    const parts: PlanPart[] = [];
    for (const layer of appearance.layers) {
      const groups: { sub: string | null; list: typeof layer.parts }[] = [
        { sub: null, list: layer.parts },
        ...layer.sublayers.map((s) => ({ sub: s.name, list: s.parts })),
      ];
      for (const grp of groups) {
        for (const p of grp.list) {
          const boxes = boxesFor(model, p.geometry);
          if (!boxes)
            return fail(
              "realize.geometry-unavailable",
              `part '${p.name}' of '${inp.name}' references geometry '${p.geometry}' without a concrete volume`,
              p.name,
            );
          for (const b of boxes) {
            if (!materialSeen.has(b.material)) {
              const m = findMaterial(model, p.geometry, b.material);
              if (m) materialSeen.set(b.material, m);
            }
          }
          parts.push({
            name: p.name,
            component: p.component,
            partition:
              grp.sub === null ? layer.name : `${layer.name}/${grp.sub}`,
            layer: layer.name,
            sublayer: grp.sub,
            geometry: p.geometry,
            bone: p.attach,
            position: p.position,
            rotation: p.rotation,
            boxes,
          });
        }
      }
    }

    const st = sampled.get(inp.name) as ReturnType<typeof sampleInstance>;
    const chains: PlanChain[] = [];
    for (const c of rig.chains) {
      // The active follow/plant of this chain, when any (the compiler rejects overlapping ones).
      const k = activeIdx.find((i) => {
        const cs = constraints[i] as ResolvedConstraint;
        return cs.instance === inp.name && cs.chain === c.name;
      });
      const cs = k === undefined ? undefined : constraints[k];
      let override: ChainOverride | undefined;
      if (cs && k !== undefined) {
        if (cs.kind === "plant") {
          override = {
            index: k,
            kind: "plant",
            position: request?.plants?.get(k) ?? null,
          };
        } else {
          const tp = placementOf(cs.targetInstance);
          const ta = rigsT
            .get(cs.targetInstance)
            ?.anchors.find((a) => a.name === cs.targetAnchor);
          if (!tp || !ta)
            return fail(
              "realize.follow-target",
              `follow target '${cs.targetInstance}.${cs.targetAnchor}' of '${inp.name}.${c.name}' is not part of this composition`,
              `${inp.name}.${c.name}`,
            );
          override = {
            index: k,
            kind: "follow",
            targetInstance: cs.targetInstance,
            targetAnchor: cs.targetAnchor,
            ...(cs.orient
              ? {
                  orient: {
                    anchor: cs.orient.anchor,
                    offset: frameOf(
                      cs.orient.offset.position,
                      cs.orient.offset.rotation,
                    ),
                  },
                }
              : {}),
            // Estimate from the FK pose; the evaluator reads the real anchor at solve time.
            position: compose(tp, ta.frame).t,
          };
        }
      }
      const pc = planChain(c, rig, posed, st.pose, placementFrame, override);
      if (!pc.ok) return fail(pc.code, pc.message, `${inp.name}.${c.name}`);
      chains.push(pc.chain);
    }

    instances.push({
      name: inp.name,
      asset: inp.asset.id,
      appearance: appearance.id,
      rig: rig.id,
      pose: inp.pose?.id ?? null,
      placement: {
        position: placementFrame.t,
        rotation: inp.aligned
          ? matrixToEuler(placementFrame.r)
          : inp.explicit.rotation,
      },
      placementFrame,
      aligned: inp.aligned,
      clip: inp.clip,
      clock: hasMotion ? st.clock : null,
      bones: posed.bones,
      anchors: posed.anchors,
      chains,
      parts,
      partitions: inp.partitions,
      components: inp.asset.components,
      regions: inp.asset.regions,
    });
  }

  return {
    ok: true,
    plan: {
      target: {
        kind: target.kind,
        id: targetId,
        pose: poseId,
        animation: animationId,
      },
      materials: [...materialSeen.values()],
      instances,
      motion: {
        evaluated: hasMotion,
        mode,
        time,
        duration,
        domain,
        clips: inputs.flatMap((i) => {
          if (!i.clip) return [];
          const anim = clipAnimations.get(i.name);
          return [
            {
              instance: i.name,
              animation: i.clip.animation,
              start: i.clip.start,
              end: i.clip.end,
              duration: anim?.duration ?? i.clip.end - i.clip.start,
              loop: anim?.loop ?? false,
              clock: hasMotion
                ? ((sampled.get(i.name) as ReturnType<typeof sampleInstance>)
                    .clock ?? null)
                : null,
            },
          ];
        }),
        constraints,
        active: activeIdx,
      },
      warnings,
    },
  };
}

const EMPTY_POSE: PoseData = { rotations: [], translations: [], targets: [] };

interface ChainOverride {
  readonly index: number;
  readonly kind: "follow" | "plant";
  readonly targetInstance?: string;
  readonly targetAnchor?: string;
  /** Oriented follow. */
  readonly orient?: { readonly anchor: string; readonly offset: Frame };
  /** Composition-space position (follow: FK estimate; plant: captured, null until captured). */
  readonly position: Vec3 | null;
}

function findMaterial(
  model: ResolvedModel,
  geometry: DeclId,
  materialId: string,
): MaterialIdentity | undefined {
  const vol = model.find("geometry", geometry)?.volume;
  if (!vol) return undefined;
  for (const c of vol.cells())
    if (c.material.id === materialId) return c.material;
  return undefined;
}

function planChain(
  c: ContractChain & {
    readonly pole: Vec3;
    readonly segmentLengths: readonly number[];
  },
  _rig: ResolvedRig,
  posed: Posed,
  pose: PoseData | null,
  placement: Frame,
  override?: ChainOverride,
):
  | { ok: true; chain: PlanChain }
  | { ok: false; code: string; message: string } {
  const root = posed.byBone.get(c.root) as PlanBone;
  const end = posed.byBone.get(c.end) as PlanBone;
  const parentName = root.parent;
  const parentFrame = parentName
    ? (posed.byBone.get(parentName) as PlanBone).frame
    : IDENTITY_FRAME;
  const t = pose?.targets.find((x) => x.chain === c.name);
  let target: PlanChain["target"] = null;
  let driver: TargetSource | null = null;
  const fromAsset = (
    space: SpaceName,
    authored: Vec3,
    asset: Vec3,
    orientation: Vec3 | null = null,
    anchor: string | null = null,
  ): NonNullable<PlanChain["target"]> => ({
    orientation,
    anchor,
    space,
    authored,
    asset,
    distanceFromRoot: Math.hypot(
      asset[0] - root.frame.t[0],
      asset[1] - root.frame.t[1],
      asset[2] - root.frame.t[2],
    ),
  });
  if (override) {
    driver = override.kind;
    if (override.position)
      target = fromAsset(
        "composition",
        override.position,
        apply(invert(placement), override.position),
        null,
        override.orient?.anchor ?? null,
      );
  } else if (t) {
    driver = t.source ?? "pose";
    const asset =
      t.space === "composition"
        ? apply(invert(placement), t.position)
        : t.space === "asset"
          ? t.position
          : apply(parentFrame, t.position);
    target = fromAsset(
      t.space,
      t.position,
      asset,
      t.orientation ?? null,
      t.anchor ?? null,
    );
  }
  return {
    ok: true,
    chain: {
      name: c.name,
      driver,
      constraint: override
        ? {
            index: override.index,
            kind: override.kind,
            ...(override.targetInstance
              ? {
                  targetInstance: override.targetInstance,
                  targetAnchor: override.targetAnchor as string,
                }
              : {}),
            ...(override.orient ? { offset: override.orient.offset } : {}),
          }
        : null,
      bones: c.bones,
      source: c.root,
      end: c.end,
      pole: c.pole,
      segmentLengths: c.segmentLengths,
      reach: c.segmentLengths.reduce((a, b) => a + b, 0),
      controllerParent: parentName,
      endPivot: end.frame.t,
      rootPivot: root.frame.t,
      target,
      oriented: override
        ? override.orient !== undefined
        : (target?.orientation ?? null) !== null,
    },
  };
}
