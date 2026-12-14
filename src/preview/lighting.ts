// Pure lighting convention of the color preview. The host shader implements exactly this
// formula; the unit tests and the real-host tests share it as the independent oracle.
//
//   factor = ambient + sum_i intensity_i * max(0, n . L_i)      (n: outward face normal, L_i: unit vector toward light i, world space)
//   linear = srgbToLinear(base) * factor, clamped to [0, 1]
//   out    = linearToSrgb(linear), rounded to 8 bits
//
// Flat profile (ambient 1, no lights): factor is exactly 1 and the authored sRGB value is returned
// unchanged. Lighting is Lambert on flat cuboid faces; no shadows, no specular, no per-profile
// aesthetic tuning.

import { type CameraBasis, dot, type Vec3 } from "./camera";

export type LightingSpace = "world" | "asset" | "camera";

export interface LightInput {
  /** Unit direction toward the light, in the profile's lighting space. */
  readonly direction: Vec3;
  readonly intensity: number;
}

export interface WorldLight {
  /** Unit direction toward the light in scene (world) axes. */
  readonly direction: Vec3;
  readonly intensity: number;
}

/** Row-major 3x3 rotation (no translation, no scale). */
export type Rot3 = readonly [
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
export const IDENTITY_ROT: Rot3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const mulRot = (m: Rot3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

const normalize = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l === 0 ? v : [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Convert a profile light into scene axes for one view and one instance.
 * - world: used as authored (independent of view and instance);
 * - camera: authored in (R, U, C): L = x*R + y*U + z*C, so it follows the view rotation;
 * - asset: authored in the instance root frame: rotated by the instance's evaluated root
 *   orientation (`rootRotation`, root bone including placement and authored root motion), without
 *   translation or scale; evaluated once per instance, never per bone or partition.
 */
export function lightInWorld(
  space: LightingSpace,
  light: LightInput,
  basis: CameraBasis,
  rootRotation: Rot3 = IDENTITY_ROT,
): WorldLight {
  const d = light.direction;
  let w: Vec3;
  if (space === "world") w = d;
  else if (space === "camera")
    w = [
      d[0] * basis.R[0] + d[1] * basis.U[0] + d[2] * basis.C[0],
      d[0] * basis.R[1] + d[1] * basis.U[1] + d[2] * basis.C[1],
      d[0] * basis.R[2] + d[1] * basis.U[2] + d[2] * basis.C[2],
    ];
  else w = mulRot(rootRotation, d);
  return { direction: normalize(w), intensity: light.intensity };
}

export const srgbToLinear = (c: number): number =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
export const linearToSrgb = (c: number): number =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;

/** Illumination factor of one flat face. */
export function illumination(
  normal: Vec3,
  lights: readonly WorldLight[],
  ambient: number,
): number {
  let f = ambient;
  for (const l of lights)
    f += l.intensity * Math.max(0, dot(normal, l.direction));
  return f;
}

/** Shade an authored sRGB byte color. Exact identity when the factor is 1. */
export function shade(
  rgb: readonly [number, number, number],
  factor: number,
): [number, number, number] {
  if (factor === 1) return [rgb[0], rgb[1], rgb[2]];
  const out = rgb.map((c) => {
    const lin = Math.min(1, Math.max(0, srgbToLinear(c / 255) * factor));
    return Math.round(linearToSrgb(lin) * 255);
  });
  return [out[0] as number, out[1] as number, out[2] as number];
}
