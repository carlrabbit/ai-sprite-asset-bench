// Rigid frames (rotation + translation) and the Euler convention shared by the DSL and the host.
// Column-vector convention: world = parent * local; local = T * R; Euler degrees apply X, then Y,
// then Z about fixed axes (matrix Rz * Ry * Rx), which is also Blockbench's ZYX Euler order.

import {
  eulerMatrix,
  IDENTITY,
  type Mat3,
  mulMat,
  mulVec,
  type Vec3,
} from "../domain/math";

export type { Mat3, Vec3 } from "../domain/math";

export interface Frame {
  readonly r: Mat3;
  readonly t: Vec3;
}

export const IDENTITY_FRAME: Frame = { r: IDENTITY, t: [0, 0, 0] };

/** Frame from a local translation and Euler degrees (T * R). */
export function frameOf(position: Vec3, eulerDegrees: Vec3): Frame {
  return { r: eulerMatrix(eulerDegrees), t: position };
}

export function transpose(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

/** a * b (b is expressed in a's frame). */
export function compose(a: Frame, b: Frame): Frame {
  const t = mulVec(a.r, b.t);
  return {
    r: mulMat(a.r, b.r),
    t: [a.t[0] + t[0], a.t[1] + t[1], a.t[2] + t[2]],
  };
}

export function invert(f: Frame): Frame {
  const rt = transpose(f.r);
  const t = mulVec(rt, f.t);
  return { r: rt, t: [-t[0], -t[1], -t[2]] };
}

export function apply(f: Frame, p: Vec3): Vec3 {
  const v = mulVec(f.r, p);
  return [v[0] + f.t[0], v[1] + f.t[1], v[2] + f.t[2]];
}

/** Rotation only. */
export function rotate(f: Frame, v: Vec3): Vec3 {
  return mulVec(f.r, v);
}

/** Basis vectors (images of X, Y, Z) of a rotation matrix. */
export function basis(m: Mat3): [Vec3, Vec3, Vec3] {
  return [
    [m[0], m[3], m[6]],
    [m[1], m[4], m[7]],
    [m[2], m[5], m[8]],
  ];
}

const DEG = 180 / Math.PI;
const clean = (v: number): number => (Math.abs(v) < 1e-12 ? 0 : v);
/** Cosine of Y below which only X - Z (or X + Z) is determined. */
const GIMBAL = 1e-12;

/**
 * Euler degrees (fixed X, Y, Z order, matrix Rz * Ry * Rx) for a rotation matrix. Y is taken from
 * atan2 of the sine and the cosine, and Z is solved from the chosen X, so the result reproduces
 * the matrix accurately arbitrarily close to the poles. At a pole (|Y| = 90) the remaining freedom
 * goes into Z. The result is not unique: compare frames, not Euler components.
 */
export function matrixToEuler(m: Mat3): Vec3 {
  const cy = Math.hypot(m[0], m[3]);
  const y = Math.atan2(-m[6], cy);
  const x = cy > GIMBAL ? Math.atan2(m[7], m[8]) : 0;
  const [sx, cx] = [Math.sin(x), Math.cos(x)];
  const z = Math.atan2(sx * m[2] - cx * m[1], cx * m[4] - sx * m[5]);
  return [clean(x * DEG), clean(y * DEG), clean(z * DEG)];
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
