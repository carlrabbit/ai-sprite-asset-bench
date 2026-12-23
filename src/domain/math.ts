// Small pure vector/rotation helpers used for rest transforms and static checks.

export type Vec3 = readonly [number, number, number];
/** Quaternion as x, y, z, w (normalized, w >= 0 canonical sign). */
export type Quat = readonly [number, number, number, number];
export type Mat3 = readonly [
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

export const ZERO: Vec3 = [0, 0, 0];
export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const RAD = Math.PI / 180;

/** Euler degrees: rotate about fixed X, then Y, then Z (matrix Rz * Ry * Rx). */
export function eulerMatrix(e: Vec3): Mat3 {
  const [a, b, c] = [e[0] * RAD, e[1] * RAD, e[2] * RAD];
  const [sx, cx, sy, cy, sz, cz] = [
    Math.sin(a),
    Math.cos(a),
    Math.sin(b),
    Math.cos(b),
    Math.sin(c),
    Math.cos(c),
  ];
  return [
    cz * cy,
    cz * sy * sx - sz * cx,
    cz * sy * cx + sz * sx,
    sz * cy,
    sz * sy * sx + cz * cx,
    sz * sy * cx - cz * sx,
    -sy,
    cy * sx,
    cy * cx,
  ];
}

/**
 * Entries indistinguishable from 0 or +-1 become exact, so signed-axis rotations (and products
 * that cancel to them) stay exact. Every other entry is left unrounded.
 */
export function exactAxes(m: Mat3, tolerance = 1e-12): Mat3 {
  return m.map((v) => {
    if (Math.abs(v) <= tolerance) return 0;
    if (Math.abs(Math.abs(v) - 1) <= tolerance) return Math.sign(v);
    return v;
  }) as unknown as Mat3;
}

export function mulMat(a: Mat3, b: Mat3): Mat3 {
  const r: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++)
        s += (a[i * 3 + k] ?? 0) * (b[k * 3 + j] ?? 0);
      r.push(s);
    }
  }
  return r as unknown as Mat3;
}

export function mulVec(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function length(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

export function normalize(v: Vec3): Vec3 {
  const l = length(v);
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function matQuat(m: Mat3): Quat {
  const t = m[0] + m[4] + m[8];
  let q: [number, number, number, number];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, 0.25 * s];
  } else if (m[0] > m[4] && m[0] > m[8]) {
    const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2;
    q = [0.25 * s, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s];
  } else if (m[4] > m[8]) {
    const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2;
    q = [(m[1] + m[3]) / s, 0.25 * s, (m[5] + m[7]) / s, (m[2] - m[6]) / s];
  } else {
    const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
    q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, 0.25 * s, (m[3] - m[1]) / s];
  }
  if (q[3] < 0) q = [-q[0], -q[1], -q[2], -q[3]];
  return q;
}

export function isIdentity(m: Mat3, tolerance = 1e-9): boolean {
  return m.every((v, i) => Math.abs(v - (IDENTITY[i] ?? 0)) <= tolerance);
}

/** The same rotation with w >= 0; at exactly w = 0 the first non-zero component is positive. */
export function canonicalQuat(q: Quat): Quat {
  const lead = q[3] !== 0 ? q[3] : (q.find((n) => n !== 0) ?? 1);
  return lead < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q;
}

/** The rotation about the same axis by `w` times the (principal, at most 180 degree) angle. */
export function quatPower(q: Quat, w: number): Quat {
  const [x, y, z, v] = canonicalQuat(q);
  const l = Math.hypot(x, y, z);
  if (l === 0) return [0, 0, 0, 1];
  const h = Math.atan2(l, v) * w;
  const k = Math.sin(h) / l;
  return [x * k, y * k, z * k, Math.cos(h)];
}

/** Smallest w of a split rotation: closer to 180 degrees the power is ambiguous. */
const BRANCH_EPS = 1e-6;

/**
 * Why a fractional (split) rotation track over these Euler keys would not be continuous, or null.
 * The sampled quaternion must stay on the principal branch: no key at 180 degrees, and no
 * shortest-path interpolation between two keys that passes through 180 degrees.
 */
export function branchProblem(
  keys: readonly { readonly time: number; readonly value: Vec3 }[],
  interpolation: "linear" | "step",
): string | null {
  let previous: { q: Quat; time: number } | null = null;
  for (const k of keys) {
    const q = canonicalQuat(matQuat(eulerMatrix(k.value)));
    if (!(q[3] > BRANCH_EPS))
      return `the rotation at key time ${k.time} is 180 degrees: its fraction has no unique axis direction`;
    if (previous && interpolation === "linear") {
      const p = previous.q;
      const dot = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3];
      if (dot < 0)
        return `the shortest path between key times ${previous.time} and ${k.time} passes through 180 degrees, where a fraction of the rotation jumps; a turn through 180 degrees cannot be split (extra keys on its path do not help), so keep the source rotation inside the principal range`;
    }
    previous = { q, time: k.time };
  }
  return null;
}
