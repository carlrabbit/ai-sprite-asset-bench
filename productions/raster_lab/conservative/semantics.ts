// M0028-A3 raster semantics and the CPU reference implementation of them.
//
// Pixel (i, j) is the closed square [i, i+1] x [j, j+1] of the common screen lattice; its centre is
// (i + 1/2, j + 1/2). Only front-facing triangles take part (all native geometry is closed
// cuboids). Edge-on triangles have no area and take no part.
//
//   centre   ordinary point sampling: the triangle contains the pixel centre (edges included).
//   cp       conservative, centre preferred: the triangle and the pixel square share positive area
//            (more than AREA_EPS). A centre hit beats every boundary-only hit of the same asset;
//            otherwise the larger depth wins. A centre hit is sampled at the centre, a boundary-only
//            hit at the point of the intersection closest to the centre.
//   near     conservative, nearest intersection: same coverage; each triangle is sampled at its
//            nearest point inside the pixel (a vertex of the intersection polygon, because depth
//            is linear) and the larger depth wins.
//
// Off-centre samples are moved NUDGE of the way to the intersection's centroid, so that material
// cells are read inside the surface and not on its edge. Colour, depth and identity are all read at
// that one point of the real triangle: nothing is extrapolated, dilated, blended or biased.
// Equal depth: the triangle drawn later wins, as in the native renderer.

import { cameraBasis, dot, type Vec3 } from "../../../src/preview/camera";

export type Mode = "centre" | "cp" | "near";
export const AREA_EPS = 5e-4;
export const CENTRE_TOL = 1e-3;
export const NUDGE = 1 / 64;

export type Point = readonly [number, number];

export interface Camera {
  readonly pixelsPerUnit: number;
  readonly elevation: number;
  readonly azimuth?: number;
}

export interface Triangle {
  readonly v: readonly [Vec3, Vec3, Vec3];
  /** Surface identity. */
  readonly id: number;
}

const cross = (a: Point, b: Point, c: Point): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Sutherland-Hodgman clip of a polygon against the square [x, x+1] x [y, y+1]. */
export function clipToPixel(
  polygon: readonly Point[],
  x: number,
  y: number,
): Point[] {
  let out: Point[] = [...polygon];
  const planes: readonly (readonly [0 | 1, 1 | -1, number])[] = [
    [0, 1, x],
    [0, -1, x + 1],
    [1, 1, y],
    [1, -1, y + 1],
  ];
  for (const [axis, sign, at] of planes) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const p = input[i] as Point;
      const q = input[(i + 1) % input.length] as Point;
      const dp = sign * (p[axis] - at);
      const dq = sign * (q[axis] - at);
      if (dp >= 0) out.push(p);
      if (dp * dq < 0) {
        const t = dp / (dp - dq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
  }
  return out;
}

export function area(polygon: readonly Point[]): number {
  let twice = 0;
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i] as Point;
    const q = polygon[(i + 1) % polygon.length] as Point;
    twice += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(twice) / 2;
}

function closestOnBoundary(polygon: readonly Point[], c: Point): Point {
  let best: Point = polygon[0] as Point;
  let least = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i] as Point;
    const q = polygon[(i + 1) % polygon.length] as Point;
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const length = ex * ex + ey * ey;
    const t = length
      ? Math.min(
          1,
          Math.max(0, ((c[0] - p[0]) * ex + (c[1] - p[1]) * ey) / length),
        )
      : 0;
    const s: Point = [p[0] + t * ex, p[1] + t * ey];
    const d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2;
    if (d < least) {
      least = d;
      best = s;
    }
  }
  return best;
}

export interface Sample {
  readonly depth: number;
  readonly boundary: boolean;
  readonly at: Point;
}

/**
 * The sample one front-facing screen triangle offers at pixel (x, y), or null. `depth` is the
 * absolute depth of each vertex; larger is nearer.
 */
export function sampleTriangle(
  s: readonly [Point, Point, Point],
  depth: readonly [number, number, number],
  x: number,
  y: number,
  mode: Mode,
  shift: Point = [0, 0],
): Sample | null {
  // Screen y points down, so a front face (counter-clockwise with y up) has negative cross here.
  const twice = cross(s[0], s[1], s[2]);
  if (twice > -1e-6) return null;
  const centre: Point = [x + 0.5 + shift[0], y + 0.5 + shift[1]];
  const inside = [0, 1, 2].every((i) => {
    const a = s[i] as Point;
    const b = s[(i + 1) % 3] as Point;
    return (
      cross(a, b, centre) <= CENTRE_TOL * Math.hypot(b[0] - a[0], b[1] - a[1])
    );
  });
  const depthAt = (p: Point): number => {
    const l1 = cross(s[0], p, s[2]) / twice;
    const l2 = cross(s[0], s[1], p) / twice;
    return (1 - l1 - l2) * depth[0] + l1 * depth[1] + l2 * depth[2];
  };
  if (mode === "centre")
    return inside
      ? { depth: depthAt(centre), boundary: false, at: centre }
      : null;
  const polygon = clipToPixel(s, x, y);
  if (polygon.length < 3 || area(polygon) <= AREA_EPS) return null;
  if (mode === "cp" && inside)
    return { depth: depthAt(centre), boundary: false, at: centre };
  let at: Point;
  if (mode === "near") {
    at = polygon[0] as Point;
    for (const p of polygon) if (depthAt(p) > depthAt(at)) at = p;
  } else at = closestOnBoundary(polygon, centre);
  const mid: Point = [
    polygon.reduce((a, p) => a + p[0], 0) / polygon.length,
    polygon.reduce((a, p) => a + p[1], 0) / polygon.length,
  ];
  const moved: Point = [
    at[0] + (mid[0] - at[0]) * NUDGE,
    at[1] + (mid[1] - at[1]) * NUDGE,
  ];
  return { depth: depthAt(moved), boundary: !inside, at: moved };
}

/** A rasterized image on the common lattice; (x, y) is the pixel of its top left element. */
export interface Raster {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Surface id, -1 where uncovered. */
  readonly id: Int32Array;
  readonly depth: Float64Array;
  /** 1 where the winning sample is not a centre hit. */
  readonly boundary: Uint8Array;
}

export function rasterize(
  triangles: readonly Triangle[],
  camera: Camera,
  mode: Mode,
  phase: Point = [0, 0],
  shift: Point = [0, 0],
): Raster {
  const basis = cameraBasis(camera.azimuth ?? 315, camera.elevation);
  const screen = triangles.map((t) => ({
    s: t.v.map(
      (p): Point => [
        dot(p, basis.R) * camera.pixelsPerUnit + phase[0],
        -dot(p, basis.U) * camera.pixelsPerUnit + phase[1],
      ],
    ) as [Point, Point, Point],
    d: t.v.map((p) => dot(p, basis.C)) as [number, number, number],
    id: t.id,
  }));
  const all = screen.flatMap((t) => t.s);
  const x = Math.floor(Math.min(...all.map((p) => p[0]))) - 1;
  const y = Math.floor(Math.min(...all.map((p) => p[1]))) - 1;
  const width = Math.ceil(Math.max(...all.map((p) => p[0]))) + 1 - x;
  const height = Math.ceil(Math.max(...all.map((p) => p[1]))) + 1 - y;
  const size = width * height;
  const id = new Int32Array(size).fill(-1);
  const depth = new Float64Array(size).fill(-Infinity);
  const boundary = new Uint8Array(size);
  for (const t of screen) {
    const xs = t.s.map((p) => p[0]);
    const ys = t.s.map((p) => p[1]);
    for (let j = Math.floor(Math.min(...ys)) - 1; j <= Math.max(...ys); j++)
      for (let i = Math.floor(Math.min(...xs)) - 1; i <= Math.max(...xs); i++) {
        const hit = sampleTriangle(t.s, t.d, i, j, mode, shift);
        if (!hit) continue;
        const k = (j - y) * width + (i - x);
        const b = hit.boundary ? 1 : 0;
        if (mode === "cp" && id[k] !== -1 && b !== boundary[k]) {
          if (b) continue;
        } else if (hit.depth < (depth[k] as number) - 1e-9) continue;
        id[k] = t.id;
        depth[k] = hit.depth;
        boundary[k] = b;
      }
  }
  return { x, y, width, height, id, depth, boundary };
}

// ---- analytic geometry ----------------------------------------------------------------------

/** Faces in the order -x, +x, -y, +y, -z, +z, each two triangles wound outward. */
export const FACES = ["-x", "+x", "-y", "+y", "-z", "+z"] as const;
const QUADS = [
  [0, 1, 3, 2],
  [4, 6, 7, 5],
  [0, 4, 5, 1],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 5, 7, 3],
] as const;

export interface Placed {
  readonly min: Vec3;
  readonly size: Vec3;
  /** Rotation about the vertical axis through the part origin, degrees. */
  readonly yaw?: number;
  readonly at?: Vec3;
}

/** The 12 triangles of one box; ids are `base * 6 + face`. */
export function boxTriangles(box: Placed, base: number): Triangle[] {
  const yaw = ((box.yaw ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const at = box.at ?? [0, 0, 0];
  const corner = (n: number): Vec3 => {
    const local = [0, 1, 2].map(
      (a) =>
        (box.min[a] as number) +
        ((n >> (2 - a)) & 1 ? (box.size[a] as number) : 0),
    ) as [number, number, number];
    return [
      local[0] * c + local[2] * s + at[0],
      local[1] + at[1],
      -local[0] * s + local[2] * c + at[2],
    ];
  };
  return QUADS.flatMap(([a, b, d, e], face): Triangle[] => [
    { v: [corner(a), corner(b), corner(d)], id: base * 6 + face },
    { v: [corner(a), corner(d), corner(e)], id: base * 6 + face },
  ]);
}
