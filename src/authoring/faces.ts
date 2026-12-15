// Pure mapping of authored appearance bindings onto planned cuboid faces: which cube face of the
// realization plan receives which patch region, with the patch coordinate of each face corner.
// Used before any native mutation (validation) and again when native objects are decorated.

import { apply, compose, frameOf, type Vec3 } from "../realize/frames";
import type { RealizationPlan } from "../realize/plan";
import type { FaceName } from "./appearance";
import type { DecodedWire } from "./wire";

export interface FaceMap {
  readonly instance: string;
  readonly part: string;
  readonly boxIndex: number;
  readonly face: FaceName;
  readonly patch: string;
  /** Patch fraction (s along U, t along V, both 0..1) per corner; key is `${x}${y}${z}` bits (1 = box max). */
  readonly corners: ReadonlyMap<string, readonly [number, number]>;
  /** Base material id of the box. */
  readonly material: string;
}

const AXIS: Readonly<Record<FaceName, readonly [number, number]>> = {
  east: [0, 1],
  west: [0, 0],
  up: [1, 1],
  down: [1, 0],
  south: [2, 1],
  north: [2, 0],
};
const DIRECTION: Readonly<Record<FaceName, Vec3>> = {
  east: [1, 0, 0],
  west: [-1, 0, 0],
  up: [0, 1, 0],
  down: [0, -1, 0],
  south: [0, 0, 1],
  north: [0, 0, -1],
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export type FaceResult =
  | { readonly ok: true; readonly faces: readonly FaceMap[] }
  | { readonly ok: false; readonly error: string };

function resolveInner(wire: DecodedWire, plan: RealizationPlan): FaceResult {
  const faces: FaceMap[] = [];
  const patches = new Map(wire.patches.map((p) => [p.id, p]));
  for (const b of wire.bindings) {
    const patch = patches.get(b.patch);
    if (!patch)
      return {
        ok: false,
        error: `authoring: binding references unknown patch '${b.patch}'`,
      };
    const inst = plan.instances.find((i) => i.asset === b.asset);
    if (!inst)
      return {
        ok: false,
        error: `authoring: binding names asset '${b.asset}', which is not part of the realized target (${plan.instances.map((i) => i.asset).join(", ")})`,
      };
    const part = inst.parts.find((p) => p.name === b.part);
    if (!part)
      return {
        ok: false,
        error: `authoring: asset '${b.asset}' has no part '${b.part}'`,
      };
    const bone = inst.bones.find((x) => x.name === part.bone);
    if (!bone)
      return {
        ok: false,
        error: `authoring: part '${b.part}' is attached to unknown bone '${part.bone}'`,
      };
    const frame = compose(bone.frame, frameOf(part.position, part.rotation));
    const n = cross(patch.u, patch.v);
    const d = dot(n, patch.origin);
    const normalAsset = ((): Vec3 => {
      const v = apply({ r: frame.r, t: [0, 0, 0] }, DIRECTION[b.face]);
      return [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];
    })();
    if (
      normalAsset[0] !== n[0] ||
      normalAsset[1] !== n[1] ||
      normalAsset[2] !== n[2]
    )
      return {
        ok: false,
        error: `authoring: face ${b.face} of '${b.part}' points ${normalAsset.join(",")} but patch '${b.patch}' faces ${n.join(",")}`,
      };
    const [axis, hiBit] = AXIS[b.face];
    let matched = 0;
    part.boxes.forEach((box, boxIndex) => {
      if (boxIndex !== b.box) return;
      const corners = new Map<string, readonly [number, number]>();
      for (let bits = 0; bits < 8; bits++) {
        const bit: Vec3 = [(bits >> 2) & 1, (bits >> 1) & 1, bits & 1];
        if (bit[axis] !== hiBit) continue;
        const local: Vec3 = [
          bit[0] ? box.hi[0] : box.lo[0],
          bit[1] ? box.hi[1] : box.lo[1],
          bit[2] ? box.hi[2] : box.lo[2],
        ];
        const w = apply(frame, local);
        const cm: Vec3 = [
          Math.round(w[0] * 100),
          Math.round(w[1] * 100),
          Math.round(w[2] * 100),
        ];
        if (
          Math.abs(w[0] * 100 - cm[0]) > 1e-6 ||
          Math.abs(w[1] * 100 - cm[1]) > 1e-6 ||
          Math.abs(w[2] * 100 - cm[2]) > 1e-6
        )
          throw new Error(
            `authoring: part '${b.part}' is not on the centimeter lattice`,
          );
        if (dot(n, cm) !== d) return;
        const rel: Vec3 = [
          cm[0] - patch.origin[0],
          cm[1] - patch.origin[1],
          cm[2] - patch.origin[2],
        ];
        const s = dot(patch.u, rel) / (patch.width * patch.stepCm);
        const t = dot(patch.v, rel) / (patch.height * patch.stepCm);
        corners.set(`${bit[0]}${bit[1]}${bit[2]}`, [s, t]);
      }
      if (corners.size !== 4) return;
      for (const [s, t] of corners.values())
        if (s < 0 || s > 1 || t < 0 || t > 1)
          throw new Error(
            `authoring: face ${b.face} of '${b.part}' lies partly outside patch '${b.patch}'`,
          );
      matched++;
      faces.push({
        instance: inst.name,
        part: part.name,
        boxIndex,
        face: b.face,
        patch: b.patch,
        corners,
        material: box.material,
      });
    });
    if (matched === 0)
      return {
        ok: false,
        error: `authoring: face ${b.face} of '${b.part}' is not on the plane of patch '${b.patch}' (box ${b.box})`,
      };
  }
  return { ok: true, faces };
}

export function resolveFaces(
  wire: DecodedWire,
  plan: RealizationPlan,
): FaceResult {
  try {
    return resolveInner(wire, plan);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
