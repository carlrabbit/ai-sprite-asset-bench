// Whole-target orientation samples of sprite production: one rotation S about the shared scene
// origin applied to already evaluated transforms. Pure; the host never mutates native state for it.

import {
  canonicalQuat,
  type Mat3,
  mulVec,
  type Quat,
  type Vec3,
} from "../domain/math";

/** S * M for a column-major 4x4 affine matrix (as the host stores matrixWorld). */
export function orientMatrix4(s: Mat3, elements: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let c = 0; c < 4; c++) {
    const v: Vec3 = [
      elements[c * 4] as number,
      elements[c * 4 + 1] as number,
      elements[c * 4 + 2] as number,
    ];
    out.push(...mulVec(s, v), elements[c * 4 + 3] as number);
  }
  return out;
}

/** Hamilton product a*b of x y z w quaternions (b applied first). */
export function quatProduct(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Position and orientation of an evaluated frame under S: S*p and the canonical q(S)*q. */
export function orientTransform(
  s: { readonly matrix: Mat3; readonly quaternion: Quat },
  position: Vec3,
  rotation: Quat,
): { position: Vec3; rotation: Quat } {
  return {
    position: mulVec(s.matrix, position),
    rotation: canonicalQuat(quatProduct(s.quaternion, rotation)),
  };
}
