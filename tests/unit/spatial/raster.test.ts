import { describe, expect, test } from "bun:test";
import { rasterUnion } from "../../../src/spatial/raster";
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
