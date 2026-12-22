// Renderer-owned localized appearance. The realize request's appearance extension is validated,
// resolved and packed before any native mutation; the built project only remembers it. Nothing is
// added to the native project (no textures, UVs or metadata): the offscreen renderer samples the
// packed region layers at each fragment's part-local point. State is disposed with its owner.

import {
  FACE_AXIS,
  FACE_NAMES,
  type FaceMap,
  resolveFaces,
} from "../authoring/faces";
import {
  type ListEntry,
  listEntry,
  maxFaceSpanCm,
  type Packed,
  packLayers,
  type RegionalLayer,
} from "../authoring/regional";
import type { V3 } from "../authoring/spatial";
import { validateWire } from "../authoring/wire";
import { layoutInstance } from "../realize/layout";
import type { RealizationPlan } from "../realize/plan";
import type { NativeCube } from "./native";
import type { Owned } from "./realizer";

export interface BoundFace {
  /** Face draw group (vertices `faceIndex * 4 ..+3`, indices `faceIndex * 6 ..+5`). */
  readonly faceIndex: number;
  /** Index into the packed lists. */
  readonly list: number;
  /** The face's integer part-local corner (cm); shader coordinates are relative to it. */
  readonly anchor: V3;
  /** Part-local cm per box corner bits. */
  readonly corners: ReadonlyMap<string, V3>;
}
interface Disposable {
  dispose(): void;
}
export interface PoolTextures {
  readonly cells: Disposable;
  readonly table: Disposable;
}
export interface DetailState {
  readonly packed: Packed;
  readonly faces: readonly FaceMap[];
  /** Packed list index of each face, same order as `faces`. */
  readonly listOf: readonly number[];
  /** `${instance}|${part}|${boxIndex}` -> bound faces. */
  readonly cubes: ReadonlyMap<string, readonly BoundFace[]>;
  /** Lazily created GPU textures by pool index (shared renderer, uploaded once). */
  readonly gpu: Map<number, PoolTextures>;
  readonly stats: {
    readonly layers: number;
    /** Cells stored for the authored regions (independent of face size and instance count). */
    readonly cells: number;
    readonly bytes: number;
    readonly faces: number;
    readonly lists: number;
    readonly pools: number;
    uploads: number;
  };
  disposed: boolean;
}

const live = new Set<DetailState>();

export type Prepared =
  | { readonly ok: true; readonly state: DetailState }
  | { readonly ok: false; readonly error: string };

/** Smallest dimension WebGL2 guarantees; used only when the context cannot be asked. */
const GUARANTEED_DIMENSION = 2048;
let gpuMax: number | null = null;
/** The actual largest texture dimension this host's graphics context accepts (cached). */
export function maxTextureDimension(): number {
  if (gpuMax !== null) return gpuMax;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") as {
      getParameter(p: number): unknown;
      MAX_TEXTURE_SIZE: number;
    } | null;
    gpuMax = gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0 : 0;
  } catch {
    gpuMax = 0;
  }
  gpuMax ||= GUARANTEED_DIMENSION;
  return gpuMax;
}

export const detailKey = (
  instance: string,
  part: string,
  index: number,
): string => `${instance}|${part}|${index}`;

/**
 * Validate, resolve and pack an appearance extension against the plan, before any native mutation:
 * wire structure and decoded sizes, cell tags, face bindings and the host's real texture dimension
 * are all checked first, so a refusal leaves everything untouched.
 */
export function prepareDetail(
  raw: unknown,
  plan: RealizationPlan,
  limits: { readonly maxDimension?: number } = {},
): Prepared {
  const v = validateWire(raw);
  if (!v.ok) return v;
  const r = resolveFaces(v.value, plan);
  if (!r.ok) return r;
  const lists: (readonly ListEntry[])[] = [];
  const byKey = new Map<string, number>();
  const listOf: number[] = [];
  for (const f of r.faces) {
    const layers = f.layers.map(
      (m) => v.value.layers[m.index] as RegionalLayer,
    );
    const span = Math.max(
      ...f.rect.max.map((x, a) => x - (f.rect.min[a] as number)),
    );
    const step = Math.min(...layers.map((l) => l.stepCm));
    if (span > maxFaceSpanCm(step))
      return {
        ok: false,
        error: `authoring: face ${f.part}#${f.boxIndex}.${f.face} spans ${span} cm, more than the ${maxFaceSpanCm(step)} cm over which ${step} cm cells can be sampled accurately`,
      };
    const entries = f.layers.map((m) => listEntry(m.index, m, f.rect.min));
    const key = entries
      .map((e) => `${e.layer}:${e.su}:${e.sv}:${e.axes}`)
      .join(",");
    let n = byKey.get(key);
    if (n === undefined) {
      n = lists.push(entries) - 1;
      byKey.set(key, n);
    }
    listOf.push(n);
  }
  const packed = packLayers(
    v.value.layers,
    lists,
    limits.maxDimension ?? maxTextureDimension(),
  );
  if (!packed.ok) return { ok: false, error: `authoring: ${packed.error}` };
  const cubes = new Map<string, BoundFace[]>();
  r.faces.forEach((f, i) => {
    const key = detailKey(f.instance, f.part, f.boxIndex);
    const list = cubes.get(key) ?? [];
    list.push({
      faceIndex: FACE_NAMES.indexOf(f.face),
      list: listOf[i] as number,
      anchor: f.rect.min,
      corners: f.rect.corners,
    });
    cubes.set(key, list);
  });
  const state: DetailState = {
    packed: packed.value,
    faces: r.faces,
    listOf,
    cubes,
    gpu: new Map(),
    stats: {
      layers: v.value.layers.length,
      cells: v.value.bytes / 4,
      bytes: v.value.bytes,
      faces: r.faces.length,
      lists: lists.length,
      pools: packed.value.pools.length,
      uploads: 0,
    },
    disposed: false,
  };
  live.add(state);
  return { ok: true, state };
}

interface Attr {
  count: number;
  getX(i: number): number;
  getY(i: number): number;
  getZ(i: number): number;
}
export interface CubeGeometry {
  attributes: { position?: Attr };
  index?: { count: number; getX(i: number): number } | null;
}

/**
 * Face-local part cm (from each face's anchor) for the 24 vertices of a native cube mesh (bound faces only). Verifies the actual
 * face order and index layout, so an unexpected host mesh is refused, never silently mis-sampled.
 */
export function restAttribute(
  geometry: CubeGeometry,
  name: string,
  faces: readonly BoundFace[],
): Float32Array {
  const pos = geometry.attributes.position;
  const index = geometry.index;
  if (pos?.count !== 24 || index?.count !== 36)
    throw new Error(
      `cube '${name}' has an unexpected mesh layout (${pos?.count ?? 0} vertices, ${index?.count ?? 0} indices)`,
    );
  for (let k = 0; k < 36; k++)
    if (Math.floor(index.getX(k) / 4) !== Math.floor(k / 6))
      throw new Error(`cube '${name}' has an unexpected face index layout`);
  const at = (v: number): number[] => [pos.getX(v), pos.getY(v), pos.getZ(v)];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < 24; v++) {
    const p = at(v);
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a] as number, p[a] as number);
      max[a] = Math.max(max[a] as number, p[a] as number);
    }
  }
  const out = new Float32Array(72);
  for (const f of faces) {
    const face = FACE_NAMES[f.faceIndex] as (typeof FACE_NAMES)[number];
    const [axis, hi] = FACE_AXIS[face];
    for (let v = f.faceIndex * 4; v < f.faceIndex * 4 + 4; v++) {
      const p = at(v);
      if (
        Math.abs((p[axis] as number) - ((hi ? max : min)[axis] as number)) >
        1e-4
      )
        throw new Error(
          `cube '${name}' face ${face} is not on its expected side; unexpected native mesh layout`,
        );
      const bits = p
        .map((x, a) =>
          Math.abs(x - (max[a] as number)) < Math.abs(x - (min[a] as number))
            ? 1
            : 0,
        )
        .join("");
      const rest = f.corners.get(bits);
      if (!rest)
        throw new Error(
          `face ${face} of '${name}' has no rest point for corner ${bits}`,
        );
      // subtract in exact arithmetic before narrowing to 32-bit floats
      out.set(
        rest.map((x, a) => x - (f.anchor[a] as number)),
        v * 3,
      );
    }
  }
  return out;
}

/** Attach prepared appearance to the built (selected) candidate after checking its bound meshes. */
export function attachDetail(owned: Owned, state: DetailState): void {
  for (const [instance, nat] of owned.instances) {
    layoutInstance(nat.plan).cubes.forEach((c, i) => {
      const faces = state.cubes.get(detailKey(instance, c.part, c.index));
      if (!faces) return;
      const cube = nat.cubes[i] as NativeCube;
      restAttribute(
        (cube.mesh as unknown as { geometry: CubeGeometry }).geometry,
        cube.name,
        faces,
      );
    });
  }
  owned.detail = state;
}

/** Release every cached GPU resource of one owner; idempotent. */
export function disposeDetail(state: DetailState | undefined): void {
  if (!state) return;
  for (const t of state.gpu.values()) {
    t.cells.dispose();
    t.table.dispose();
  }
  state.gpu.clear();
  state.disposed = true;
  live.delete(state);
}
/** Drop every uploaded texture (the renderer that uploaded them is gone); owners stay usable. */
export function releaseDetailTextures(): void {
  for (const s of live) {
    for (const t of s.gpu.values()) {
      t.cells.dispose();
      t.table.dispose();
    }
    s.gpu.clear();
  }
}
export function disposeAllDetail(): void {
  for (const s of [...live]) disposeDetail(s);
}
export const liveDetailCount = (): number => live.size;
