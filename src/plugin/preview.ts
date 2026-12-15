// Deterministic offscreen color preview of an owned, realized native project. All camera,
// rasterization, readback, PNG encoding and contact-sheet composition happen here, inside the
// editor renderer process, with a private WebGLRenderer and render target: the visible viewport,
// its camera, selection, grid and visibility are never read or written, and no editor helper
// (anchors, IK controllers, outlines, gizmos, background) can enter the image because the clean
// render scene is built only from the owned cube meshes' geometry and evaluated world matrices.
//
// Pure math (camera basis, lattice framing, lighting convention, sheet layout) lives in
// ../preview and is unit tested without the editor.

import { rgbaBytes } from "../bridge/budget";
import type { ResolvedProduction } from "../dsl";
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
import { depthPrecision } from "../preview/production";
import {
  composeSheet,
  layoutSheet,
  type Rgba,
  type SheetLayout,
} from "../preview/sheet";
import { layoutInstance } from "../realize/layout";
import { hostApi } from "./native";
import { HOST_SCALE, type InstanceNatives, type Owned } from "./realizer";
import {
  buildCellTexture,
  DETAIL_DECLS,
  DOMAIN_H,
  DOMAIN_W,
  type SpikeCall,
  type SpikeSeam,
  spikeSeam,
  TARGET_PARTS,
} from "./surface-detail-spike";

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
  Matrix4: new () => {
    elements: number[];
    makeBasis(x: unknown, y: unknown, z: unknown): unknown;
    fromArray(a: number[]): { invert(): unknown };
  };
  DataTexture: new (
    data: Uint8Array,
    w: number,
    h: number,
    format: number,
    type: number,
  ) => {
    minFilter: number;
    magFilter: number;
    generateMipmaps: boolean;
    flipY: boolean;
    needsUpdate: boolean;
    encoding: number;
    dispose(): void;
  };
  EqualDepth: number;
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
  initTexture(t: unknown): void;
  info: {
    memory: { textures: number; geometries: number };
    programs?: unknown[] | null;
  };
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
  try {
    shared.dispose();
    shared.forceContextLoss();
  } catch {}
  shared = null;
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
/** Fragment shader specialized to the profile's light count (no fixed semantic maximum). */
const fragmentShader = (lightCount: number, detail = false): string =>
  detail
    ? detailFragmentShader(lightCount)
    : `
precision highp float;
varying vec3 vWorld;
uniform vec3 baseSrgb;
uniform float flatColor;
uniform float ambient;
${lightCount > 0 ? `uniform vec4 lights[${lightCount}];` : ""}
uniform vec3 toCamera;
vec3 toLinear(vec3 c) {
  return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
}
vec3 toSrgb(vec3 c) {
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
}
void main() {
  vec3 col = baseSrgb;
  if (flatColor < 0.5) {
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(n, toCamera) < 0.0) n = -n;
    float f = ambient;
${lightCount > 0 ? `    for (int i = 0; i < ${lightCount}; i++) f += lights[i].w * max(0.0, dot(n, lights[i].xyz));` : ""}
    col = toSrgb(clamp(toLinear(baseSrgb) * f, 0.0, 1.0));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

/** M0007 spike: same lighting math as above with the normal hoisted before the (possibly discarding) detail. */
const detailFragmentShader = (lightCount: number): string => `
precision highp float;
precision highp sampler2D;
varying vec3 vWorld;
uniform vec3 baseSrgb;
uniform float flatColor;
uniform float ambient;
${lightCount > 0 ? `uniform vec4 lights[${lightCount}];` : ""}
uniform vec3 toCamera;
${DETAIL_DECLS}
vec3 toLinear(vec3 c) {
  return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
}
vec3 toSrgb(vec3 c) {
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
}
void main() {
  vec3 n = vec3(0.0, 0.0, 1.0);
  if (flatColor < 0.5) {
    n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(n, toCamera) < 0.0) n = -n;
  }
  vec3 col = applyDetail(baseSrgb);
  if (flatColor < 0.5) {
    float f = ambient;
${lightCount > 0 ? `    for (int i = 0; i < ${lightCount}; i++) f += lights[i].w * max(0.0, dot(n, lights[i].xyz));` : ""}
    col = toSrgb(clamp(toLinear(col) * f, 0.0, 1.0));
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

// ---- scene gathering -----------------------------------------------------------------------------

export interface SceneCube {
  readonly instance: string;
  /** Authored render partition id (`layer` or `layer/sublayer`) of the instance. */
  readonly partition: string;
  readonly mesh: Obj3;
  readonly color: readonly [number, number, number];
  /** World-space corners (physical units). */
  readonly corners: readonly Vec3[];
  /** M0007 spike: source part and authored instance-local box of the cuboid (meters). */
  readonly part: string;
  readonly from: Vec3;
  readonly to: Vec3;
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
      out.push({
        instance: inst.name,
        partition: c.partition,
        mesh,
        color: colors.get(c.material) ?? [255, 0, 255],
        corners,
        part: c.part,
        from: c.from,
        to: c.to,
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

/** M0007 spike: evaluated world matrix (Blockbench units, column-major) of an instance's root bone. */
function rootWorldMatrix(nat: InstanceNatives): number[] | null {
  const rootBone = nat.plan.bones.find((b) => b.parent === null);
  const g = rootBone ? nat.bones.get(rootBone.name) : undefined;
  const mesh = g?.mesh as unknown as Obj3 | undefined;
  if (!mesh) return null;
  mesh.updateWorldMatrix(true, false);
  return [...mesh.matrixWorld.elements];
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

/**
 * Render one view of the gathered scene on the common lattice: origin O = (0,0,0) of the asset or
 * composition, `pixelsPerUnit` shared by every view, integer crop bounds from the projected
 * geometry. Temporary resources (target, materials, scene) are disposed in `finally`.
 */
export function renderView(
  owned: Owned,
  scene: readonly SceneCube[],
  job: ViewJob,
  pixelsPerUnit: number,
  lighting: Lighting,
  padding: number,
  rawBudget = Number.POSITIVE_INFINITY,
  depthSpec?: DepthSpec,
  /** Peak bytes to reserve for a view of the given size; production includes its PNG encoding. */
  peakBytes?: (width: number, height: number) => number,
): ViewRender {
  const T = three();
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
  // Two RGBA buffers of this size exist at once while a view is read back (the target readback and
  // the retained copy), so both must fit what is left of the raw image budget; decided from the
  // crop dimensions, before any buffer exists.
  const buffers = depthSpec ? 4 : 2;
  const peak =
    peakBytes?.(crop.width, crop.height) ??
    buffers * rgbaBytes(crop.width, crop.height);
  if (peak > rawBudget)
    throw new PreviewError(
      "preview.response-too-large",
      `the view needs ${crop.width}x${crop.height} pixels (${Math.round(rgbaBytes(crop.width, crop.height) / 1048576)} MiB raw RGBA, about ${Math.round(peak / 1048576)} MiB at peak while rendering and encoding), more than the ${Math.max(0, Math.round(rawBudget / 1048576))} MiB of raw image memory left for this request; use a smaller pixels_per_unit or request fewer views or times per call`,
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
  for (const [name, nat] of owned.instances)
    rotations.set(name, rootRotation(nat));

  const sceneGraph = new T.Scene();
  const materials = new Map<string, ReturnType<typeof makeMaterial>>();
  const toCamera = new T.Vector3(basis.C[0], basis.C[1], basis.C[2]);
  // ---- M0007 spike seam (default off: nothing below this line changes baseline behavior) --------
  const sp: SpikeSeam = spikeSeam();
  const spMode = sp.mode;
  const isTarget = (c: SceneCube): boolean =>
    spMode !== "off" && TARGET_PARTS.includes(c.part);
  const spCall: SpikeCall | null =
    spMode !== "off"
      ? {
          mode: spMode,
          order: sp.order,
          cubes: scene.length,
          targetCubes: scene.filter(isTarget).length,
          colorPasses: 0,
          overlayPasses: 0,
          width: crop.width,
          height: crop.height,
          textureGenMs: 0,
          textureUploadMs: 0,
          submitMs: 0,
          readbackMs: 0,
          textureRawBytes: 0,
          textureCopies: "",
          info: {
            texturesBefore: 0,
            texturesPeak: 0,
            texturesAfter: 0,
            geometriesBefore: 0,
            geometriesAfter: 0,
            programsAfter: 0,
          },
          frameMaxErrM: 0,
          frames: {},
        }
      : null;
  if (spCall) {
    spCall.info.texturesBefore = r.info.memory.textures;
    spCall.info.geometriesBefore = r.info.memory.geometries;
  }
  let cellTexture: { dispose(): void } | null = null;
  const spikeMaterials: { dispose(): void }[] = [];
  const invRoots = new Map<string, InstanceType<ThreeNs["Matrix4"]>>();
  if (spCall) {
    for (const [name, nat] of owned.instances) {
      const w = rootWorldMatrix(nat);
      if (!w) continue;
      const inv = new T.Matrix4();
      inv.fromArray(w).invert();
      invRoots.set(name, inv);
      spCall.frames[name] = {
        t: [
          (w[12] as number) / HOST_SCALE,
          (w[13] as number) / HOST_SCALE,
          (w[14] as number) / HOST_SCALE,
        ],
        r: rootRotation(nat) as unknown as number[],
      };
    }
    // Frame check: native world corners of every target cuboid mapped through the evaluated root
    // inverse must land on the authored instance-local box (independent of any shader).
    for (const c of scene.filter(isTarget)) {
      const inv = invRoots.get(c.instance);
      if (!inv) continue;
      const e = inv.elements;
      const g = (i: number): number => e[i] as number;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (const p of c.corners) {
        const x = p[0] * HOST_SCALE;
        const y = p[1] * HOST_SCALE;
        const z = p[2] * HOST_SCALE;
        const m = [
          (g(0) * x + g(4) * y + g(8) * z + g(12)) / HOST_SCALE,
          (g(1) * x + g(5) * y + g(9) * z + g(13)) / HOST_SCALE,
          (g(2) * x + g(6) * y + g(10) * z + g(14)) / HOST_SCALE,
        ];
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k] as number, m[k] as number);
          hi[k] = Math.max(hi[k] as number, m[k] as number);
        }
      }
      for (let k = 0; k < 3; k++)
        spCall.frameMaxErrM = Math.max(
          spCall.frameMaxErrM,
          Math.abs((lo[k] as number) - (c.from[k] as number)),
          Math.abs((hi[k] as number) - (c.to[k] as number)),
        );
    }
    if (spMode === "B") {
      const t0 = performance.now();
      const bytes = buildCellTexture(sp.order);
      spCall.textureGenMs = performance.now() - t0;
      spCall.textureRawBytes = bytes.byteLength;
      spCall.textureCopies =
        "1 TS Uint8Array (480000 B) referenced by DataTexture.image.data; no CPU-side copy made by the seam; driver-side upload copy not observable";
      const tex = new T.DataTexture(
        bytes,
        DOMAIN_W,
        DOMAIN_H,
        T.RGBAFormat,
        T.UnsignedByteType,
      );
      tex.minFilter = T.NearestFilter;
      tex.magFilter = T.NearestFilter;
      tex.generateMipmaps = false;
      tex.flipY = false;
      tex.encoding = T.LinearEncoding;
      tex.needsUpdate = true;
      cellTexture = tex;
      const t1 = performance.now();
      r.initTexture(tex);
      r.getContext().finish();
      spCall.textureUploadMs = performance.now() - t1;
      spCall.info.texturesPeak = r.info.memory.textures;
    }
  }
  type MatDetail = {
    mode: 1 | 2 | 3;
    effect: number;
    owner: string;
  };
  const makeMaterial = (
    color: readonly [number, number, number],
    world: readonly WorldLight[],
    detail?: MatDetail,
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
      fragmentShader: fragmentShader(world.length, detail !== undefined),
      uniforms: {
        baseSrgb: {
          value: new T.Vector3(color[0] / 255, color[1] / 255, color[2] / 255),
        },
        flatColor: { value: lighting.unlit ? 1 : 0 },
        ambient: { value: lighting.ambient },
        ...(world.length > 0 ? { lights: { value: lightArray } } : {}),
        toCamera: { value: toCamera },
        ...(detail
          ? {
              dMode: { value: detail.mode },
              dEffect: { value: detail.effect },
              dRev: { value: sp.order === "BA" ? 1 : 0 },
              dInv: { value: invRoots.get(detail.owner) },
              dTex: { value: cellTexture },
            }
          : {}),
      },
      blending: T.NoBlending,
      side: T.DoubleSide,
      depthTest: true,
      depthWrite: detail?.mode !== 3,
      ...(detail?.mode === 3
        ? { depthFunc: sp.overlayDepthFunc ?? T.EqualDepth }
        : {}),
      transparent: false,
    });
  };
  // The only limit is the real one: fragment uniform vectors of this GPU/driver (a few are
  // needed for the other uniforms).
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
  try {
    for (const c of scene) {
      const rot = rotations.get(c.instance) ?? IDENTITY_ROT;
      const world = lighting.lights.map((l) =>
        lightInWorld(lighting.space, l, basis, rot),
      );
      const tgt = isTarget(c);
      // Material cache key separates detail-carrying (per owner: transform uniform) materials.
      const key = `${c.instance}|${c.color.join(",")}|${tgt && spMode !== "C" ? `d${spMode}` : "-"}`;
      let m = materials.get(key);
      if (!m) {
        m = makeMaterial(
          c.color,
          world,
          tgt && spMode !== "C"
            ? { mode: spMode === "A" ? 1 : 2, effect: 0, owner: c.instance }
            : undefined,
        );
        materials.set(key, m);
      }
      const mesh = new T.Mesh(c.mesh.geometry, m);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.elements = [...c.mesh.matrixWorld.elements];
      mesh.matrixWorldNeedsUpdate = true;
      mesh.frustumCulled = false;
      sceneGraph.add(mesh);
    }
    // Candidate C: one overlay scene per effect, built from the SAME native geometry and world
    // matrices of the target cuboids only (no new geometry), drawn in explicit order below.
    const overlayScenes: { effect: number; scene: unknown }[] = [];
    if (spMode === "C") {
      for (const effect of sp.order === "AB" ? [1, 2] : [2, 1]) {
        const g = new T.Scene();
        for (const c of scene.filter(isTarget)) {
          const rot = rotations.get(c.instance) ?? IDENTITY_ROT;
          const world = lighting.lights.map((l) =>
            lightInWorld(lighting.space, l, basis, rot),
          );
          const key = `${c.instance}|ov${effect}`;
          let m = materials.get(key);
          if (!m) {
            m = makeMaterial(c.color, world, {
              mode: 3,
              effect,
              owner: c.instance,
            });
            materials.set(key, m);
          }
          const mesh = new T.Mesh(c.mesh.geometry, m);
          mesh.matrixAutoUpdate = false;
          mesh.matrix.elements = [...c.mesh.matrixWorld.elements];
          mesh.matrixWorldNeedsUpdate = true;
          mesh.frustumCulled = false;
          g.add(mesh);
        }
        overlayScenes.push({ effect, scene: g });
      }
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
    const tSubmit = performance.now();
    r.render(sceneGraph, camera);
    if (spCall) spCall.colorPasses++;
    if (overlayScenes.length > 0) {
      // Ordered masked overlays: no clears (autoClear off), EQUAL depth test, no depth writes.
      // Restored in finally BEFORE the ordinary depth pass, which keeps its normal clear.
      const prevAutoClear = r.autoClear;
      try {
        r.autoClear = false;
        for (const o of overlayScenes) {
          r.render(o.scene, camera);
          if (spCall) {
            spCall.colorPasses++;
            spCall.overlayPasses++;
          }
        }
      } finally {
        r.autoClear = prevAutoClear;
      }
    }
    if (spCall) spCall.submitMs = performance.now() - tSubmit;
    const raw = new Uint8Array(crop.width * crop.height * 4);
    const tRead = performance.now();
    r.readRenderTargetPixels(target, 0, 0, crop.width, crop.height, raw);
    if (spCall) spCall.readbackMs = performance.now() - tRead;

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
    return {
      width: crop.width,
      height: crop.height,
      offset: [crop.x, crop.y],
      rgba,
      covered,
      ...depth2,
    };
  } finally {
    r.setRenderTarget(null);
    r.autoClear = true;
    target?.dispose();
    for (const m of materials.values()) m.dispose();
    for (const m of depthMaterials) m.dispose();
    for (const m of spikeMaterials) m.dispose();
    cellTexture?.dispose();
    if (spCall) {
      spCall.info.texturesAfter = r.info.memory.textures;
      spCall.info.geometriesAfter = r.info.memory.geometries;
      spCall.info.programsAfter = r.info.programs?.length ?? -1;
      sp.calls.push(spCall);
    }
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
