// Surface-detail integration (M0007 candidate B): prepared appearance patches decorate the owned
// native cubes with opaque generated face textures and UVs, and feed the offscreen renderer a
// cached data texture sampled before lighting. Geometry, partitions and depth are untouched.

import type { FaceName } from "../authoring/appearance";
import { type FaceMap, resolveFaces } from "../authoring/faces";
import {
  type DecodedPatch,
  type DecodedWire,
  validateWire,
} from "../authoring/wire";
import { layoutInstance } from "../realize/layout";
import type { RealizationPlan } from "../realize/plan";
import { type HostApi, hostApi, type NativeCube } from "./native";
import { type Owned, textureLoaded } from "./realizer";

export interface DetailFace {
  /** Cube face group (material index) 0..5. */
  readonly faceIndex: number;
  readonly face: FaceName;
  readonly patch: string;
  /** Patch fraction (s, t) per face vertex, in vertex order within the group. */
  readonly uv: readonly (readonly [number, number])[];
}
interface Disposable {
  dispose(): void;
}
export interface DetailState {
  readonly wire: DecodedWire;
  readonly faces: readonly FaceMap[];
  /** `${instance}|${part}|${boxIndex}` -> bound faces. */
  readonly cubes: Map<string, DetailFace[]>;
  /** Lazily created GPU data textures by patch id (shared renderer, uploaded once). */
  readonly gpu: Map<string, Disposable>;
  readonly stats: {
    prepared: number;
    uploads: number;
    nativeTextures: number;
    faces: number;
  };
  disposed: boolean;
}

const live = new Set<DetailState>();
/** Order of the six face groups of a native cube mesh (verified against the host geometry). */
export const FACE_ORDER: readonly FaceName[] = [
  "east",
  "west",
  "up",
  "down",
  "south",
  "north",
];
const FACE_AXIS: Readonly<Record<FaceName, readonly [number, number]>> = {
  east: [0, 1],
  west: [0, 0],
  up: [1, 1],
  down: [1, 0],
  south: [2, 1],
  north: [2, 0],
};

export type Prepared =
  | { readonly ok: true; readonly state: DetailState }
  | { readonly ok: false; readonly error: string };

/** Native staging (canvas pixels for every distinct patch x base-material texture) the host will allocate. */
export const MAX_NATIVE_STAGING_BYTES = 192 * 1024 * 1024;
let gpuMax: number | null = null;
/** The actual largest texture dimension this host's graphics context accepts (cached; 0 = unknown). */
export function maxTextureDimension(): number {
  if (gpuMax !== null) return gpuMax;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as {
      getParameter(p: number): unknown;
      MAX_TEXTURE_SIZE: number;
    } | null;
    gpuMax = gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0 : 0;
  } catch {
    gpuMax = 0;
  }
  return gpuMax;
}

/**
 * Validate and resolve an appearance extension against the plan, before any native mutation:
 * wire structure and decoded sizes, alpha values, the host's real texture dimension and the
 * aggregate native staging budget are all checked first, so a refusal leaves everything untouched.
 */
export function prepareDetail(
  raw: unknown,
  plan: RealizationPlan,
  limits: { readonly maxDimension?: number } = {},
): Prepared {
  const v = validateWire(raw);
  if (!v.ok) return v;
  const maxDim = limits.maxDimension ?? maxTextureDimension();
  if (maxDim > 0)
    for (const p of v.value.patches)
      if (p.width > maxDim || p.height > maxDim)
        return {
          ok: false,
          error: `authoring: patch '${p.id}' is ${p.width}x${p.height} but this host's graphics context accepts at most ${maxDim} per side`,
        };
  const r = resolveFaces(v.value, plan);
  if (!r.ok) return r;
  const area = new Map(
    v.value.patches.map((p) => [p.id, p.width * p.height * 4]),
  );
  const textures = new Map<string, number>();
  for (const f of r.faces)
    textures.set(`${f.patch}|${f.material}`, area.get(f.patch) ?? 0);
  let staging = 0;
  for (const b of textures.values()) staging += b * 2; // canvas pixels plus the encoded image
  if (staging > MAX_NATIVE_STAGING_BYTES)
    return {
      ok: false,
      error: `authoring: native texture staging would need ${staging} bytes (limit ${MAX_NATIVE_STAGING_BYTES})`,
    };
  const state: DetailState = {
    wire: v.value,
    faces: r.faces,
    cubes: new Map(),
    gpu: new Map(),
    stats: {
      prepared: 1,
      uploads: 0,
      nativeTextures: 0,
      faces: r.faces.length,
    },
    disposed: false,
  };
  live.add(state);
  return { ok: true, state };
}

const mesh = (
  cube: NativeCube,
): {
  geometry: {
    attributes: Record<
      string,
      {
        count: number;
        getX(i: number): number;
        getY(i: number): number;
        getZ(i: number): number;
        setXY?: unknown;
      }
    >;
  };
} => cube.mesh as never;

/** Which of the six face groups lies on the requested side of a cube, found from the actual vertices. */
function faceGroup(
  cube: NativeCube,
  face: FaceName,
): { index: number; corners: string[] } {
  const pos = mesh(cube).geometry.attributes.position;
  if (pos?.count !== 24)
    throw new Error(
      `cube '${cube.name}' has an unexpected mesh layout (${pos?.count ?? 0} vertices)`,
    );
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const at = (v: number): number[] => [pos.getX(v), pos.getY(v), pos.getZ(v)];
  for (let v = 0; v < 24; v++) {
    const p = at(v);
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a] as number, p[a] as number);
      max[a] = Math.max(max[a] as number, p[a] as number);
    }
  }
  const index = FACE_ORDER.indexOf(face);
  const [axis, hi] = FACE_AXIS[face];
  const corners: string[] = [];
  for (let k = 0; k < 4; k++) {
    const p = at(index * 4 + k);
    if (
      Math.abs((p[axis] as number) - ((hi ? max : min)[axis] as number)) > 1e-4
    )
      throw new Error(
        `cube '${cube.name}' face ${face} is not on its expected side; unexpected native mesh layout`,
      );
    corners.push(
      [0, 1, 2]
        .map((a) =>
          Math.abs((p[a] as number) - (max[a] as number)) <
          Math.abs((p[a] as number) - (min[a] as number))
            ? 1
            : 0,
        )
        .join(""),
    );
  }
  return { index, corners };
}

function patchImage(
  p: DecodedPatch,
  base: readonly [number, number, number],
): string {
  const c = document.createElement("canvas");
  c.width = p.width;
  c.height = p.height;
  const ctx = c.getContext("2d") as CanvasRenderingContext2D;
  const img = ctx.createImageData(p.width, p.height);
  for (let y = 0; y < p.height; y++) {
    const j = p.height - 1 - y; // image rows run top to bottom, patch rows bottom to top
    for (let x = 0; x < p.width; x++) {
      const s = (j * p.width + x) * 4;
      const d = (y * p.width + x) * 4;
      const own = (p.rgba[s + 3] as number) > 0;
      img.data[d] = own ? (p.rgba[s] as number) : base[0];
      img.data[d + 1] = own ? (p.rgba[s + 1] as number) : base[1];
      img.data[d + 2] = own ? (p.rgba[s + 2] as number) : base[2];
      img.data[d + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

/** Pick the face rotation/orientation whose actual mesh UVs reproduce the corner mapping exactly. */
function solveUv(
  cube: NativeCube,
  face: FaceName,
  index: number,
  desired: readonly (readonly [number, number])[],
  tw: number,
  th: number,
): void {
  const f = cube.faces[face] as unknown as { uv: number[]; rotation: number };
  const xs = desired.map((d) => d[0] * tw);
  const ys = desired.map((d) => (1 - d[1]) * th);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const ctl = (
    cube as unknown as { preview_controller: { updateUV(c: unknown): void } }
  ).preview_controller;
  const uv = mesh(cube).geometry.attributes.uv;
  if (!uv) throw new Error(`cube '${cube.name}' has no uv attribute`);
  for (const rot of [0, 90, 180, 270])
    for (const fx of [0, 1])
      for (const fy of [0, 1]) {
        f.uv = [fx ? x1 : x0, fy ? y1 : y0, fx ? x0 : x1, fy ? y0 : y1];
        f.rotation = rot;
        ctl.updateUV(cube);
        let ok = true;
        for (let k = 0; k < 4 && ok; k++)
          ok =
            Math.abs(
              uv.getX(index * 4 + k) -
                (desired[k] as readonly [number, number])[0],
            ) < 1e-4 &&
            Math.abs(
              uv.getY(index * 4 + k) -
                (desired[k] as readonly [number, number])[1],
            ) < 1e-4;
        if (ok) return;
      }
  throw new Error(
    `no UV orientation reproduces the corner mapping of ${face} on '${cube.name}' (wanted ${JSON.stringify(desired)}, mesh has ${JSON.stringify([0, 1, 2, 3].map((k) => [uv.getX(index * 4 + k), uv.getY(index * 4 + k)]))}, texture ${tw}x${th})`,
  );
}

/** Decorate the (settled) candidate: one opaque texture per (patch, base material) and exact face UVs. */
export async function applyDetail(
  owned: Owned,
  state: DetailState,
  stage: (name: string) => void,
): Promise<void> {
  const H: HostApi = hostApi();
  const colors = new Map(owned.plan.materials.map((m) => [m.id, m.color]));
  const patches = new Map(state.wire.patches.map((p) => [p.id, p]));
  const made = new Map<string, string>();
  const sizes = new Map<string, readonly [number, number]>();
  const resolved: {
    cube: NativeCube;
    fm: FaceMap;
    group: ReturnType<typeof faceGroup>;
    key: string;
  }[] = [];
  for (const fm of state.faces) {
    const nat = owned.instances.get(fm.instance);
    if (!nat) throw new Error(`no native instance '${fm.instance}'`);
    const lay = layoutInstance(nat.plan);
    const i = lay.cubes.findIndex(
      (c) => c.part === fm.part && c.index === fm.boxIndex,
    );
    const cube = nat.cubes[i];
    if (!cube) throw new Error(`no native cube for ${fm.part}#${fm.boxIndex}`);
    resolved.push({
      cube,
      fm,
      group: faceGroup(cube, fm.face),
      key: `${fm.instance}|${fm.part}|${fm.boxIndex}`,
    });
  }
  // Textures first (one per patch and base material), so a failure leaves nothing half-assigned.
  for (const { fm } of resolved) {
    const tk = `${fm.patch}:${fm.material}`;
    if (made.has(tk)) continue;
    const hex = (colors.get(fm.material) ?? "#FF00FF").replace("#", "");
    const base: [number, number, number] = [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
    const url = patchImage(patches.get(fm.patch) as DecodedPatch, base);
    const tex = new H.Texture({ name: `detail:${tk}` })
      .fromDataURL(url)
      .add(false);
    await textureLoaded(tex, tk);
    // Per-texture UV space = the texture's own pixels (Blockbench scales uv by texture aspect otherwise).
    const sized = tex as unknown as {
      width: number;
      height: number;
      uv_width: number;
      uv_height: number;
    };
    sized.uv_width = sized.width;
    sized.uv_height = sized.height;
    sizes.set(tk, [sized.width, sized.height]);
    owned.textures.set(`detail:${tk}`, tex);
    made.set(tk, tex.uuid);
    state.stats.nativeTextures++;
    stage(`detail-texture:${state.stats.nativeTextures}`);
  }
  for (const { cube, fm, group, key } of resolved) {
    const desired = group.corners.map((c) => {
      const st = fm.corners.get(c);
      if (!st)
        throw new Error(
          `face ${fm.face} of '${cube.name}' has no mapping for corner ${c}`,
        );
      return st;
    });
    const tk = `${fm.patch}:${fm.material}`;
    const face = cube.faces[fm.face];
    const uuid = made.get(tk);
    const size = sizes.get(tk);
    if (!face || uuid === undefined || !size)
      throw new Error(
        `face ${fm.face} of '${cube.name}' has no prepared texture`,
      );
    face.texture = uuid;
    const [tw, th] = size;
    solveUv(cube, fm.face, group.index, desired, tw, th);
    const list = state.cubes.get(key) ?? [];
    list.push({
      faceIndex: group.index,
      face: fm.face,
      patch: fm.patch,
      uv: desired,
    });
    state.cubes.set(key, list);
  }
  (globalThis as { Canvas?: { updateAll?: () => void } }).Canvas?.updateAll?.();
  stage("detail");
}

export function detailKey(
  instance: string,
  part: string,
  index: number,
): string {
  return `${instance}|${part}|${index}`;
}

/** Release every cached GPU resource of one owner; idempotent. */
export function disposeDetail(state: DetailState | undefined): void {
  if (!state) return;
  for (const t of state.gpu.values()) t.dispose();
  state.gpu.clear();
  state.disposed = true;
  live.delete(state);
}
export function disposeAllDetail(): void {
  for (const s of [...live]) disposeDetail(s);
}
export const liveDetailCount = (): number => live.size;
