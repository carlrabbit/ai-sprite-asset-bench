// Experimental editor bundle of M0028-A3: the product plugin plus one capture entry that draws the
// realized native scene with conservative coverage. Built only by build.ts into a disposable
// directory and loaded only into an owned disposable editor profile; `build.ts` appends the few
// private names used here to the product modules of that bundle. No product source changes.
//
// It reuses the native cube meshes and their world matrices, the production lighting and appearance
// fragment shader and the production detail textures. Every face triangle is drawn as its screen
// bounding box (one pixel wider); the fragment shader clips the real triangle to its own pixel and
// applies the rules of semantics.ts, writing gl_FragDepth so the depth test selects the winner.

import "../../../src/plugin/ai_sprite_asset_bench";
import { restAttribute } from "../../../src/plugin/detail";
// biome-ignore-start lint/suspicious/noExplicitAny: host THREE and appended private names
import * as operations from "../../../src/plugin/operations";
import * as preview from "../../../src/plugin/preview";
import {
  cameraBasis,
  cropBounds,
  type Vec3,
} from "../../../src/preview/camera";
import { AREA_EPS, CENTRE_TOL, NUDGE } from "./semantics";

const lab = preview as any;
const HOST_SCALE = 16;

export interface CaptureView {
  readonly name: string;
  readonly pixelsPerUnit: number;
  readonly elevation: number;
  readonly mode: "centre" | "cp" | "near";
  /** Common sampling offset in pixels (x right, y down). */
  readonly shift?: readonly [number, number];
  /** Rotation of the whole target about the vertical axis, degrees. */
  readonly yaw?: number;
}

export interface Captured {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly offset: readonly [number, number];
  /** base64 straight RGBA8, top row first. */
  readonly color: string;
  readonly depth: string;
  /** R 255 where the winner is boundary-only. */
  readonly boundary: string;
  readonly milliseconds: number;
}

const LIGHT = {
  direction: [-0.347832796, 0.795046392, 0.496903995],
  intensity: 0.55,
};
const AMBIENT = 0.5;
const RANGE = [-16, 16] as const;

function replace(source: string, from: string, to: string): string {
  if (!source.includes(from))
    throw new Error(`the production shader no longer contains '${from}'`);
  return source.replace(from, to);
}

const VERTEX = `
attribute vec3 p0; attribute vec3 p1; attribute vec3 p2;
attribute vec3 r0; attribute vec3 r1; attribute vec3 r2;
attribute vec2 corner;
uniform vec2 viewport;
flat varying highp vec2 vS0; flat varying highp vec2 vS1; flat varying highp vec2 vS2;
flat varying highp vec3 vW0; flat varying highp vec3 vW1; flat varying highp vec3 vW2;
flat varying highp vec3 vR0; flat varying highp vec3 vR1; flat varying highp vec3 vR2;
void main() {
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 a = modelMatrix * vec4(p0, 1.0);
  vec4 b = modelMatrix * vec4(p1, 1.0);
  vec4 c = modelMatrix * vec4(p2, 1.0);
  vS0 = ((vp * a).xy * 0.5 + 0.5) * viewport;
  vS1 = ((vp * b).xy * 0.5 + 0.5) * viewport;
  vS2 = ((vp * c).xy * 0.5 + 0.5) * viewport;
  vW0 = a.xyz; vW1 = b.xyz; vW2 = c.xyz;
  vR0 = r0; vR1 = r1; vR2 = r2;
  vec2 lo = min(min(vS0, vS1), vS2) - 1.0;
  vec2 hi = max(max(vS0, vS1), vS2) + 1.0;
  gl_Position = vec4(mix(lo, hi, corner) / viewport * 2.0 - 1.0, 0.0, 1.0);
}`;

/** The production fragment shader with its interpolated inputs turned into computed globals. */
function fragmentShader(lights: number, detail: boolean): string {
  let base: string = lab.__fragmentShader(lights, detail);
  base = replace(base, "varying vec3 vWorld;", "highp vec3 vWorld;");
  if (detail)
    base = replace(base, "varying highp vec3 vRest;", "highp vec3 vRest;");
  base = replace(base, "void main() {", "void shade() {");
  base = replace(
    base,
    "normalize(cross(dFdx(vWorld), dFdy(vWorld)))",
    "normalize(cross(vW1 - vW0, vW2 - vW0))",
  );
  const declarations = `
precision highp float;
flat varying highp vec2 vS0; flat varying highp vec2 vS1; flat varying highp vec2 vS2;
flat varying highp vec3 vW0; flat varying highp vec3 vW1; flat varying highp vec3 vW2;
flat varying highp vec3 vR0; flat varying highp vec3 vR1; flat varying highp vec3 vR2;
`;
  return `${declarations}${base}
uniform int mode;      // 0 centre, 1 centre preferred, 2 nearest
uniform int channel;   // 0 colour, 1 depth, 2 boundary class
uniform vec2 shift;    // common sampling offset, GL pixel axes
uniform vec2 depthSpan;
float cr(vec2 a, vec2 b, vec2 c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }
float physical(vec3 w) { return dot(w / ${HOST_SCALE.toFixed(1)}, toCamera); }
void main() {
  // coordinates relative to the pixel centre (the pixel is the square of half side 0.5)
  vec2 origin = gl_FragCoord.xy;
  vec2 s0 = vS0 - origin, s1 = vS1 - origin, s2 = vS2 - origin;
  float twice = cr(s0, s1, s2);
  if (twice < 1e-6) discard; // back facing or edge on (GL y is up: front is counter-clockwise)
  vec2 centre = shift;
  bool inside = cr(s0, s1, centre) >= -${CENTRE_TOL} * distance(s0, s1)
    && cr(s1, s2, centre) >= -${CENTRE_TOL} * distance(s1, s2)
    && cr(s2, s0, centre) >= -${CENTRE_TOL} * distance(s2, s0);
  float d0 = physical(vW0), d1 = physical(vW1), d2 = physical(vW2);
  vec2 at = centre;
  if (mode == 0) {
    if (!inside) discard;
  } else {
    vec2 poly[10]; vec2 next[10];
    poly[0] = s0; poly[1] = s1; poly[2] = s2;
    int n = 3;
    for (int plane = 0; plane < 4; plane++) {
      vec2 axis = plane < 2 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      if (plane == 1 || plane == 3) axis = -axis;
      int m = 0;
      for (int i = 0; i < n; i++) {
        vec2 p = poly[i];
        vec2 q = poly[i + 1 == n ? 0 : i + 1];
        float dp = dot(p, axis) + 0.5;
        float dq = dot(q, axis) + 0.5;
        if (dp >= 0.0 && m < 10) next[m++] = p;
        if (dp * dq < 0.0 && m < 10) next[m++] = p + (dp / (dp - dq)) * (q - p);
      }
      n = m;
      for (int i = 0; i < n; i++) poly[i] = next[i];
      if (n < 3) discard;
    }
    float covered = 0.0;
    vec2 mid = vec2(0.0);
    for (int i = 0; i < n; i++) {
      vec2 p = poly[i];
      vec2 q = poly[i + 1 == n ? 0 : i + 1];
      covered += p.x * q.y - q.x * p.y;
      mid += p;
    }
    if (abs(covered) * 0.5 <= ${AREA_EPS}) discard;
    mid /= float(n);
    if (!(mode == 1 && inside)) {
      float best = -1e30;
      for (int i = 0; i < n; i++) {
        vec2 p = poly[i];
        if (mode == 2) {
          float d = d0 + cr(s0, p, s2) / twice * (d1 - d0) + cr(s0, s1, p) / twice * (d2 - d0);
          if (d > best) { best = d; at = p; }
        } else {
          vec2 q = poly[i + 1 == n ? 0 : i + 1];
          vec2 e = q - p;
          float len = dot(e, e);
          float t = len > 0.0 ? clamp(dot(centre - p, e) / len, 0.0, 1.0) : 0.0;
          vec2 c = p + t * e;
          float near = -dot(c - centre, c - centre);
          if (near > best) { best = near; at = c; }
        }
      }
      at = mix(at, mid, ${NUDGE});
    }
  }
  float l1 = cr(s0, at, s2) / twice;
  float l2 = cr(s0, s1, at) / twice;
  float l0 = 1.0 - l1 - l2;
  vWorld = l0 * vW0 + l1 * vW1 + l2 * vW2;
${detail ? "  vRest = l0 * vR0 + l1 * vR1 + l2 * vR2;" : ""}
  float d = physical(vWorld);
  float t = clamp((depthSpan.y - d) / (depthSpan.y - depthSpan.x), 0.0, 1.0);
  gl_FragDepth = (mode == 1 && !inside ? 0.5 : 0.0) + 0.49 * t;
  if (channel == 1) {
    float q = clamp(floor(((d - (${RANGE[0].toFixed(1)})) / ${(RANGE[1] - RANGE[0]).toFixed(1)}) * 65535.0 + 0.5), 0.0, 65535.0);
    float hi = floor(q / 256.0);
    gl_FragColor = vec4(hi / 255.0, (q - hi * 256.0) / 255.0, 0.0, 1.0);
  } else if (channel == 2) {
    gl_FragColor = vec4(inside ? 0.0 : 1.0, 0.0, 0.0, 1.0);
  } else {
    shade();
  }
}`;
}

function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

function draw(scene: readonly any[], view: CaptureView): Captured {
  const T = lab.__three() as any;
  const basis = cameraBasis(315, view.elevation);
  const corners: Vec3[] = scene.flatMap((c) => c.corners);
  const shift = view.shift ?? [0, 0];
  // a sampling offset can reach one pixel beyond the geometry's own crop
  const crop = cropBounds(
    corners,
    [0, 0, 0],
    basis,
    view.pixelsPerUnit,
    view.shift ? 1 : 0,
  );
  if (!crop) throw new Error("nothing to draw");
  const { width, height } = crop;
  const r = lab.__renderer();
  const depths = corners.map(
    (p) => p[0] * basis.C[0] + p[1] * basis.C[1] + p[2] * basis.C[2],
  );
  const span = [Math.min(...depths) - 0.01, Math.max(...depths) + 0.01];

  const uniforms = {
    mode: { value: view.mode === "centre" ? 0 : view.mode === "cp" ? 1 : 2 },
    channel: { value: 0 },
    shift: { value: new T.Vector2(shift[0], -shift[1]) },
    depthSpan: { value: new T.Vector2(span[0], span[1]) },
    viewport: { value: new T.Vector2(width, height) },
    flatColor: { value: 0 },
    ambient: { value: AMBIENT },
    lights: {
      value: [new T.Vector4(...LIGHT.direction, LIGHT.intensity)],
    },
    toCamera: { value: new T.Vector3(...basis.C) },
  };
  const materials: any[] = [];
  const geometries: any[] = [];
  const material = (
    color: readonly number[],
    detail: { state: any; list: number } | null,
  ) => {
    const extra: Record<string, unknown> = {
      baseSrgb: {
        value: new T.Vector3(...color.map((v) => v / 255)),
      },
    };
    if (detail) {
      const at = detail.state.packed.lists[detail.list];
      const tex = lab.__poolTextures(detail.state, at.pool);
      extra.cellData = { value: tex.cells };
      extra.tableData = { value: tex.table };
      extra.listStart = { value: at.start };
      extra.listCount = { value: at.count };
    }
    const made = new T.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: fragmentShader(1, detail !== null),
      uniforms: { ...uniforms, ...extra },
      blending: T.NoBlending,
      side: T.DoubleSide,
      depthTest: true,
      depthWrite: true,
      transparent: false,
    });
    materials.push(made);
    return made;
  };

  // One draw call per material: the faces' corners are placed with their cube's world matrix
  // here, so a large composition is not thousands of draws (which lose the graphics context).
  const CORNERS = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 0],
    [1, 1],
    [0, 1],
  ];
  const names = ["p0", "p1", "p2", "r0", "r1", "r2"];
  const buckets = new Map<
    string,
    { material: any; data: number[][]; corner: number[] }
  >();
  for (const cube of scene) {
    const native = cube.mesh.geometry;
    const position = native.attributes.position;
    const index = native.index;
    const e = cube.mesh.matrixWorld.elements as number[];
    const rest: Float32Array | null = cube.detail?.length
      ? restAttribute(native, `${cube.instance}/${cube.partition}`, cube.detail)
      : null;
    for (let face = 0; face < 6; face++) {
      const bound = cube.detail?.find((f: any) => f.faceIndex === face);
      const detail = bound
        ? { state: cube.detailState, list: bound.list }
        : null;
      const at = detail?.state.packed.lists[detail.list];
      const key = `${cube.color.join(",")}|${at ? `${at.pool}:${at.start}:${at.count}` : ""}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: material(cube.color, detail),
          data: names.map(() => []),
          corner: [],
        };
        buckets.set(key, bucket);
      }
      for (let tri = 0; tri < 2; tri++) {
        const ids = [0, 1, 2].map(
          (k) => index.getX(face * 6 + tri * 3 + k) as number,
        );
        const world = ids.map((id) => {
          const [x, y, z] = [
            position.getX(id),
            position.getY(id),
            position.getZ(id),
          ] as [number, number, number];
          return [0, 1, 2].map(
            (r) =>
              (e[r] as number) * x +
              (e[4 + r] as number) * y +
              (e[8 + r] as number) * z +
              (e[12 + r] as number),
          );
        });
        for (const corner of CORNERS) {
          bucket.corner.push(...corner);
          ids.forEach((id, k) => {
            bucket.data[k]?.push(...(world[k] as number[]));
            for (let c = 0; c < 3; c++)
              bucket.data[3 + k]?.push(rest ? (rest[id * 3 + c] as number) : 0);
          });
        }
      }
    }
  }
  const graph = new T.Scene();
  for (const bucket of buckets.values()) {
    const geometry = new T.BufferGeometry();
    const count = bucket.corner.length / 2;
    geometry.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(count * 3), 3),
    );
    names.forEach((n, i) => {
      geometry.setAttribute(
        n,
        new T.BufferAttribute(new Float32Array(bucket.data[i] as number[]), 3),
      );
    });
    geometry.setAttribute(
      "corner",
      new T.BufferAttribute(new Float32Array(bucket.corner), 2),
    );
    geometries.push(geometry);
    const mesh = new T.Mesh(geometry, bucket.material);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    graph.add(mesh);
  }

  // The camera of the production renderer on the same integer pixel lattice.
  const scale = view.pixelsPerUnit / HOST_SCALE;
  const camera = new T.OrthographicCamera(
    crop.x / scale,
    (crop.x + width) / scale,
    -crop.y / scale,
    -(crop.y + height) / scale,
    1,
    4000,
  );
  const [R, U, C] = [basis.R, basis.U, basis.C].map((v) => new T.Vector3(...v));
  camera.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(R, U, C));
  camera.position.set(basis.C[0] * 2000, basis.C[1] * 2000, basis.C[2] * 2000);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  // a stencil buffer makes this host's depth buffer 24 bits wide
  const target = new T.WebGLRenderTarget(width, height, {
    stencilBuffer: true,
  });
  const out: Uint8Array[] = [];
  const started = performance.now();
  try {
    r.setSize(width, height, false);
    r.setRenderTarget(target);
    r.setClearColor(0, 0);
    for (const channel of [0, 1, 2]) {
      uniforms.channel.value = channel;
      r.render(graph, camera);
      const raw = new Uint8Array(width * height * 4);
      r.readRenderTargetPixels(target, 0, 0, width, height, raw);
      const top = new Uint8Array(raw.length);
      for (let y = 0; y < height; y++)
        top.set(
          raw.subarray((height - 1 - y) * width * 4, (height - y) * width * 4),
          y * width * 4,
        );
      // a lost context draws nothing and reads back blank: never accept that
      if (r.getContext().isContextLost())
        throw new Error("the graphics context was lost; nothing was captured");
      if (channel === 0 && !top.some((v, i) => i % 4 === 3 && v !== 0))
        throw new Error(`the view '${view.name}' came out blank`);
      out.push(top);
    }
  } finally {
    r.setRenderTarget(null);
    target.dispose();
    for (const m of materials) m.dispose();
    for (const g of geometries) g.dispose();
  }
  const milliseconds = performance.now() - started;
  return {
    name: view.name,
    width,
    height,
    offset: [crop.x, crop.y],
    color: base64(out[0] as Uint8Array),
    depth: base64(out[1] as Uint8Array),
    boundary: base64(out[2] as Uint8Array),
    milliseconds,
  };
}

function capture(key: string, views: readonly CaptureView[]) {
  const owned = (operations as any).__labOwned(key);
  if (!owned) throw new Error(`no owned project '${key}'`);
  const scene = preview.gatherScene(owned);
  return {
    cubes: scene.length,
    heap: (performance as any).memory?.usedJSHeapSize ?? null,
    views: views.map((view) => {
      const turned = view.yaw
        ? (() => {
            const a = (view.yaw * Math.PI) / 180;
            const [c, s] = [Math.cos(a), Math.sin(a)];
            return lab.__orientScene(scene, [c, 0, s, 0, 1, 0, -s, 0, c]);
          })()
        : scene;
      return draw(turned, view);
    }),
  };
}

(globalThis as any).ConservativeLab = { capture };
// biome-ignore-end lint/suspicious/noExplicitAny: host THREE and appended private names
