// Independent oracle for conservative grid coverage, written separately from the product's
// rasterizer: gift-wrapped outlines, clipped against every candidate cell; a cell counts when the
// clipped area is positive.

export type Pt = readonly [number, number];

const turn = (o: Pt, a: Pt, b: Pt): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export function outline(points: readonly Pt[]): Pt[] {
  const distance = (a: Pt, b: Pt): number =>
    Math.hypot(a[0] - b[0], a[1] - b[1]);
  const start = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])[0] as Pt;
  const hull: Pt[] = [];
  let at = start;
  do {
    hull.push(at);
    let next = points.find((p) => distance(p, at) > 1e-9) ?? at;
    for (const p of points) {
      const side = turn(at, next, p);
      if (
        side < -1e-9 ||
        (Math.abs(side) <= 1e-9 && distance(at, p) > distance(at, next))
      )
        next = p;
    }
    at = next;
  } while (distance(at, start) > 1e-9 && hull.length <= points.length);
  return hull;
}

function clip(
  polygon: readonly Pt[],
  axis: 0 | 1,
  limit: number,
  keepBelow: boolean,
): Pt[] {
  const inside = (p: Pt) => (keepBelow ? p[axis] <= limit : p[axis] >= limit);
  const out: Pt[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length] as Pt;
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) {
      const t = (limit - a[axis]) / (b[axis] - a[axis]);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  });
  return out;
}

const area = (p: readonly Pt[]): number =>
  Math.abs(
    p.reduce((sum, a, i) => {
      const b = p[(i + 1) % p.length] as Pt;
      return sum + a[0] * b[1] - b[0] * a[1];
    }, 0),
  ) / 2;

/** Cells "column,row" of size 1 that any of the shapes (point sets) overlaps with positive area. */
export function coveredCells(shapes: readonly (readonly Pt[])[]): Set<string> {
  const cells = new Set<string>();
  for (const points of shapes) {
    if (points.length === 0) continue;
    const hull = outline(points);
    if (hull.length < 3 || area(hull) <= 1e-9) continue;
    const xs = hull.map((p) => p[0]);
    const ys = hull.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y < Math.max(...ys); y++)
      for (let x = Math.floor(Math.min(...xs)); x < Math.max(...xs); x++) {
        const cut = clip(
          clip(clip(clip(hull, 0, x, false), 0, x + 1, true), 1, y, false),
          1,
          y + 1,
          true,
        );
        if (cut.length >= 3 && area(cut) > 1e-9) cells.add(`${x},${y}`);
      }
  }
  return cells;
}

export type Xyz = readonly [number, number, number];

export const boxPoints = (min: Xyz, max: Xyz): Xyz[] =>
  [min[0], max[0]].flatMap((x) =>
    [min[1], max[1]].flatMap((y) =>
      [min[2], max[2]].map((z): Xyz => [x, y, z]),
    ),
  );

/** Rotation by `degrees` about the vertical axis through `pivot` (x, z). */
export const yaw = (p: Xyz, degrees: number, pivot: Pt = [0, 0]): Xyz => {
  const a = (degrees * Math.PI) / 180;
  const x = p[0] - pivot[0];
  const z = p[2] - pivot[1];
  return [
    pivot[0] + Math.cos(a) * x + Math.sin(a) * z,
    p[1],
    pivot[1] - Math.sin(a) * x + Math.cos(a) * z,
  ];
};
