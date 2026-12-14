// Pure realization planning: resolved DSL model + target -> everything a host adapter must build.
// No Blockbench dependency. Units are physical (DSL) units; the host scale lives in the adapter.

import { eulerMatrix, mulMat, type Vec3 } from "../dsl/math";
import type {
  ContractChain,
  DeclId,
  MaterialIdentity,
  ResolvedAppearance,
  ResolvedAsset,
  ResolvedComposition,
  ResolvedConstraint,
  ResolvedInstance,
  ResolvedModel,
  ResolvedPartition,
  ResolvedPose,
  ResolvedRig,
  SpaceName,
} from "../dsl/model";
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

export type TargetKind = "asset" | "composition";

export interface RealizeTarget {
  readonly kind: TargetKind;
  /** Qualified declaration id (`doc#name`) or a name that is unique among the model's declarations of that kind. */
  readonly id: string;
  /** Standalone asset only: a named static pose. */
  readonly pose?: string;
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

export interface PlanChain {
  readonly name: string;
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
  } | null;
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
  readonly bones: readonly PlanBone[];
  readonly anchors: readonly PlanAnchor[];
  readonly chains: readonly PlanChain[];
  readonly parts: readonly PlanPart[];
  readonly partitions: readonly ResolvedPartition[];
}

export interface RealizationPlan {
  readonly target: {
    readonly kind: TargetKind;
    readonly id: DeclId;
    readonly pose: DeclId | null;
  };
  /** Unique materials in first-use order. */
  readonly materials: readonly MaterialIdentity[];
  readonly instances: readonly PlanInstance[];
  /** Resolved motion definitions retained for a later evaluator; none of it is evaluated. */
  readonly motion: {
    readonly evaluated: false;
    readonly duration: number;
    readonly clips: readonly {
      readonly instance: string;
      readonly animation: DeclId;
      readonly start: number;
      readonly end: number;
    }[];
    readonly constraints: readonly ResolvedConstraint[];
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
  kind: "asset" | "composition" | "pose" | "production",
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
function posedRig(rig: ResolvedRig, pose: ResolvedPose | null): Posed {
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

/** Plan the realization of one target from a compiled model. Pure; performs no host operation. */
export function planRealization(
  model: ResolvedModel,
  target: RealizeTarget,
  options: RealizeOptions = {},
  evaluated?: EvaluatedAnchors,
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
  let duration = 0;
  let constraints: readonly ResolvedConstraint[] = [];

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
    const appearance = model.find("appearance", asset.appearance);
    inputs.push({
      name: asset.name,
      asset,
      pose,
      explicit: { position: ZERO, rotation: ZERO },
      aligned: null,
      clip: null,
      partitions: appearance?.partitions ?? [],
    });
  } else {
    if (target.pose !== undefined)
      return fail(
        "realize.pose-not-allowed",
        "a composition takes poses per instance from its source; 'pose' applies only to an asset target",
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
      return fail(
        "realize.motion-unevaluated",
        `composition '${comp.id}' declares ${clipped.length} clip(s) and ${comp.constraints.length} constraint(s); motion evaluation is not part of static realization. Request explicit static inspection (rest/instance pose only) to realize its structure`,
      );
    }
    for (const i of comp.instances) {
      const asset = model.find("asset", i.asset) as ResolvedAsset;
      inputs.push({
        name: i.name,
        asset,
        pose: i.pose ? (model.find("pose", i.pose) ?? null) : null,
        explicit: { position: i.position, rotation: i.rotation },
        aligned: i.align,
        clip: i.clip,
        partitions: i.partitions,
      });
    }
  }

  // Posed rigs first: alignment needs anchor frames of the instances it relates.
  const rigs = new Map<string, Posed>();
  for (const inp of inputs) {
    const rig = model.find("rig", inp.asset.rig);
    if (!rig)
      return fail("realize.missing-rig", `rig '${inp.asset.rig}' not found`);
    rigs.set(inp.name, posedRig(rig, inp.pose));
  }

  // Placement frames, resolving initial alignment target-before-source (acyclic by the compiler).
  const placements = new Map<string, Frame>();
  const resolving = new Set<string>();
  const placementOf = (name: string): Frame | undefined => {
    const have = placements.get(name);
    if (have) return have;
    const inp = inputs.find((i) => i.name === name);
    if (!inp || resolving.has(name)) return undefined;
    resolving.add(name);
    let frame: Frame;
    if (inp.aligned) {
      const tgt = placementOf(inp.aligned.targetInstance);
      const tAnchor = rigs
        .get(inp.aligned.targetInstance)
        ?.anchors.find((a) => a.name === inp.aligned?.targetAnchor);
      const own = rigs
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
      for (const n of [name, inp.aligned.targetInstance]) {
        if (inputs.find((i) => i.name === n)?.clip) {
          warnings.push({
            severity: "warning",
            code: "realize.alignment-unevaluated-motion",
            message: `alignment of '${name}' to '${inp.aligned.targetInstance}.${inp.aligned.targetAnchor}' was computed from rest/instance pose; '${n}' has a clip whose time-zero evaluation is not available yet`,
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

  const geometryBoxes = new Map<DeclId, PlanBox[]>();
  const boxesOf = (id: DeclId): PlanBox[] | undefined => {
    const have = geometryBoxes.get(id);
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
    geometryBoxes.set(id, list);
    return list;
  };
  const materialSeen = new Map<string, MaterialIdentity>();
  const instances: PlanInstance[] = [];

  for (const inp of inputs) {
    const posed = rigs.get(inp.name) as Posed;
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
          const boxes = boxesOf(p.geometry);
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

    const chains: PlanChain[] = [];
    for (const c of rig.chains) {
      const pc = planChain(c, rig, posed, inp.pose, placementFrame);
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
      bones: posed.bones,
      anchors: posed.anchors,
      chains,
      parts,
      partitions: inp.partitions,
    });
  }

  return {
    ok: true,
    plan: {
      target: { kind: target.kind, id: targetId, pose: poseId },
      materials: [...materialSeen.values()],
      instances,
      motion: {
        evaluated: false,
        duration,
        clips: inputs.flatMap((i) =>
          i.clip
            ? [
                {
                  instance: i.name,
                  animation: i.clip.animation,
                  start: i.clip.start,
                  end: i.clip.end,
                },
              ]
            : [],
        ),
        constraints,
      },
      warnings,
    },
  };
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
  pose: ResolvedPose | null,
  placement: Frame,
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
  if (t) {
    const asset =
      t.space === "composition"
        ? apply(invert(placement), t.position)
        : t.space === "asset"
          ? t.position
          : apply(parentFrame, t.position);
    target = {
      space: t.space,
      authored: t.position,
      asset,
      distanceFromRoot: Math.hypot(
        asset[0] - root.frame.t[0],
        asset[1] - root.frame.t[1],
        asset[2] - root.frame.t[2],
      ),
    };
  }
  return {
    ok: true,
    chain: {
      name: c.name,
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
    },
  };
}
