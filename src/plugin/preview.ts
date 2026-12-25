// Deterministic offscreen color preview of an owned, realized native project. All camera,
// rasterization, readback, PNG encoding and contact-sheet composition happen here, inside the
// editor renderer process, with a private WebGLRenderer and render target: the visible viewport,
// its camera, selection, grid and visibility are never read or written, and no editor helper
// (anchors, IK controllers, outlines, gizmos, background) can enter the image because the clean
// render scene is built only from the owned cube meshes' geometry and evaluated world matrices.
//
// Pure math (camera basis, lattice framing, lighting convention, sheet layout) lives in
// ../preview and is unit tested without the editor.

import type { ResolvedProduction } from "../domain";
import { imageFits } from "../domain/budget";
import {
  IDENTITY,
  isIdentity,
  type Mat3,
  mulMat,
  mulVec,
} from "../domain/math";
import { MAX_BUFFER_BYTES } from "../domain/representation";
import {
  type CameraBasis,
  cameraBasis,
  cropBounds,
  depthExtent,
  type Vec3,
} from "../preview/camera";
import {
  IDENTITY_ROT,
  type LightInput,
  lightInWorld,
  type Rot3,
  type WorldLight,
} from "../preview/lighting";
import { orientMatrix4 } from "../preview/orientation";
import { depthPrecision } from "../preview/production";
import {
  composeSheet,
  layoutSheet,
  type Rgba,
  type SheetLayout,
} from "../preview/sheet";
import { layoutInstance } from "../realize/layout";
import {
  type BoundFace,
  type CubeGeometry,
  type DetailState,
  detailKey,
  disposeAllDetail,
  type PoolTextures,
  releaseDetailTextures,
  restAttribute,
} from "./detail";
import { hostApi } from "./native";
import { HOST_SCALE, type InstanceNatives, type Owned } from "./realizer";

// ---- minimal typing of the host THREE (r129) pieces used here ------------------------------------

interface Mat4 {
  elements: number[];
}
interface BufferAttr {
  count: number;
  getX(i: number): number;
  getY(i: number): number;
  getZ(i: number): number;
}
interface Geometry {
  attributes: { position?: BufferAttr };
  index?: unknown;
  groups?: { start: number; count: number; materialIndex: number }[];
}
interface Obj3 {
  matrixWorld: Mat4;
  updateWorldMatrix(parents: boolean, children: boolean): void;
  geometry?: Geometry;
}
interface ThreeNs {
  Scene: new () => { add(o: unknown): void };
  Mesh: new (
    g: unknown,
    m: unknown,
  ) => {
    matrixAutoUpdate: boolean;
    matrix: { elements: number[] };
    matrixWorldNeedsUpdate: boolean;
    frustumCulled: boolean;
    renderOrder: number;
  };
  ShaderMaterial: new (
    p: Record<string, unknown>,
  ) => {
    uniforms: Record<string, { value: unknown }>;
    dispose(): void;
  };
  Vector3: new (
    x?: number,
    y?: number,
    z?: number,
  ) => { x: number; y: number; z: number };
  Vector4: new (x?: number, y?: number, z?: number, w?: number) => unknown;
  Vector2: new (x?: number, y?: number) => unknown;
  Matrix4: new () => { makeBasis(x: unknown, y: unknown, z: unknown): unknown };
  OrthographicCamera: new (
    l: number,
    r: number,
    t: number,
    b: number,
    n: number,
    f: number,
  ) => {
    position: { set(x: number, y: number, z: number): void };
    quaternion: { setFromRotationMatrix(m: unknown): void };
    updateMatrixWorld(force?: boolean): void;
    updateProjectionMatrix(): void;
  };
  BufferGeometry: new () => {
    attributes: Record<string, unknown>;
    groups: unknown[];
    setAttribute(n: string, a: unknown): void;
    setIndex(i: unknown): void;
    setDrawRange(start: number, count: number): void;
    dispose(): void;
  };
  BufferAttribute: new (a: Float32Array, n: number) => unknown;
  DataTexture: new (
    d: Uint8Array | Float32Array,
    w: number,
    h: number,
    f: number,
    t: number,
  ) => {
    minFilter: number;
    magFilter: number;
    generateMipmaps: boolean;
    flipY: boolean;
    needsUpdate: boolean;
    onUpdate: (() => void) | null;
    dispose(): void;
  };
  WebGLRenderer: new (p: Record<string, unknown>) => Renderer;
  WebGLRenderTarget: new (
    w: number,
    h: number,
    o?: Record<string, unknown>,
  ) => RenderTarget;
  NoBlending: number;
  DoubleSide: number;
  NearestFilter: number;
  RGBAFormat: number;
  UnsignedByteType: number;
  FloatType: number;
  LinearEncoding: number;
}
interface RenderTarget {
  dispose(): void;
}
interface Renderer {
  capabilities: { maxTextureSize: number };
  getContext(): WebGLRenderingContext;
  setPixelRatio(r: number): void;
  setSize(w: number, h: number, updateStyle?: boolean): void;
  setClearColor(c: number, a: number): void;
  setRenderTarget(t: RenderTarget | null): void;
  render(s: unknown, c: unknown): void;
  readRenderTargetPixels(
    t: RenderTarget,
    x: number,
    y: number,
    w: number,
    h: number,
    buf: Uint8Array,
  ): void;
  dispose(): void;
  forceContextLoss(): void;
  outputEncoding: number;
  autoClear: boolean;
}

const three = (): ThreeNs => hostApi().THREE as unknown as ThreeNs;

// ---- shared renderer, disposed on plugin unload --------------------------------------------------

let shared: Renderer | null = null;
function renderer(): Renderer {
  // A context lost since the last request is dead for good: build a new renderer.
  if (shared?.getContext().isContextLost()) dropRenderer();
  if (shared) return shared;
  const T = three();
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const r = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: "default",
  });
  r.setPixelRatio(1);
  r.autoClear = true;
  r.outputEncoding = T.LinearEncoding;
  shared = r;
  return r;
}

/** Release the private renderer (plugin unload/reload). Native shared geometry/textures are untouched. */
export function disposePreviewRenderer(): void {
  if (!shared) return;
  disposeAllDetail();
  dropRenderer();
}

/** Discard the renderer and every GPU resource made with it; owners keep their appearance data. */
function dropRenderer(): void {
  releaseDetailTextures();
  try {
    shared?.dispose();
    shared?.forceContextLoss();
  } catch {}
  shared = null;
}

/**
 * The host can lose a graphics context at any time (driver reset, GPU process restart). Its queries
 * then answer null and its draws do nothing, so a lost context is reported as itself, before any
 * limit is read from it and before any pixels read from it are returned.
 */
function requireContext(r: Renderer): void {
  if (!r.getContext().isContextLost()) return;
  dropRenderer();
  throw new PreviewError(
    "preview.context-lost",
    "the graphics context of the preview renderer was lost (for example by a graphics driver reset); no image was produced. Repeat the request to render with a new context",
  );
}

/** Whether a private renderer currently exists (for lifecycle checks). */
export const previewRendererActive = (): boolean => shared !== null;

// ---- shader implementing ../preview/lighting.ts ---------------------------------------------------

const VERTEX = `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
/** Detail variant: the same world position plus the face-local part point (cm) of the vertex. */
const DETAIL_VERTEX = `
attribute vec3 rest;
varying vec3 vWorld;
varying highp vec3 vRest;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vRest = rest;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
/**
 * The ordered fold of ../authoring/regional.ts (sampleLayers) over the face's layer list. Table
 * texels per layer: (width, height, step), (cell start x, y); then list entries
 * (layer, anchor U, anchor V, axis codes). Cell addressing is integer: only the face-local point
 * is a float.
 */
const DETAIL_FUNCTIONS = `
uniform highp sampler2D cellData;
uniform highp sampler2D tableData;
uniform highp int listStart;
uniform highp int listCount;
highp vec4 tableTexel(highp int i) {
  highp int w = textureSize(tableData, 0).x;
  return texelFetch(tableData, ivec2(i % w, i / w), 0);
}
// signed axis codes: +x, -x, +y, -y, +z, -z = 0..5
highp float along(highp int code) {
  highp float x = vRest[code / 2];
  return code % 2 == 0 ? x : -x;
}
vec3 layered(vec3 base) {
  vec3 c = floor(base * 255.0 + 0.5);
  bool wrote = false;
  highp int cellsWide = textureSize(cellData, 0).x;
  for (highp int n = 0; n < listCount; n++) {
    highp vec4 e = tableTexel(listStart + n);
    highp int at = int(e.x) * 2;
    highp vec4 shape = tableTexel(at);
    highp vec4 first = tableTexel(at + 1);
    highp int size = int(shape.z);
    highp int code = int(e.w);
    // integer origins and steps: floor((s + x) / size) == floor((s + floor(x)) / size)
    highp int iu = int(e.y) + int(floor(along(code % 6)));
    highp int iv = int(e.z) + int(floor(along(code / 6)));
    if (iu < 0 || iv < 0 || iu >= int(shape.x) * size || iv >= int(shape.y) * size) continue;
    highp int index = int(first.x) + (iv / size) * int(shape.x) + iu / size;
    ivec2 cell = ivec2(index % cellsWide, int(first.y) + index / cellsWide);
    vec4 t = floor(texelFetch(cellData, cell, 0) * 255.0 + 0.5);
    if (t.a > 191.0) c = t.rgb;
    else if (t.a > 95.0) c = min(c + t.r, vec3(255.0));
    else if (t.a > 31.0) c = max(c - t.r, vec3(0.0));
    else continue;
    wrote = true;
  }
  return wrote ? c / 255.0 : base;
}`;
/** Fragment shader specialized to the profile's light count (no fixed semantic maximum). */
const fragmentShader = (lightCount: number, detail = false): string => `
precision highp float;
varying vec3 vWorld;
uniform vec3 baseSrgb;
uniform float flatColor;
uniform float ambient;
${lightCount > 0 ? `uniform vec4 lights[${lightCount}];` : ""}
uniform vec3 toCamera;
${detail ? `varying highp vec3 vRest;${DETAIL_FUNCTIONS}` : ""}
vec3 toLinear(vec3 c) {
  return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
}
vec3 toSrgb(vec3 c) {
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
}
void main() {
  vec3 base = baseSrgb;
${detail ? "  base = layered(baseSrgb);" : ""}
  vec3 col = base;
  if (flatColor < 0.5) {
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(n, toCamera) < 0.0) n = -n;
    float f = ambient;
${lightCount > 0 ? `    for (int i = 0; i < ${lightCount}; i++) f += lights[i].w * max(0.0, dot(n, lights[i].xyz));` : ""}
    col = toSrgb(clamp(toLinear(base) * f, 0.0, 1.0));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * Depth fragment shader: physical depth d = dot(vWorld / HOST_SCALE - O, C) in highp, quantized as
 * q = floor(((d - dMin) / (dMax - dMin)) * 65535 + 0.5) into R (high byte) and G (low byte). The
 * output is raw data (no lighting, color space or blending). A covered fragment whose q is outside
 * 0..65535 writes the distinguishable flag B = 1 instead; the caller diagnoses it on readback.
 */
const DEPTH_FRAGMENT = `
precision highp float;
varying vec3 vWorld;
uniform vec3 toCamera;
uniform vec3 origin;
uniform vec2 range;
uniform float tol;
void main() {
  float d = dot(vWorld / ${HOST_SCALE.toFixed(1)} - origin, toCamera);
  // Physical range test first (mirrors depthSample): 4.00001 in [-4, 4] must not round into 65535.
  if (!(d >= range.x - tol && d <= range.y + tol)) {
    gl_FragColor = vec4(0.0, 0.0, 1.0, 1.0);
    return;
  }
  float q = clamp(floor(((d - range.x) / (range.y - range.x)) * 65535.0 + 0.5), 0.0, 65535.0);
  float hi = floor(q / 256.0);
  float lo = q - hi * 256.0;
  gl_FragColor = vec4(hi / 255.0, lo / 255.0, 0.0, 1.0);
}`;

/** Identity fragment shader: the owner's 24-bit number as raw bytes. */
const IDENTITY_FRAGMENT = `
precision highp float;
uniform vec3 code;
void main() {
  gl_FragColor = vec4(code, 1.0);
}`;

// ---- scene gathering -----------------------------------------------------------------------------

export interface SceneCube {
  readonly instance: string;
  /** Authored render partition id (`layer` or `layer/sublayer`) of the instance. */
  readonly partition: string;
  readonly mesh: Obj3;
  readonly color: readonly [number, number, number];
  /** Material identity of the cuboid. */
  readonly material: string;
  /** World-space corners (physical units) of the native vertex buffer. */
  readonly corners: readonly Vec3[];
  /** Owning component path of the cuboid. */
  readonly component: string;
  /**
   * The same corners from the planned box under the evaluated native transform, free of the
   * vertex buffer's single precision (spatial outputs need exact boundaries). Falls back to
   * `corners` when the native vertices are not the planned box.
   */
  readonly exactCorners: readonly Vec3[];
  /** Prepared appearance detail for some faces of this cube (authoring extension). */
  readonly detail?: readonly BoundFace[];
  readonly detailState?: DetailState;
}

const hex = (c: string): [number, number, number] => [
  Number.parseInt(c.slice(1, 3), 16),
  Number.parseInt(c.slice(3, 5), 16),
  Number.parseInt(c.slice(5, 7), 16),
];

function applyMatrix(m: Mat4, x: number, y: number, z: number): Vec3 {
  const e = m.elements;
  const g = (i: number): number => e[i] as number;
  return [
    (g(0) * x + g(4) * y + g(8) * z + g(12)) / HOST_SCALE,
    (g(1) * x + g(5) * y + g(9) * z + g(13)) / HOST_SCALE,
    (g(2) * x + g(6) * y + g(10) * z + g(14)) / HOST_SCALE,
  ];
}

/** Evaluated native cube meshes of the owned project with authored colors and world corners. */
export function gatherScene(owned: Owned): SceneCube[] {
  const colors = new Map(owned.plan.materials.map((m) => [m.id, hex(m.color)]));
  const out: SceneCube[] = [];
  for (const inst of owned.plan.instances) {
    const nat = owned.instances.get(inst.name) as InstanceNatives;
    const lay = layoutInstance(inst);
    lay.cubes.forEach((c, i) => {
      const cube = nat.cubes[i];
      const mesh = cube?.mesh as unknown as Obj3 | undefined;
      const pos = mesh?.geometry?.attributes.position;
      if (!mesh || !pos) return;
      // Evaluated world transform: refresh this mesh and its ancestors from their local state.
      mesh.updateWorldMatrix(true, false);
      let min: [number, number, number] = [Infinity, Infinity, Infinity];
      let max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (let v = 0; v < pos.count; v++) {
        const p = [pos.getX(v), pos.getY(v), pos.getZ(v)] as const;
        min = [
          Math.min(min[0], p[0]),
          Math.min(min[1], p[1]),
          Math.min(min[2], p[2]),
        ];
        max = [
          Math.max(max[0], p[0]),
          Math.max(max[1], p[1]),
          Math.max(max[2], p[2]),
        ];
      }
      const corners: Vec3[] = [];
      for (const x of [min[0], max[0]])
        for (const y of [min[1], max[1]])
          for (const z of [min[2], max[2]])
            corners.push(applyMatrix(mesh.matrixWorld, x, y, z));
      const lo: Vec3 = [0, 1, 2].map(
        (a) => ((c.from[a] as number) - (c.origin[a] as number)) * HOST_SCALE,
      ) as unknown as Vec3;
      const hi: Vec3 = [0, 1, 2].map(
        (a) => ((c.to[a] as number) - (c.origin[a] as number)) * HOST_SCALE,
      ) as unknown as Vec3;
      // a few single-precision ulps of the largest local coordinate
      const slack =
        1e-6 * Math.max(1, ...lo.map(Math.abs), ...hi.map(Math.abs));
      const planned = [0, 1, 2].every(
        (a) =>
          Math.abs((lo[a] as number) - (min[a] as number)) <= slack &&
          Math.abs((hi[a] as number) - (max[a] as number)) <= slack,
      );
      const exactCorners: Vec3[] = [];
      if (planned)
        for (const x of [lo[0], hi[0]])
          for (const y of [lo[1], hi[1]])
            for (const z of [lo[2], hi[2]])
              exactCorners.push(applyMatrix(mesh.matrixWorld, x, y, z));
      const faces = owned.detail?.cubes.get(
        detailKey(inst.name, c.part, c.index),
      );
      out.push({
        instance: inst.name,
        partition: c.partition,
        mesh,
        color: colors.get(c.material) ?? [255, 0, 255],
        material: c.material,
        corners,
        component: c.component,
        exactCorners: planned ? exactCorners : corners,
        ...(faces && owned.detail
          ? { detail: faces, detailState: owned.detail }
          : {}),
      });
    });
  }
  return out;
}

/** Evaluated root-bone orientation of an instance (placement and pose included), row-major, scale removed. */
export function rootRotation(nat: InstanceNatives): Rot3 {
  const rootBone = nat.plan.bones.find((b) => b.parent === null);
  const g = rootBone ? nat.bones.get(rootBone.name) : undefined;
  const mesh = g?.mesh as unknown as Obj3 | undefined;
  if (!mesh) return IDENTITY_ROT;
  mesh.updateWorldMatrix(true, false);
  const e = mesh.matrixWorld.elements;
  const col = (c: number): Vec3 => {
    const v: Vec3 = [
      e[c * 4] as number,
      e[c * 4 + 1] as number,
      e[c * 4 + 2] as number,
    ];
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const x = col(0);
  const y = col(1);
  const z = col(2);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}

/** Copies of the gathered cubes under one whole-target rotation; the native meshes are untouched. */
function orientScene(
  scene: readonly SceneCube[],
  s: Mat3,
): readonly SceneCube[] {
  return scene.map((c) => ({
    ...c,
    mesh: {
      geometry: c.mesh.geometry,
      matrixWorld: {
        elements: orientMatrix4(s, c.mesh.matrixWorld.elements),
      },
    } as unknown as Obj3,
    corners: c.corners.map((p) => mulVec(s, p)),
    exactCorners: c.exactCorners.map((p) => mulVec(s, p)),
  }));
}

// ---- rendering ------------------------------------------------------------------------------------

export interface Lighting {
  readonly ambient: number;
  readonly space: "world" | "asset" | "camera";
  readonly lights: readonly LightInput[];
  readonly unlit: boolean;
}
export const FLAT_LIGHTING: Lighting = {
  ambient: 1,
  space: "world",
  lights: [],
  unlit: true,
};

export function lightingOf(p: ResolvedProduction): Lighting {
  return {
    ambient: p.ambient,
    space: p.lightingSpace,
    lights: p.lights.map((l) => ({
      direction: l.unitDirection,
      intensity: l.intensity,
    })),
    unlit: p.unlit,
  };
}

export interface ViewRender {
  readonly width: number;
  readonly height: number;
  readonly offset: readonly [number, number];
  /** Straight RGBA8, top row first. */
  readonly rgba: Uint8ClampedArray;
  readonly covered: number;
  /** Production only: straight RGBA8 depth samples (R high byte, G low byte, A 255 when covered). */
  readonly depthRgba?: Uint8ClampedArray;
  /** Covered pixels whose nearest visible depth is outside the profile range. */
  readonly depthOutOfRange?: number;
  /** Covered pixels of the depth pass (equals `covered`: one rasterization lattice). */
  readonly depthCovered?: number;
  /** Production only: visible component identity (R high, G middle, B low byte, A 255). */
  readonly identityRgba?: Uint8ClampedArray;
  /** Production only: visible recolorable material, same encoding (0: do not tint). */
  readonly recolorRgba?: Uint8ClampedArray;
}

/** Depth channel request: the profile's common range [min, max] in physical units. */
export interface DepthSpec {
  readonly min: number;
  readonly max: number;
}

export class PreviewError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PreviewError";
  }
}

export interface ViewJob {
  readonly azimuth: number;
  readonly elevation: number;
}

/** Nearest-filtered cell and layer-table textures of one pool (uploaded once per owner, shared by every view). */
function poolTextures(state: DetailState, index: number): PoolTextures {
  const have = state.gpu.get(index);
  if (have) return have;
  const T = three();
  const pool = state.packed.pools[index];
  if (!pool)
    throw new PreviewError(
      "preview.detail-missing",
      `appearance pool ${index} is not part of this project`,
    );
  const limit = renderer().capabilities.maxTextureSize;
  const side = Math.max(
    pool.cellsWidth,
    pool.cellsHeight,
    pool.tableWidth,
    pool.tableHeight,
  );
  if (side > limit)
    throw new PreviewError(
      "preview.too-large",
      `the appearance needs a ${side} texel texture side, above the renderer's limit of ${limit}`,
    );
  const make = (
    data: Uint8Array | Float32Array,
    width: number,
    height: number,
    type: number,
  ) => {
    const t = new T.DataTexture(data, width, height, T.RGBAFormat, type);
    t.minFilter = T.NearestFilter;
    t.magFilter = T.NearestFilter;
    t.generateMipmaps = false;
    t.flipY = false;
    t.needsUpdate = true;
    t.onUpdate = () => {
      state.stats.uploads++;
    };
    return t;
  };
  const cells = make(
    pool.cells,
    pool.cellsWidth,
    pool.cellsHeight,
    T.UnsignedByteType,
  );
  let table: ReturnType<typeof make>;
  try {
    table = make(pool.table, pool.tableWidth, pool.tableHeight, T.FloatType);
  } catch (e) {
    cells.dispose();
    throw e;
  }
  const made = { cells, table };
  state.gpu.set(index, made);
  return made;
}

/**
 * Render one view of the gathered scene on the common lattice: origin O = (0,0,0) of the asset or
 * composition, `pixelsPerUnit` shared by every view, integer crop bounds from the projected
 * geometry. Temporary resources (target, materials, scene) are disposed in `finally`.
 */
export function renderView(
  owned: Owned,
  evaluated: readonly SceneCube[],
  job: ViewJob,
  pixelsPerUnit: number,
  lighting: Lighting,
  padding: number,
  maxImageBytes = MAX_BUFFER_BYTES,
  depthSpec?: DepthSpec,
  /** Whole-target rotation about the scene origin, applied to detached copies only. */
  orientation: Mat3 = IDENTITY,
  /** Identity (1 .. 2^24-1) of a cube's owner; requests the identity pass. */
  identityOf?: (cube: SceneCube) => number,
  /** Recolor identity of a cube (0: not tintable, still occludes); requests that pass. */
  recolorOf?: (cube: SceneCube) => number,
): ViewRender {
  const T = three();
  const turned = !isIdentity(orientation, 0);
  const scene = turned ? orientScene(evaluated, orientation) : evaluated;
  const origin: Vec3 = [0, 0, 0];
  const basis: CameraBasis = cameraBasis(job.azimuth, job.elevation);
  const corners = scene.flatMap((c) => c.corners);
  const crop = cropBounds(corners, origin, basis, pixelsPerUnit, padding);
  if (!crop)
    throw new PreviewError(
      "preview.no-geometry",
      "the realized project has no renderable geometry to preview (empty or degenerate extent in this view)",
    );
  const r = renderer();
  const limit = r.capabilities.maxTextureSize;
  if (crop.width > limit || crop.height > limit)
    throw new PreviewError(
      "preview.too-large",
      `the view needs ${crop.width}x${crop.height} pixels at ${pixelsPerUnit} pixels per unit, above the renderer limit of ${limit}; use a smaller pixels_per_unit`,
    );
  // decided from the crop dimensions, before any buffer exists
  if (!imageFits(crop.width, crop.height, maxImageBytes))
    throw new PreviewError(
      "preview.response-too-large",
      `the view needs ${crop.width}x${crop.height} pixels, more raw RGBA than the ${maxImageBytes} bytes one image buffer can hold; use a smaller pixels_per_unit`,
    );
  const depth = depthExtent(
    corners.map(
      (p) => [p[0] * HOST_SCALE, p[1] * HOST_SCALE, p[2] * HOST_SCALE] as Vec3,
    ),
    origin,
    basis,
  );
  if (!depth) throw new PreviewError("preview.no-geometry", "no scene depth");
  if (depthSpec) {
    const extent = corners.reduce(
      (m, p) => Math.max(m, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])),
      0,
    );
    const prec = depthPrecision(depthSpec.min, depthSpec.max, extent);
    if (!prec.representable)
      throw new PreviewError(
        "preview.depth-unrepresentable",
        `the profile's depth_range [${depthSpec.min}, ${depthSpec.max}] (width ${depthSpec.max - depthSpec.min}) cannot be represented in the renderer's single-precision depth for this scene (coordinates up to ${Math.round(extent * 1000) / 1000} units): the range must be at least ${prec.minRange.toPrecision(2)} wide here. Widen depth_range`,
      );
  }
  const rotations = new Map<string, Rot3>();
  for (const [name, nat] of owned.instances) {
    const root = rootRotation(nat);
    rotations.set(name, turned ? mulMat(orientation, root) : root);
  }

  const sceneGraph = new T.Scene();
  const materials = new Map<string, ReturnType<typeof makeMaterial>>();
  const toCamera = new T.Vector3(basis.C[0], basis.C[1], basis.C[2]);
  const makeMaterial = (
    color: readonly [number, number, number],
    world: readonly WorldLight[],
  ) => {
    const lightArray = world.map(
      (l) =>
        new T.Vector4(
          l.direction[0],
          l.direction[1],
          l.direction[2],
          l.intensity,
        ),
    );
    return new T.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: fragmentShader(world.length),
      uniforms: {
        baseSrgb: {
          value: new T.Vector3(color[0] / 255, color[1] / 255, color[2] / 255),
        },
        flatColor: { value: lighting.unlit ? 1 : 0 },
        ambient: { value: lighting.ambient },
        ...(world.length > 0 ? { lights: { value: lightArray } } : {}),
        toCamera: { value: toCamera },
      },
      blending: T.NoBlending,
      side: T.DoubleSide,
      depthTest: true,
      depthWrite: true,
      transparent: false,
    });
  };
  /** Same lighting as the base material; the face's region layers are folded before lighting. */
  const makeDetailMaterial = (
    color: readonly [number, number, number],
    world: readonly WorldLight[],
    state: DetailState,
    list: number,
  ) => {
    const at = state.packed.lists[list];
    if (!at)
      throw new PreviewError(
        "preview.detail-missing",
        `appearance layer list ${list} is not part of this project`,
      );
    const tex = poolTextures(state, at.pool);
    drawnDetail.add(state);
    const lightArray = world.map(
      (l) =>
        new T.Vector4(
          l.direction[0],
          l.direction[1],
          l.direction[2],
          l.intensity,
        ),
    );
    return new T.ShaderMaterial({
      vertexShader: DETAIL_VERTEX,
      fragmentShader: fragmentShader(world.length, true),
      uniforms: {
        baseSrgb: {
          value: new T.Vector3(color[0] / 255, color[1] / 255, color[2] / 255),
        },
        flatColor: { value: lighting.unlit ? 1 : 0 },
        ambient: { value: lighting.ambient },
        ...(world.length > 0 ? { lights: { value: lightArray } } : {}),
        toCamera: { value: toCamera },
        cellData: { value: tex.cells },
        tableData: { value: tex.table },
        listStart: { value: at.start },
        listCount: { value: at.count },
      },
      blending: T.NoBlending,
      side: T.DoubleSide,
      depthTest: true,
      depthWrite: true,
      transparent: false,
    });
  };
  // The only limit is the real one: fragment uniform vectors of this GPU/driver (a few are
  // needed for the other uniforms).
  requireContext(r);
  const gl = r.getContext();
  const uniformVectors = gl.getParameter(
    gl.MAX_FRAGMENT_UNIFORM_VECTORS,
  ) as number;
  if (lighting.lights.length > uniformVectors - 16)
    throw new PreviewError(
      "preview.too-many-lights",
      `the profile declares ${lighting.lights.length} lights; this graphics driver supports at most ${Math.max(0, uniformVectors - 16)} (MAX_FRAGMENT_UNIFORM_VECTORS ${uniformVectors}). Merge lights with the same space or reduce them`,
    );

  let target: RenderTarget | undefined;
  const depthMaterials: { dispose(): void }[] = [];
  const privateGeometries: { dispose(): void }[] = [];
  const drawnDetail = new Set<DetailState>();
  const detailMaterials = new Map<string, ReturnType<typeof makeMaterial>>();
  // The color pass's draw items in the order the renderer issued them. Replaying that order
  // gives the identity pass the same winner as color where surfaces coincide.
  const draws: {
    readonly cube: SceneCube;
    readonly geometry: Geometry;
    readonly group: { start: number; count: number } | null;
  }[] = [];
  try {
    for (const c of scene) {
      const rot = rotations.get(c.instance) ?? IDENTITY_ROT;
      const world = lighting.lights.map((l) =>
        lightInWorld(lighting.space, l, basis, rot),
      );
      const key = `${c.instance}|${c.color.join(",")}`;
      let m = materials.get(key);
      if (!m) {
        m = makeMaterial(c.color, world);
        materials.set(key, m);
      }
      let geometry: unknown = c.mesh.geometry;
      let material: unknown = m;
      if (c.detail && c.detail.length > 0 && c.detailState) {
        // Private geometry sharing the native positions and index, with one draw group per face
        // (a uniformly textured cube has only one natively) and the asset rest point per vertex.
        const native = c.mesh.geometry as Geometry;
        const g = new T.BufferGeometry();
        g.setAttribute("position", native.attributes.position);
        g.setIndex(native.index);
        g.groups = [0, 1, 2, 3, 4, 5].map((f) => ({
          start: f * 6,
          count: 6,
          materialIndex: f,
        }));
        const mats: unknown[] = [m, m, m, m, m, m];
        privateGeometries.push(g);
        g.setAttribute(
          "rest",
          new T.BufferAttribute(
            restAttribute(
              native as unknown as CubeGeometry,
              `${c.instance}/${c.partition}`,
              c.detail,
            ),
            3,
          ),
        );
        for (const f of c.detail) {
          const dk = `${key}|${f.list}`;
          let dm = detailMaterials.get(dk);
          if (!dm) {
            dm = makeDetailMaterial(c.color, world, c.detailState, f.list);
            detailMaterials.set(dk, dm);
          }
          mats[f.faceIndex] = dm;
        }
        geometry = g;
        material = mats;
      }
      const mesh = new T.Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.elements = [...c.mesh.matrixWorld.elements];
      mesh.matrixWorldNeedsUpdate = true;
      mesh.frustumCulled = false;
      if (identityOf || recolorOf)
        (mesh as { onBeforeRender?: unknown }).onBeforeRender = (
          _r: unknown,
          _s: unknown,
          _c: unknown,
          drawn: Geometry,
          _m: unknown,
          group: { start: number; count: number } | null,
        ) => {
          draws.push({ cube: c, geometry: drawn, group });
        };
      sceneGraph.add(mesh);
    }

    const pad = HOST_SCALE;
    const span = depth.max - depth.min;
    const toBb = HOST_SCALE / pixelsPerUnit; // Blockbench units per pixel
    const camera = new T.OrthographicCamera(
      crop.x * toBb,
      (crop.x + crop.width) * toBb,
      -crop.y * toBb,
      -(crop.y + crop.height) * toBb,
      pad * 0.5,
      span + pad * 1.5,
    );
    const dist = depth.max + pad;
    camera.position.set(
      basis.C[0] * dist,
      basis.C[1] * dist,
      basis.C[2] * dist,
    );
    camera.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(
        new T.Vector3(...basis.R),
        new T.Vector3(...basis.U),
        new T.Vector3(...basis.C),
      ),
    );
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    target = new T.WebGLRenderTarget(crop.width, crop.height, {
      format: T.RGBAFormat,
      type: T.UnsignedByteType,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(target);
    const context = r.getContext();
    // Discard errors raised before this pass, so the check reports this draw only.
    while (context.getError() !== context.NO_ERROR)
      if (context.isContextLost()) break;
    r.render(sceneGraph, camera);
    const glError = context.getError();
    requireContext(r);
    // A texture that failed to allocate stays marked as uploaded: drop it so a later render retries.
    if (glError !== context.NO_ERROR)
      for (const state of drawnDetail) {
        for (const t of state.gpu.values()) {
          t.cells.dispose();
          t.table.dispose();
        }
        state.gpu.clear();
      }
    if (glError !== context.NO_ERROR)
      throw new PreviewError(
        "preview.render-failed",
        `the graphics context rejected the render (GL error ${glError})`,
      );
    const raw = new Uint8Array(crop.width * crop.height * 4);
    r.readRenderTargetPixels(target, 0, 0, crop.width, crop.height, raw);

    // GL rows run bottom to top; images run top to bottom.
    const rgba = new Uint8ClampedArray(raw.length);
    const stride = crop.width * 4;
    let covered = 0;
    for (let y = 0; y < crop.height; y++) {
      const src = (crop.height - 1 - y) * stride;
      rgba.set(raw.subarray(src, src + stride), y * stride);
    }
    for (let i = 3; i < rgba.length; i += 4) {
      const a = rgba[i] as number;
      if (a !== 0) {
        // Binary coverage: any covered pixel is fully opaque, anything else is zero.
        rgba[i] = 255;
        covered++;
      } else {
        rgba[i - 3] = 0;
        rgba[i - 2] = 0;
        rgba[i - 1] = 0;
      }
    }
    let depth2: Pick<
      ViewRender,
      "depthRgba" | "depthOutOfRange" | "depthCovered"
    > = {};
    if (depthSpec) {
      // Second pass over the same meshes, camera, target and lattice with the raw-data material:
      // the nearest visible fragment of this scene wins through the native depth buffer.
      const depthMaterial = new T.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: DEPTH_FRAGMENT,
        uniforms: {
          toCamera: { value: toCamera },
          origin: { value: new T.Vector3(origin[0], origin[1], origin[2]) },
          range: { value: new T.Vector2(depthSpec.min, depthSpec.max) },
          tol: {
            value: depthPrecision(
              depthSpec.min,
              depthSpec.max,
              corners.reduce(
                (m, p) =>
                  Math.max(m, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])),
                0,
              ),
            ).tolerance,
          },
        },
        blending: T.NoBlending,
        side: T.DoubleSide,
        depthTest: true,
        depthWrite: true,
        transparent: false,
      });
      depthMaterials.push(depthMaterial);
      const depthGraph = new T.Scene();
      for (const c of scene) {
        const mesh = new T.Mesh(c.mesh.geometry, depthMaterial);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.elements = [...c.mesh.matrixWorld.elements];
        mesh.matrixWorldNeedsUpdate = true;
        mesh.frustumCulled = false;
        depthGraph.add(mesh);
      }
      r.setClearColor(0x000000, 0);
      r.render(depthGraph, camera);
      const draw = new Uint8Array(crop.width * crop.height * 4);
      r.readRenderTargetPixels(target, 0, 0, crop.width, crop.height, draw);
      const drgba = new Uint8ClampedArray(draw.length);
      let dCovered = 0;
      let invalid = 0;
      for (let y = 0; y < crop.height; y++) {
        const src = (crop.height - 1 - y) * stride;
        drgba.set(draw.subarray(src, src + stride), y * stride);
      }
      for (let i = 3; i < drgba.length; i += 4) {
        if ((drgba[i] as number) !== 0) {
          drgba[i] = 255;
          dCovered++;
          if ((drgba[i - 1] as number) !== 0) invalid++;
        } else {
          drgba[i - 3] = 0;
          drgba[i - 2] = 0;
          drgba[i - 1] = 0;
        }
      }
      depth2 = {
        depthRgba: drgba,
        depthOutOfRange: invalid,
        depthCovered: dCovered,
      };
    }
    /** One integer code per winning fragment, over the color pass's own draw order. */
    const codePass = (
      codeOf: (cube: SceneCube) => number,
    ): Uint8ClampedArray => {
      const identityGraph = new T.Scene();
      const byId = new Map<number, unknown>();
      draws.forEach((draw, order) => {
        const id = codeOf(draw.cube);
        let material = byId.get(id);
        if (!material) {
          const made = new T.ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: IDENTITY_FRAGMENT,
            uniforms: {
              code: {
                value: new T.Vector3(
                  ((id >>> 16) & 255) / 255,
                  ((id >>> 8) & 255) / 255,
                  (id & 255) / 255,
                ),
              },
            },
            blending: T.NoBlending,
            side: T.DoubleSide,
            depthTest: true,
            depthWrite: true,
            transparent: false,
          });
          depthMaterials.push(made);
          byId.set(id, made);
          material = made;
        }
        let geometry: unknown = draw.geometry;
        if (draw.group) {
          const g = new T.BufferGeometry();
          g.setAttribute("position", draw.geometry.attributes.position);
          g.setIndex(draw.geometry.index);
          g.setDrawRange(draw.group.start, draw.group.count);
          privateGeometries.push(g);
          geometry = g;
        }
        const mesh = new T.Mesh(geometry, material);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.elements = [...draw.cube.mesh.matrixWorld.elements];
        mesh.matrixWorldNeedsUpdate = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        identityGraph.add(mesh);
      });
      r.setClearColor(0x000000, 0);
      r.render(identityGraph, camera);
      const draw = new Uint8Array(crop.width * crop.height * 4);
      r.readRenderTargetPixels(
        target as RenderTarget,
        0,
        0,
        crop.width,
        crop.height,
        draw,
      );
      const out = new Uint8ClampedArray(draw.length);
      for (let y = 0; y < crop.height; y++) {
        const src = (crop.height - 1 - y) * stride;
        out.set(draw.subarray(src, src + stride), y * stride);
      }
      return out;
    };
    const identityRgba = identityOf ? codePass(identityOf) : undefined;
    const recolorRgba = recolorOf ? codePass(recolorOf) : undefined;
    // every pass and readback happened on a live context, or nothing is returned
    requireContext(r);
    return {
      width: crop.width,
      height: crop.height,
      offset: [crop.x, crop.y],
      rgba,
      covered,
      ...depth2,
      ...(identityRgba ? { identityRgba } : {}),
      ...(recolorRgba ? { recolorRgba } : {}),
    };
  } finally {
    r.setRenderTarget(null);
    target?.dispose();
    for (const m of materials.values()) m.dispose();
    for (const m of detailMaterials.values()) m.dispose();
    for (const g of privateGeometries) g.dispose();
    for (const m of depthMaterials) m.dispose();
  }
}

// ---- PNG -------------------------------------------------------------------------------------------

/** Encode straight RGBA8 as PNG (base64, no data-URL prefix) with the editor's canvas encoder. */
export function encodePng(image: Rgba): string {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx)
    throw new PreviewError(
      "preview.encode-failed",
      "no 2D canvas context for PNG encoding",
    );
  ctx.putImageData(
    new ImageData(new Uint8ClampedArray(image.data), image.width, image.height),
    0,
    0,
  );
  const url = canvas.toDataURL("image/png");
  const prefix = "data:image/png;base64,";
  if (!url.startsWith(prefix))
    throw new PreviewError("preview.encode-failed", "PNG encoding failed");
  return url.slice(prefix.length);
}

/** The same PNG as bytes. One image is still bounded by the canvas encoder's one string. */
export function encodePngFile(image: Rgba): Uint8Array {
  const text = atob(encodePng(image));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

export type { SheetLayout };
export { composeSheet, layoutSheet };

// ---- viewport protection ------------------------------------------------------------------------------

interface ViewportLike {
  camera: {
    position: {
      x: number;
      y: number;
      z: number;
      set(x: number, y: number, z: number): void;
    };
    quaternion: {
      x: number;
      y: number;
      z: number;
      w: number;
      set(x: number, y: number, z: number, w: number): void;
    };
    zoom?: number;
    updateMatrixWorld?(force?: boolean): void;
    updateProjectionMatrix?(): void;
  };
  controls?: {
    target?: {
      x: number;
      y: number;
      z: number;
      set(x: number, y: number, z: number): void;
    };
  };
}

/**
 * Selecting a project to read its native meshes makes the editor save and reload its editor state
 * (camera included), which perturbs the camera by float noise. Capture every interactive viewport's
 * camera exactly and return the function that writes the captured values back.
 */
export function captureViewports(): () => void {
  const g = globalThis as unknown as { Preview?: { all?: ViewportLike[] } };
  const views = g.Preview?.all ?? [];
  const saved = views.map((v) => ({
    v,
    p: [v.camera.position.x, v.camera.position.y, v.camera.position.z] as const,
    q: [
      v.camera.quaternion.x,
      v.camera.quaternion.y,
      v.camera.quaternion.z,
      v.camera.quaternion.w,
    ] as const,
    zoom: v.camera.zoom,
    t: v.controls?.target
      ? ([
          v.controls.target.x,
          v.controls.target.y,
          v.controls.target.z,
        ] as const)
      : undefined,
  }));
  return () => {
    for (const s of saved) {
      try {
        s.v.camera.position.set(...s.p);
        s.v.camera.quaternion.set(...s.q);
        if (s.zoom !== undefined) s.v.camera.zoom = s.zoom;
        if (s.t && s.v.controls?.target) s.v.controls.target.set(...s.t);
        s.v.camera.updateMatrixWorld?.(true);
        s.v.camera.updateProjectionMatrix?.();
      } catch {}
    }
  };
}
