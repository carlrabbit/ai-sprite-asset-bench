// M0007 DISPOSABLE SPIKE — branch-local experiment seam, not product code and not an architecture
// selection. Default OFF. Controlled directly through CDP: `globalThis.__surfaceDetailSpike`.
//
// Three prescribed comparators evaluate the same ordered integer-centimeter appearance masks on
// the front (+Z, local Z=1) face of the wall parts of an instance, before sRGB -> linear lighting:
//   A  GLSL evaluation of the masks in the existing color fragment shader.
//   B  transient CPU-generated 400x300 RGBA8 cell texture sampled by the same shader.
//   C  two ordered, masked re-renders of the existing wall meshes with exact (EQUAL) depth test,
//      no depth writes, no clears, into the same target, after the ordinary color pass.

export type SpikeMode = "off" | "A" | "B" | "C";
export type SpikeOrder = "AB" | "BA";

export const HOST_SCALE_CM = 16; // mirrors HOST_SCALE (Blockbench units per physical meter)

/** Source parts of the fixture that carry the front-face detail region (both wall parts). */
export const TARGET_PARTS: readonly string[] = ["left_wall", "right_wall"];

export const DOMAIN_W = 400;
export const DOMAIN_H = 300;

// ---- independent-of-GPU integer masks (spike seed definition, used by candidate B's generator) ---

export const maskA = (u: number, v: number): boolean =>
  u >= 25 && u < 375 && v >= 75 && v < 225;
export const maskB = (u: number, v: number): boolean =>
  (u >= 50 && u < 350 && v >= 145 && v < 155) ||
  (u >= 20 && u < 380 && v === 240 + Math.floor((u - 20) / 10));
export const COLOR_A: readonly [number, number, number] = [0xd0, 0xa0, 0x40];
export const COLOR_B: readonly [number, number, number] = [0x60, 0x30, 0x20];

/**
 * Candidate B generator: 400x300 RGBA8, row index = V (V increases upward, texture row 0 is v=0),
 * column index = U. RGB = replacement sRGB, A = 255 where modified and 0 to inherit the base.
 * `order` AB: A is applied first, B wins where both match (reverse: A wins).
 */
export function buildCellTexture(order: SpikeOrder): Uint8Array {
  const data = new Uint8Array(DOMAIN_W * DOMAIN_H * 4);
  const first = order === "AB" ? "A" : "B";
  for (let v = 0; v < DOMAIN_H; v++)
    for (let u = 0; u < DOMAIN_W; u++) {
      const a = maskA(u, v);
      const b = maskB(u, v);
      let c: readonly [number, number, number] | null = null;
      if (first === "A") {
        if (a) c = COLOR_A;
        if (b) c = COLOR_B;
      } else {
        if (b) c = COLOR_B;
        if (a) c = COLOR_A;
      }
      if (!c) continue;
      const o = (v * DOMAIN_W + u) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  return data;
}

// ---- shader chunks -----------------------------------------------------------------------------------

const f = (n: number): string => (n / 255).toFixed(8);
export const DETAIL_DECLS = `
uniform float dMode;   // 1 = A (GLSL masks), 2 = B (cell texture), 3 = C (masked pass)
uniform float dEffect; // C only: 1 = effect A, 2 = effect B
uniform float dRev;    // 1 = reversed order (A wins at overlaps) for modes 1 and 2 (2 is baked into the texture)
uniform mat4 dInv;     // world (Blockbench units) -> owner-local Blockbench units (evaluated root frame)
uniform sampler2D dTex;
bool maskA(float u, float v) { return u >= 25.0 && u < 375.0 && v >= 75.0 && v < 225.0; }
bool maskB(float u, float v) {
  bool band = u >= 50.0 && u < 350.0 && v >= 145.0 && v < 155.0;
  bool crack = u >= 20.0 && u < 380.0 && v == 240.0 + floor((u - 20.0) / 10.0);
  return band || crack;
}
const vec3 colA = vec3(${f(COLOR_A[0])}, ${f(COLOR_A[1])}, ${f(COLOR_A[2])});
const vec3 colB = vec3(${f(COLOR_B[0])}, ${f(COLOR_B[1])}, ${f(COLOR_B[2])});
vec3 applyDetail(vec3 base) {
  // Derivatives first (uniform control flow, before any discard).
  vec3 loc = (dInv * vec4(vWorld, 1.0)).xyz / ${HOST_SCALE_CM.toFixed(1)};
  vec3 nl = cross(dFdx(loc), dFdy(loc));
  bool front = abs(loc.z - 1.0) < 0.002 && abs(nl.z) > 0.5 * length(nl);
  float u = floor(loc.x * 100.0);
  float v = floor(loc.y * 100.0);
  bool inDomain = front && u >= 0.0 && u < ${DOMAIN_W}.0 && v >= 0.0 && v < ${DOMAIN_H}.0;
  vec3 outc = base;
  bool hit = false;
  if (inDomain) {
    if (dMode < 1.5) {
      bool a = maskA(u, v);
      bool b = maskB(u, v);
      if (dRev < 0.5) { if (a) outc = colA; if (b) outc = colB; }
      else { if (b) outc = colB; if (a) outc = colA; }
    } else if (dMode < 2.5) {
      vec4 t = texture2D(dTex, vec2((u + 0.5) / ${DOMAIN_W}.0, (v + 0.5) / ${DOMAIN_H}.0));
      if (t.a > 0.5) outc = t.rgb;
    } else {
      if (dEffect < 1.5) { if (maskA(u, v)) { outc = colA; hit = true; } }
      else { if (maskB(u, v)) { outc = colB; hit = true; } }
    }
  }
  if (dMode > 2.5 && !hit) discard;
  return outc;
}`;

// ---- seam state ----------------------------------------------------------------------------------------

export interface SpikeCall {
  mode: SpikeMode;
  order: SpikeOrder;
  /** Scene cubes handed to this renderView (all) and those that are detail targets. */
  cubes: number;
  targetCubes: number;
  /** Color pass + overlay passes submitted for the color channel (depth pass not counted). */
  colorPasses: number;
  overlayPasses: number;
  width: number;
  height: number;
  /** CPU generation of the 400x300 array (B), explicit upload+finish (B), CPU submission of passes. */
  textureGenMs: number;
  textureUploadMs: number;
  submitMs: number;
  readbackMs: number;
  textureRawBytes: number;
  textureCopies: string;
  info: {
    texturesBefore: number;
    texturesPeak: number;
    texturesAfter: number;
    geometriesBefore: number;
    geometriesAfter: number;
    programsAfter: number;
  };
  /** Max |mapped native corner - authored local box| (meters) over target cubes. */
  frameMaxErrM: number;
  /** Per instance: root translation (physical m) and rotation row-major from the evaluated root. */
  frames: Record<string, { t: number[]; r: number[] }>;
}

export interface SpikeSeam {
  mode: SpikeMode;
  order: SpikeOrder;
  calls: SpikeCall[];
  /** Fault hook for C: when set, overlay passes use this depth function instead of EqualDepth (diagnostic only). */
  overlayDepthFunc?: number;
  /** Candidate B's generator, exposed so the native face/texture feasibility probe can reuse the array. */
  cellTextureBytes(order: SpikeOrder): Uint8Array;
  configure(mode: SpikeMode, order?: SpikeOrder): void;
  take(): SpikeCall[];
  reset(): void;
}

const seam: SpikeSeam = {
  mode: "off",
  order: "AB",
  calls: [],
  cellTextureBytes: buildCellTexture,
  configure(mode, order = "AB") {
    seam.mode = mode;
    seam.order = order;
  },
  take() {
    const c = seam.calls;
    seam.calls = [];
    return c;
  },
  reset() {
    seam.mode = "off";
    seam.order = "AB";
    seam.calls = [];
    seam.overlayDepthFunc = undefined;
  },
};

(
  globalThis as unknown as { __surfaceDetailSpike: SpikeSeam }
).__surfaceDetailSpike = seam;

export const spikeSeam = (): SpikeSeam => seam;
