// Pure face geometry in part-local coordinates, and resolution of authored appearance bindings onto
// the planned cuboid faces. Used by preparation and, before any native mutation, by the editor.
// Detail is bound in a part's own frame, so it follows the part through any placement or motion.

import { compose, type Frame, frameOf, type Vec3 } from "../realize/frames";
import type {
  PlanBox,
  PlanInstance,
  PlanPart,
  RealizationPlan,
} from "../realize/plan";
import type { LayerMap, RegionalLayer } from "./regional";
import type { V3 } from "./spatial";
import type { DecodedWire } from "./wire";

/** Part-local outward directions, named after the native cube faces (+X east, +Y up, +Z south). */
export type FaceName = "east" | "west" | "up" | "down" | "south" | "north";
/** Order of the six face groups of a native cube mesh. */
export const FACE_NAMES: readonly FaceName[] = [
  "east",
  "west",
  "up",
  "down",
  "south",
  "north",
];
/** Corner-bit axis and value of each face. */
export const FACE_AXIS: Readonly<Record<FaceName, readonly [number, number]>> =
  {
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

export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1] || 0,
  a[2] * b[0] - a[0] * b[2] || 0,
  a[0] * b[1] - a[1] * b[0] || 0,
];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Authored rest frame of every bone (never a posed or animated one), in asset space. */
export function restFrames(inst: PlanInstance): Map<string, Frame> {
  const byName = new Map(inst.bones.map((b) => [b.name, b]));
  const out = new Map<string, Frame>();
  const of = (name: string): Frame | undefined => {
    const have = out.get(name);
    if (have) return have;
    const b = byName.get(name);
    if (!b) return undefined;
    const local = frameOf(b.rest.position, b.rest.rotation);
    const parent = b.parent ? of(b.parent) : undefined;
    const frame = parent ? compose(parent, local) : local;
    out.set(name, frame);
    return frame;
  };
  for (const b of inst.bones) of(b.name);
  return out;
}

export interface FaceRect {
  /** Outward unit normal in the part's frame. */
  readonly n: V3;
  /** Integer part-local cm bounds of the face (equal on the normal axis). */
  readonly min: V3;
  readonly max: V3;
  /** Part-local cm per corner; key is `${x}${y}${z}` box bits (1 = box max). */
  readonly corners: ReadonlyMap<string, V3>;
}

/** One face of a planned box in its part's local frame, on the centimeter lattice. */
export function faceRect(
  part: Pick<PlanPart, "name">,
  box: PlanBox,
  face: FaceName,
): FaceRect {
  const [axis, hi] = FACE_AXIS[face];
  const corners = new Map<string, V3>();
  for (let bits = 0; bits < 8; bits++) {
    const bit: Vec3 = [(bits >> 2) & 1, (bits >> 1) & 1, bits & 1];
    if (bit[axis] !== hi) continue;
    const cm = [0, 1, 2].map(
      (a) => ((bit[a] ? box.hi[a] : box.lo[a]) as number) * 100,
    );
    if (cm.some((x) => Math.abs(x - Math.round(x)) > 1e-6))
      throw new Error(`part '${part.name}' is not on the centimeter lattice`);
    corners.set(
      `${bit[0]}${bit[1]}${bit[2]}`,
      cm.map((x) => Math.round(x) || 0) as unknown as V3,
    );
  }
  const points = [...corners.values()];
  const bound = (pick: (...n: number[]) => number): V3 =>
    [0, 1, 2].map((a) =>
      pick(...points.map((p) => p[a] as number)),
    ) as unknown as V3;
  return {
    n: DIRECTION[face] as V3,
    min: bound(Math.min),
    max: bound(Math.max),
    corners,
  };
}

/** The layer lies on the face plane, faces the same way and overlaps it with positive area. */
export function intersects(
  layer: LayerMap & Pick<RegionalLayer, "width" | "height" | "stepCm">,
  face: Pick<FaceRect, "n" | "min" | "max">,
): boolean {
  const normal = cross(layer.u, layer.v);
  if (normal.some((x, i) => x !== face.n[i])) return false;
  if (dot(normal, face.min) !== dot(normal, layer.origin)) return false;
  const span = (axis: V3, size: number): boolean => {
    const at = (p: V3): number =>
      dot(axis, [
        p[0] - layer.origin[0],
        p[1] - layer.origin[1],
        p[2] - layer.origin[2],
      ]);
    const a = at(face.min);
    const b = at(face.max);
    return Math.max(a, b) > 0 && Math.min(a, b) < size;
  };
  return (
    span(layer.u, layer.width * layer.stepCm) &&
    span(layer.v, layer.height * layer.stepCm)
  );
}

export interface FaceLayer extends LayerMap {
  /** Index into the wire's layers. */
  readonly index: number;
}

export interface FaceMap {
  readonly instance: string;
  readonly part: string;
  readonly boxIndex: number;
  readonly face: FaceName;
  /** In authored order. */
  readonly layers: readonly FaceLayer[];
  readonly rect: FaceRect;
}

export type FaceResult =
  | { readonly ok: true; readonly faces: readonly FaceMap[] }
  | { readonly ok: false; readonly error: string };

function resolveInner(wire: DecodedWire, plan: RealizationPlan): FaceResult {
  const faces: FaceMap[] = [];
  const index = new Map(wire.layers.map((l, i) => [l.id, i]));
  const no = (error: string): FaceResult => ({
    ok: false,
    error: `authoring: ${error}`,
  });
  for (const b of wire.bindings) {
    const where = `${b.asset}/${b.part}#${b.box}.${b.face}`;
    // every instance of the asset carries the same authored appearance
    const instances = plan.instances.filter((i) => i.asset === b.asset);
    if (instances.length === 0)
      return no(
        `binding ${where} names asset '${b.asset}', which is not part of the realized target (${plan.instances.map((i) => i.asset).join(", ")})`,
      );
    const layers: FaceLayer[] = b.layers.map((m) => ({
      index: index.get(m.layer) as number,
      origin: m.origin,
      u: m.u,
      v: m.v,
    }));
    for (const inst of instances) {
      const part = inst.parts.find((p) => p.name === b.part);
      if (!part) return no(`asset '${b.asset}' has no part '${b.part}'`);
      const box = part.boxes[b.box];
      if (!box)
        return no(`binding ${where}: part '${b.part}' has no box ${b.box}`);
      const rect = faceRect(part, box, b.face);
      for (const m of layers) {
        const layer = wire.layers[m.index] as RegionalLayer;
        const mapped = { ...layer, origin: m.origin, u: m.u, v: m.v };
        if (!intersects(mapped, rect))
          return no(
            `binding ${where}: layer '${layer.id}' is not on the plane of that face or does not overlap it`,
          );
      }
      faces.push({
        instance: inst.name,
        part: part.name,
        boxIndex: b.box,
        face: b.face,
        layers,
        rect,
      });
    }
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
    return {
      ok: false,
      error: `authoring: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}
