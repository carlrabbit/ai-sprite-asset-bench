// Explicit, authoring-time retargeting of one clip from a source rig to a target rig. The result
// is an ordinary clip (and base pose) of the target's exact contract: immutable copied key data,
// no reference to the source clip or rig, nothing adapted at playback. Nothing is inferred from
// names: every joint, chain, anchor and replaced channel is stated by the caller.

import { AuthoringError } from "../authoring/types";
import {
  branchProblem,
  eulerMatrix,
  type Mat3,
  matQuat,
  mulMat,
  mulVec,
  quatPower,
} from "../domain/math";
import { matrixToEuler, transpose } from "../realize/frames";
import { quatMatrix } from "../realize/motion";
import {
  type AnimationDef,
  animation,
  type PoseDef,
  pose,
  type RigDef,
  type Track,
  type Vec3,
} from "./values";

/** A proper rotation (row-major 3x3) taking source-local vectors to target-local vectors. */
export type Basis = Mat3;

/** The basis given by Euler degrees (X, then Y, then Z about fixed axes). */
export const eulerBasis = (degrees: Vec3): Basis => eulerMatrix(degrees);

/** Where a source joint's motion goes. */
export type JointMap =
  | { readonly to: string; readonly basis?: Basis }
  /** A serial chain of target joints that together take the source rotation by these weights. */
  | {
      readonly split: readonly {
        readonly to: string;
        readonly weight: number;
      }[];
      readonly basis?: Basis;
    };

/** How a displacement of this joint adapts (the joint itself comes from `joints`). */
export interface TranslationRule {
  /** Per source axis; the root defaults to 1 (absolute travel), every other joint must state it. */
  readonly scale?: Vec3;
}

/**
 * Corresponding reference orientations of an anatomical chain's end anchor. Oriented targets are
 * absolute frames in their declared space, so they carry over relative to these references:
 * `target = targetRef * C * (inverse(sourceRef) * source) * inverse(C)` (column vectors).
 */
export interface OrientationReference {
  /** Euler degrees, in the declared space of the source's targets. */
  readonly source: Vec3;
  /** Euler degrees, in that space of the target. */
  readonly target: Vec3;
  /** C: proper rotation taking source reference-local axes to target reference-local axes. */
  readonly basis: Basis;
}

export type ChainMap = {
  readonly to: string;
  /** Source anchor to target anchor, for oriented targets with a source anchor. */
  readonly anchors?: Readonly<Record<string, string>>;
} & (
  | {
      /** An absolute target (composition, or distances from the actor's origin): unchanged. */
      readonly intent: "external";
    }
  | {
      /** Relative to the anatomy: ref.target + basis * scale * (source - ref.source). */
      readonly intent: "anatomical";
      readonly reference: { readonly source: Vec3; readonly target: Vec3 };
      readonly scale: Vec3;
      /** Maps displacement axes of the target space. */
      readonly basis?: Basis;
      /** Required when the chain has oriented channels. */
      readonly orientation?: OrientationReference;
    }
);

export interface ChannelRef {
  readonly property: "rotate" | "translate" | "target";
  readonly target: string;
}

/** Source channels that are not mapped but replaced by stated target tracks. */
export interface Replacement {
  readonly channels: readonly ChannelRef[];
  readonly tracks: readonly Track[];
  readonly rationale: string;
}

export interface RetargetSpec {
  /** Key of the new clip (its base pose is `<key>_base`). */
  readonly key: string;
  readonly clip: AnimationDef;
  readonly source: RigDef;
  readonly target: RigDef;
  /** Joint correspondence by source joint: every animated joint and every mapped chain end. */
  readonly joints: Readonly<Record<string, JointMap>>;
  readonly translations?: Readonly<Record<string, TranslationRule>>;
  readonly chains?: Readonly<Record<string, ChainMap>>;
  readonly replace?: readonly Replacement[];
}

/** Explicit identity correspondence for the listed joints (the same name on both rigs). */
export const sameJoints = (
  names: readonly string[],
): Record<string, JointMap> =>
  Object.fromEntries(names.map((n) => [n, { to: n }]));

const fail = (code: string, message: string, member?: string): never => {
  throw new AuthoringError(`retarget.${code}`, message, member);
};

interface Skeleton {
  readonly parents: ReadonlyMap<string, string | null>;
  readonly rootName: string;
  readonly rest: ReadonlyMap<string, Vec3>;
  readonly anchors: ReadonlyMap<string, string>;
  readonly chains: ReadonlyMap<string, readonly string[]>;
}

function skeleton(rig: RigDef): Skeleton {
  const c = rig.contract;
  const parents = new Map(c.bones.map((b) => [b.name, b.parent ?? null]));
  const path = (end: string, root: string): string[] => {
    const out = [end];
    let at: string | null = end;
    while (at !== root) {
      at = parents.get(at as string) ?? null;
      if (at === null)
        return fail("source-contract", `chain root '${root}' is above no end`);
      out.push(at);
    }
    return out.reverse();
  };
  return {
    parents,
    rootName: c.bones.find((b) => (b.parent ?? null) === null)?.name ?? "",
    rest: new Map(
      rig.bones.map((b) => [b.name, (b.rotation ?? [0, 0, 0]) as Vec3]),
    ),
    anchors: new Map((c.anchors ?? []).map((a) => [a.name, a.bone])),
    chains: new Map((c.chains ?? []).map((x) => [x.name, path(x.end, x.root)])),
  };
}

const isAncestor = (s: Skeleton, a: string, b: string): boolean => {
  for (let p = s.parents.get(b) ?? null; p; p = s.parents.get(p) ?? null)
    if (p === a) return true;
  return false;
};

const finite = (v: readonly number[]): boolean => v.every(Number.isFinite);

function checkBasis(basis: Basis | undefined, where: string): void {
  if (basis === undefined) return;
  const ok = basis.length === 9 && finite(basis);
  const product = ok ? mulMat(basis, transpose(basis)) : null;
  const orthonormal = product?.every(
    (v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9,
  );
  const m = basis as readonly number[] as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const det = ok
    ? m[0] * (m[4] * m[8] - m[5] * m[7]) -
      m[1] * (m[3] * m[8] - m[5] * m[6]) +
      m[2] * (m[3] * m[7] - m[4] * m[6])
    : 0;
  if (!orthonormal || !(det > 0))
    fail(
      "basis",
      `the basis of '${where}' must be a proper rotation (orthonormal, determinant +1)`,
      where,
    );
}

function checkScale(scale: Vec3, where: string): void {
  if (!(scale.length === 3 && scale.every((v) => Number.isFinite(v) && v > 0)))
    fail("scale", `the scale of '${where}' must be finite and positive`, where);
}

const same = (v: Vec3): [number, number, number] => [v[0], v[1], v[2]];

/** C D C^-1 as Euler degrees; identity keeps the authored numbers exactly. */
function turned(basis: Basis | undefined, value: Vec3): Vec3 {
  if (!basis) return same(value);
  return matrixToEuler(
    mulMat(mulMat(basis, eulerMatrix(value)), transpose(basis)),
  );
}

const moved = (basis: Basis | undefined, scale: Vec3, v: Vec3): Vec3 => {
  const s: Vec3 = [v[0] * scale[0], v[1] * scale[1], v[2] * scale[2]];
  return basis ? mulVec(basis, s) : s;
};

const fractionOf = (value: Vec3, weight: number): Vec3 =>
  matrixToEuler(quatMatrix(quatPower(matQuat(eulerMatrix(value)), weight)));

function destinations(map: JointMap): { to: string; weight: number | null }[] {
  return "split" in map
    ? map.split.map((s) => ({ to: s.to, weight: s.weight }))
    : [{ to: map.to, weight: null }];
}

/** The correspondence itself: existing joints, one destination each, matching anatomy. */
function checkJoints(
  spec: RetargetSpec,
  source: Skeleton,
  target: Skeleton,
): void {
  const used = new Map<string, string>();
  for (const [from, map] of Object.entries(spec.joints)) {
    if (!source.parents.has(from))
      fail("unknown-source", `the source has no joint '${from}'`, from);
    checkBasis(map.basis, from);
    const list = destinations(map);
    if (list.length === 0) fail("split", `'${from}' splits into nothing`, from);
    for (const [i, d] of list.entries()) {
      if (!target.parents.has(d.to))
        fail("unknown-target", `the target has no joint '${d.to}'`, d.to);
      const other = used.get(d.to);
      if (other !== undefined)
        fail(
          "duplicate-destination",
          `target joint '${d.to}' receives both '${other}' and '${from}'`,
          d.to,
        );
      used.set(d.to, from);
      if (d.weight === null) continue;
      if (!(Number.isFinite(d.weight) && d.weight >= 0))
        fail("split", `the weights of '${from}' must be nonnegative`, from);
      if (i === 0) continue;
      const above = list[i - 1] as { to: string };
      if (target.parents.get(d.to) !== above.to)
        fail(
          "split",
          `the split of '${from}' must be a serial chain: '${d.to}' is not a child of '${above.to}'`,
          from,
        );
      if (!(target.rest.get(d.to) as Vec3).every((v) => v === 0))
        fail(
          "split",
          `the split of '${from}' needs aligned axes: '${d.to}' has a rest rotation`,
          from,
        );
    }
    if ("split" in map) {
      const sum = map.split.reduce((n, s) => n + s.weight, 0);
      if (!(Math.abs(sum - 1) < 1e-9))
        fail("split", `the weights of '${from}' sum to ${sum}, not 1`, from);
    }
  }
}

/** Ancestry among mapped joints must agree on both rigs. */
function checkAnatomy(
  spec: RetargetSpec,
  source: Skeleton,
  target: Skeleton,
): void {
  const entries = Object.entries(spec.joints);
  for (const [a, ma] of entries)
    for (const [b, mb] of entries) {
      if (a === b) continue;
      const above = destinations(ma).at(-1) as { to: string };
      const below = destinations(mb)[0] as { to: string };
      if (isAncestor(source, a, b) !== isAncestor(target, above.to, below.to))
        fail(
          "incompatible",
          `incompatible anatomy: '${a}' ${isAncestor(source, a, b) ? "is" : "is not"} above '${b}' on the source, unlike '${above.to}' and '${below.to}' on the target`,
          b,
        );
    }
}

function checkOrientation(o: OrientationReference, chain: string): void {
  for (const v of [o.source, o.target])
    if (!(v?.length === 3 && finite(v)))
      fail(
        "reference",
        `the reference orientations of '${chain}' must be finite Euler degrees, source and target`,
        chain,
      );
  if (o.basis === undefined)
    fail("basis", `'${chain}' needs an orientation basis`, chain);
  checkBasis(o.basis, chain);
}

/** target = targetRef C (sourceRef^-1 source) C^-1, as Euler degrees. */
function reoriented(o: OrientationReference): (v: Vec3) => Vec3 {
  const into = mulMat(eulerMatrix(o.target), o.basis);
  const sourceRef = transpose(eulerMatrix(o.source));
  const back = transpose(o.basis);
  // constant factors on both sides, so shortest-path interpolation between keys carries over
  return (v) =>
    matrixToEuler(
      mulMat(into, mulMat(mulMat(sourceRef, eulerMatrix(v)), back)),
    );
}

function checkChains(
  spec: RetargetSpec,
  source: Skeleton,
  target: Skeleton,
): void {
  const used = new Set<string>();
  for (const [from, map] of Object.entries(spec.chains ?? {})) {
    const a =
      source.chains.get(from) ??
      fail("unknown-source", `the source has no chain '${from}'`, from);
    const b =
      target.chains.get(map.to) ??
      fail("unknown-target", `the target has no chain '${map.to}'`, map.to);
    if (used.has(map.to))
      fail(
        "duplicate-destination",
        `chain '${map.to}' is mapped twice`,
        map.to,
      );
    used.add(map.to);
    if (a.length !== b.length)
      fail(
        "incompatible-chain",
        `chain '${from}' (${a.join(" > ")}) does not correspond to '${map.to}' (${b.join(" > ")}): the chains differ in length`,
        from,
      );
    for (const [i, name] of a.entries()) {
      const joint = spec.joints[name];
      const to = joint && "to" in joint ? joint.to : undefined;
      if (to !== b[i])
        fail(
          "incompatible-chain",
          `chain '${from}' to '${map.to}': joint '${name}' must map one to one to '${b[i]}', ${
            joint === undefined
              ? "but it is not mapped"
              : to === undefined
                ? "but it is split"
                : `not to '${to}'`
          }`,
          name,
        );
    }
    if (map.intent === "anatomical") {
      checkScale(map.scale, from);
      checkBasis(map.basis, from);
      if (!finite(map.reference.source) || !finite(map.reference.target))
        fail("reference", `the reference of '${from}' must be finite`, from);
      if (map.orientation) checkOrientation(map.orientation, from);
    }
    for (const [sa, ta] of Object.entries(map.anchors ?? {})) {
      if (source.anchors.get(sa) !== a.at(-1))
        fail("anchor", `'${sa}' is not an anchor on the end of '${from}'`, sa);
      if (target.anchors.get(ta) !== b.at(-1))
        fail(
          "anchor",
          `'${ta}' is not an anchor on the end of '${map.to}'`,
          ta,
        );
    }
  }
}

interface MappedTarget {
  readonly chain: string;
  readonly position: (v: Vec3) => Vec3;
  readonly orientation: (v: Vec3) => Vec3;
  readonly anchor: string | undefined;
}

function mapTarget(
  spec: RetargetSpec,
  chain: string,
  space: string,
  anchor: string | undefined,
  oriented: boolean,
): MappedTarget {
  const map =
    spec.chains?.[chain] ??
    fail("unmapped", `active target channel '${chain}' is not mapped`, chain);
  if (map.intent === "external" && space === "local")
    fail(
      "intent",
      `'${chain}' is a local target (relative to anatomy); give it an anatomical rule`,
      chain,
    );
  if (map.intent === "anatomical" && space === "composition")
    fail(
      "intent",
      `'${chain}' is a composition target (external); it cannot adapt to anatomy`,
      chain,
    );
  const turn =
    map.intent === "anatomical" && oriented
      ? reoriented(
          map.orientation ??
            fail(
              "reference",
              `'${chain}' is oriented: state the reference orientations and basis of its anatomical mapping`,
              chain,
            ),
        )
      : same;
  const mapped =
    anchor === undefined
      ? undefined
      : (map.anchors?.[anchor] ??
        fail("anchor", `source anchor '${anchor}' is not mapped`, anchor));
  if (map.intent === "external")
    return {
      chain: map.to,
      position: same,
      orientation: same,
      anchor: mapped,
    };
  const { reference, scale, basis } = map;
  return {
    chain: map.to,
    position: (v) => {
      const d = moved(basis, scale, [
        v[0] - reference.source[0],
        v[1] - reference.source[1],
        v[2] - reference.source[2],
      ]);
      return [
        reference.target[0] + d[0],
        reference.target[1] + d[1],
        reference.target[2] + d[2],
      ];
    },
    orientation: turn,
    anchor: mapped,
  };
}

function translation(
  spec: RetargetSpec,
  source: Skeleton,
  bone: string,
): { to: string; value: (v: Vec3) => Vec3 } {
  const map =
    spec.joints[bone] ??
    fail("unmapped", `active translation of '${bone}' is not mapped`, bone);
  if (!("to" in map))
    return fail("split", `'${bone}' is split; its translation cannot be`, bone);
  const scale =
    spec.translations?.[bone]?.scale ??
    (bone === source.rootName
      ? ([1, 1, 1] as const)
      : fail(
          "scale",
          `'${bone}' is translated: state its scale in 'translations'`,
          bone,
        ));
  checkScale(scale, bone);
  return { to: map.to, value: (v) => moved(map.basis, scale, v) };
}

const rotationMap = (spec: RetargetSpec, bone: string): JointMap =>
  spec.joints[bone] ??
  fail("unmapped", `active rotation of '${bone}' is not mapped`, bone);

const channel = (c: ChannelRef): string => `${c.property}:${c.target}`;

/** Reference orientations are stated in one space; a chain's oriented channels must share it. */
function checkSpaces(
  spec: RetargetSpec,
  kept: (property: ChannelRef["property"], name: string) => boolean,
): void {
  const spaces = new Map<string, string>();
  const note = (chain: string, space: string): void => {
    if (spec.chains?.[chain]?.intent !== "anatomical") return;
    if (!kept("target", chain)) return;
    const first = spaces.get(chain) ?? space;
    if (first !== space)
      fail(
        "reference",
        `'${chain}' has oriented targets in '${first}' and '${space}' space; one pair of reference orientations cannot serve both`,
        chain,
      );
    spaces.set(chain, first);
  };
  for (const r of spec.clip.basePose?.targets ?? [])
    if (r.orientation !== undefined) note(r.chain, r.space);
  for (const t of spec.clip.tracks ?? [])
    if (
      t.property === "target" &&
      t.keys.some((k) => k.orientation !== undefined)
    )
      note(t.target, t.space as string);
}

export function retargetClip(spec: RetargetSpec): AnimationDef {
  const { clip } = spec;
  if (clip.contract !== spec.source.contract)
    fail(
      "source-contract",
      `clip '${clip.key}' belongs to contract '${clip.contract.key}', not to the source rig's '${spec.source.contract.key}'`,
      clip.key,
    );
  const source = skeleton(spec.source);
  const target = skeleton(spec.target);
  checkJoints(spec, source, target);
  checkChains(spec, source, target);
  checkAnatomy(spec, source, target);
  for (const bone of Object.keys(spec.translations ?? {}))
    if (!source.parents.has(bone))
      fail("unknown-source", `the source has no joint '${bone}'`, bone);

  const active = new Set<string>([
    ...(clip.tracks ?? []).map(channel),
    ...(clip.basePose?.rotations ?? []).map((r) => `rotate:${r.bone}`),
    ...(clip.basePose?.translations ?? []).map((r) => `translate:${r.bone}`),
    ...(clip.basePose?.targets ?? []).map((r) => `target:${r.chain}`),
  ]);
  const replaced = new Set<string>();
  for (const r of spec.replace ?? []) {
    if (!r.rationale.trim())
      fail("replacement", "a replacement needs a rationale");
    for (const c of r.channels) {
      const k = channel(c);
      if (!active.has(k))
        fail("replacement", `'${k}' is not an active channel`, c.target);
      if (replaced.has(k))
        fail("replacement", `'${k}' is replaced twice`, c.target);
      replaced.add(k);
    }
  }
  const kept = (property: ChannelRef["property"], name: string): boolean =>
    !replaced.has(`${property}:${name}`);

  checkSpaces(spec, kept);

  const tracks: Track[] = [];
  for (const t of clip.tracks ?? []) {
    if (!kept(t.property, t.target)) continue;
    if (t.fraction !== undefined)
      fail("unsupported", `'${t.target}' already is a split track`, t.target);
    const extra = t.interpolation ? { interpolation: t.interpolation } : {};
    const keys = (
      value: (v: Vec3) => Vec3,
      orientation?: (v: Vec3) => Vec3,
    ): Track["keys"] =>
      t.keys.map((k) => ({
        time: k.time,
        value: value(k.value as Vec3) as [number, number, number],
        ...(k.orientation !== undefined && orientation
          ? {
              orientation: orientation(k.orientation as Vec3) as [
                number,
                number,
                number,
              ],
            }
          : {}),
      }));
    if (t.property === "rotate") {
      const map = rotationMap(spec, t.target);
      const turnedKeys = keys((v) => turned(map.basis, v));
      for (const d of destinations(map)) {
        if (d.weight !== null) {
          const problem = branchProblem(
            turnedKeys,
            t.interpolation ?? "linear",
          );
          if (problem) fail("branch", `'${t.target}': ${problem}`, t.target);
        }
        tracks.push({
          property: "rotate",
          target: d.to,
          ...extra,
          ...(d.weight === null ? {} : { fraction: d.weight }),
          keys: structuredClone(turnedKeys),
        });
      }
    } else if (t.property === "translate") {
      const rule = translation(spec, source, t.target);
      tracks.push({
        property: "translate",
        target: rule.to,
        ...extra,
        keys: keys(rule.value),
      });
    } else {
      const rule = mapTarget(
        spec,
        t.target,
        t.space as string,
        t.anchor,
        t.keys.some((k) => k.orientation !== undefined),
      );
      tracks.push({
        property: "target",
        target: rule.chain,
        ...(t.space ? { space: t.space } : {}),
        ...(rule.anchor ? { anchor: rule.anchor } : {}),
        ...extra,
        keys: keys(rule.position, rule.orientation),
      });
    }
  }
  const written = new Set(tracks.map(channel));
  for (const r of spec.replace ?? [])
    for (const t of r.tracks) {
      const pool = t.property === "target" ? target.chains : target.parents;
      if (!pool.has(t.target))
        fail("unknown-target", `the target has no '${t.target}'`, t.target);
      if (written.has(channel(t)))
        fail(
          "duplicate-destination",
          `replacement track '${channel(t)}' collides with another channel`,
          t.target,
        );
      written.add(channel(t));
      tracks.push(structuredClone(t));
    }

  const base = clip.basePose ? retargetBase(spec, source, kept) : undefined;
  return animation({
    key: spec.key,
    contract: spec.target.contract,
    duration: clip.duration,
    loop: clip.loop,
    ...(base ? { basePose: base } : {}),
    tracks,
    ...(clip.events ? { events: structuredClone(clip.events) } : {}),
  });
}

function retargetBase(
  spec: RetargetSpec,
  source: Skeleton,
  kept: (property: ChannelRef["property"], name: string) => boolean,
): PoseDef {
  const base = spec.clip.basePose as PoseDef;
  const rotations: { bone: string; value: [number, number, number] }[] = [];
  for (const r of base.rotations ?? []) {
    if (!kept("rotate", r.bone)) continue;
    const map = rotationMap(spec, r.bone);
    const value = turned(map.basis, r.value as Vec3);
    for (const d of destinations(map)) {
      if (d.weight !== null) {
        const problem = branchProblem([{ time: 0, value }], "step");
        if (problem) fail("branch", `'${r.bone}': ${problem}`, r.bone);
      }
      rotations.push({
        bone: d.to,
        value: same(d.weight === null ? value : fractionOf(value, d.weight)),
      });
    }
  }
  const translations = (base.translations ?? [])
    .filter((r) => kept("translate", r.bone))
    .map((r) => {
      const rule = translation(spec, source, r.bone);
      return { bone: rule.to, value: same(rule.value(r.value as Vec3)) };
    });
  const targets = (base.targets ?? [])
    .filter((r) => kept("target", r.chain))
    .map((r) => {
      const rule = mapTarget(
        spec,
        r.chain,
        r.space,
        r.anchor,
        r.orientation !== undefined,
      );
      return {
        chain: rule.chain,
        space: r.space,
        position: same(rule.position(r.position as Vec3)),
        ...(r.orientation
          ? { orientation: same(rule.orientation(r.orientation as Vec3)) }
          : {}),
        ...(rule.anchor ? { anchor: rule.anchor } : {}),
      };
    });
  return pose({
    key: `${spec.key}_base`,
    contract: spec.target.contract,
    rotations,
    translations,
    targets,
  });
}
