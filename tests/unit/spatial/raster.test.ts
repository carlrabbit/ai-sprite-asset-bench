import { describe, expect, test } from "bun:test";
import { cameraBasis } from "../../../src/preview/camera";
import {
  rasterUnion,
  SPATIAL_RESOLUTION_METERS,
} from "../../../src/spatial/raster";
import { groundShape, spriteShape } from "../../../src/spatial/scene";
import { coveredCells, type Pt } from "../../support/spatial-oracle";

const cells = (shapes: Pt[][]): Set<string> => {
  const m = rasterUnion(shapes);
  const out = new Set<string>();
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++)
      if (m.mask[y * m.width + x])
        out.add(`${x + m.offset[0]},${y + m.offset[1]}`);
  expect(out.size).toBe(m.cells);
  return out;
};
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const sorted = (s: Set<string>) => [...s].sort();

describe("conservative union rasterization", () => {
  test("exact boundaries take no neighbor", () => {
    expect(sorted(cells([rect(0, 0, 2, 1)]))).toEqual(["0,0", "1,0"]);
  });
  test("a thin rectangle covers every cell it enters", () => {
    expect(sorted(cells([rect(0.99, 0.1, 1.01, 2.9)]))).toEqual(
      ["0,0", "0,1", "0,2", "1,0", "1,1", "1,2"].sort(),
    );
  });
  test("a rotated square is not filled to its bounding box", () => {
    const diamond: Pt[] = [
      [0, 1],
      [1, 0],
      [2, 1],
      [1, 2],
    ];
    expect(sorted(cells([diamond]))).toEqual(["0,0", "0,1", "1,0", "1,1"]);
    const big: Pt[] = [
      [0, 2],
      [2, 0],
      [4, 2],
      [2, 4],
    ];
    expect(cells([big]).has("0,0")).toBe(false);
    expect(cells([big]).size).toBe(12);
  });
  test("translation shifts indices, negative included", () => {
    expect(sorted(cells([rect(-3, -2, -1, -1)]))).toEqual(["-2,-2", "-3,-2"]);
  });
  test("degenerate and empty shapes cover nothing", () => {
    const line: Pt[] = [
      [0, 0],
      [1, 1],
      [2, 2],
    ];
    for (const shapes of [[], [line], [rect(1, 0, 1, 5)]]) {
      const m = rasterUnion(shapes);
      expect([m.cells, m.width, m.height]).toEqual([0, 0, 0]);
    }
  });
  test("agrees with an independent clipping oracle on rotated thin and fat shapes", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let n = 0; n < 300; n++) {
      const shapes = Array.from({ length: 1 + (n % 3) }, () => {
        const [cx, cy] = [random() * 10 - 5, random() * 10 - 5];
        const [w, h] = [
          random() * 6 + 0.05,
          random() * (n % 2 ? 0.3 : 4) + 0.05,
        ];
        const a = random() * Math.PI;
        return rect(-w / 2, -h / 2, w / 2, h / 2).map(
          ([x, y]): Pt => [
            cx + Math.cos(a) * x - Math.sin(a) * y,
            cy + Math.sin(a) * x + Math.cos(a) * y,
          ],
        );
      });
      expect(sorted(cells(shapes))).toEqual(sorted(coveredCells(shapes)));
    }
  });
});

// Amendment A1 (F1): an overlap deeper than the coordinates' uncertainty is never eroded away.
describe("slivers and exact contact", () => {
  type V = [number, number, number];
  const covered = (shape: readonly Pt[], scale: number): string[] => {
    const m = rasterUnion([shape], SPATIAL_RESOLUTION_METERS * scale);
    const out: string[] = [];
    for (let y = 0; y < m.height; y++)
      for (let x = 0; x < m.width; x++)
        if (m.mask[y * m.width + x])
          out.push(`${x + m.offset[0]},${y + m.offset[1]}`);
    return out.sort();
  };
  // a horizontal slab seen from above, and an upright one seen from the front
  const floor = (x0: number, x1: number, z0: number, z1: number): V[] => [
    [x0, 0, z0],
    [x1, 0, z0],
    [x1, 0, z1],
    [x0, 0, z1],
  ];
  const wall = (x0: number, x1: number, y0: number, y1: number): V[] => [
    [x0, y0, 0],
    [x1, y0, 0],
    [x1, y1, 0],
    [x0, y1, 0],
  ];
  const front = cameraBasis(0, 0);
  // both projections of the same x interval over [0.2, 0.8] on the other axis, unit lattice
  const both = (x0: number, x1: number): [string[], string[]] => [
    covered(groundShape(floor(x0, x1, 0.2, 0.8), 1), 1),
    covered(spriteShape(wall(x0, x1, -0.8, -0.2), front, 1), 1),
  ];

  test("an overlap of 1e-8 past a grid line occupies both columns", () => {
    for (const cells of both(0.5, 1 + 1e-8))
      expect(cells).toEqual(["0,0", "1,0"]);
    for (const cells of both(1 - 1e-8, 1.5))
      expect(cells).toEqual(["0,0", "1,0"]);
  });
  test("polygons narrower than the former tolerances still cover", () => {
    // inside a cell, and straddling a grid line; formerly 1e-6 cell and 1e-4 pixel
    for (const cells of both(0.5, 0.5 + 1e-7)) expect(cells).toEqual(["0,0"]);
    for (const cells of both(1 - 2e-8, 1 + 2e-8))
      expect(cells).toEqual(["0,0", "1,0"]);
  });
  test("exact and arithmetically noisy grid contact takes no neighbor", () => {
    for (const cells of both(1, 2)) expect(cells).toEqual(["1,0"]);
    for (const cells of both(1 - 4e-16, 2 + 4e-16))
      expect(cells).toEqual(["1,0"]);
    // 0.3 / 0.1 is 2.9999999999999996
    expect(covered(groundShape(floor(0.2, 0.3, 0, 0.1), 0.1), 10)).toEqual([
      "2,0",
    ]);
    // at and below the pipeline's resolution an overlap is contact (documented limit)
    for (const cells of both(1, 2 + 1e-9)) expect(cells).toEqual(["1,0"]);
    // far from the origin the arithmetic term still absorbs the noise
    const far = 1e7 + 1e-8;
    expect(covered(groundShape(floor(1e7 - 1, far, 0, 1), 1), 1)).toEqual([
      "9999999,0",
    ]);
  });
  test("rotated geometry: a corner just past a grid line counts, touching does not", () => {
    // a square on its tip; the right tip is at x = cx + 0.5
    const tip = (cx: number): Pt[] => [
      [cx, 0.1],
      [cx + 0.5, 0.5],
      [cx, 0.9],
      [cx - 0.5, 0.5],
    ];
    expect(covered(tip(0.5), 1)).toEqual(["0,0"]);
    expect(covered(tip(0.5 + 1e-7), 1)).toEqual(["0,0", "1,0"]);
    // an edge through a lattice corner: cell (1,1) is only touched, then entered
    const corner = (k: number): Pt[] => [
      [0.5, 0.5],
      [k - 0.5, 0.5],
      [0.5, k - 0.5],
    ];
    expect(covered(corner(2), 1)).toEqual(["0,0", "0,1", "1,0"]);
    expect(covered(corner(2 + 1e-7), 1)).toContain("1,1");
  });
  test("edge-on geometry covers nothing", () => {
    const upright = wall(0.5, 3.5, 0, 2);
    expect(covered(groundShape(upright, 1), 1)).toEqual([]);
    expect(covered(spriteShape(upright, cameraBasis(90, 0), 48), 48)).toEqual(
      [],
    );
    expect(covered(spriteShape(floor(0, 3, 0, 2), front, 48), 48)).toEqual([]);
    // a slanted plane seen along itself, with rounding noise in the projection
    const a = (37 * Math.PI) / 180;
    const slanted: V[] = [0, 3].flatMap((t) =>
      [0, 2].map((h): V => [t * Math.sin(a), h, t * Math.cos(a)]),
    );
    expect(covered(spriteShape(slanted, cameraBasis(37, 0), 48), 48)).toEqual(
      [],
    );
  });
});
