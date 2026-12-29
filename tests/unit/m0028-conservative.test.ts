// M0028-A3 raster semantics: the reference implementation of productions/raster_lab/conservative.

import { describe, expect, test } from "bun:test";
import {
  area,
  boxTriangles,
  clipToPixel,
  type Point,
  rasterize,
  sampleTriangle,
} from "../../productions/raster_lab/conservative/semantics";
import { cameraBasis, dot } from "../../src/preview/camera";

const CAMERA = { pixelsPerUnit: 32, elevation: 35 };
// front facing with screen y down
const tri = (a: Point, b: Point, c: Point): [Point, Point, Point] => [a, b, c];

describe("M0028 conservative coverage", () => {
  test("positive area covers; edge and corner contacts do not", () => {
    const corner = tri([0.9, 0.9], [0.9, 2], [2, 0.9]);
    expect(sampleTriangle(corner, [0, 0, 0], 0, 0, "centre")).toBeNull();
    expect(sampleTriangle(corner, [0, 0, 0], 0, 0, "cp")?.boundary).toBe(true);
    const edge = tri([1, 0], [1, 1], [2, 0]);
    expect(sampleTriangle(edge, [0, 0, 0], 0, 0, "cp")).toBeNull();
    const point = tri([1, 1], [1, 2], [2, 1]);
    expect(sampleTriangle(point, [0, 0, 0], 0, 0, "near")).toBeNull();
  });

  test("back faces and degenerate triangles take no part", () => {
    const back = tri([0, 0], [2, 0], [0, 2]);
    expect(sampleTriangle(back, [0, 0, 0], 0, 0, "cp")).toBeNull();
    const line = tri([0, 0], [1, 1], [2, 2]);
    expect(sampleTriangle(line, [0, 0, 0], 0, 0, "near")).toBeNull();
  });

  test("clipping keeps negative coordinates", () => {
    const p = clipToPixel(
      [
        [-5, -5],
        [-5, 5],
        [5, -5],
      ],
      -3,
      -3,
    );
    expect(area(p)).toBeCloseTo(1, 12);
  });

  test("off centre depth is taken inside the triangle, never extrapolated", () => {
    // depth = x: the triangle only reaches x = 0.2 of the pixel
    const s = tri([-1, 0], [-1, 1], [0.2, 0]);
    for (const mode of ["cp", "near"] as const) {
      const hit = sampleTriangle(s, [-1, -1, 0.2], 0, 0, mode);
      expect(hit?.depth).toBeLessThanOrEqual(0.2);
      expect(hit?.depth).toBeGreaterThanOrEqual(0);
    }
    expect(sampleTriangle(s, [-1, -1, 0.2], 0, 0, "near")?.depth).toBeCloseTo(
      0.2,
      1,
    );
  });

  test("a near corner beats a farther centre hit only under nearest depth", () => {
    const far = tri([-2, -2], [-2, 4], [4, -2]);
    const near = tri([0.8, 0.8], [0.8, 2], [2, 0.8]);
    const best = (mode: "cp" | "near") => {
      const a = sampleTriangle(far, [0, 0, 0], 0, 0, mode);
      const b = sampleTriangle(near, [5, 5, 5], 0, 0, mode);
      if (!a || !b) throw new Error("both must cover");
      if (mode === "cp" && a.boundary !== b.boundary)
        return a.boundary ? "near" : "far";
      return b.depth >= a.depth ? "near" : "far";
    };
    expect(best("near")).toBe("near");
    expect(best("cp")).toBe("far");
  });

  test("conservative coverage contains point coverage at every rounding", () => {
    // The completeness property: a sprite rasterized at its own origin and placed at a rounded
    // position covers every screen pixel whose centre the geometry covers at the true position.
    const box = boxTriangles(
      { min: [-0.3, 0, -0.2], size: [0.6, 0.4, 0.4] },
      0,
    );
    const basis = cameraBasis(315, CAMERA.elevation);
    const sprite = rasterize(box, CAMERA, "cp");
    for (let n = 0; n < 40; n++) {
      const at = [n * 0.0371 - 0.7, 0, 0.5 - n * 0.0263] as const;
      const px = dot(at, basis.R) * CAMERA.pixelsPerUnit;
      const py = -dot(at, basis.U) * CAMERA.pixelsPerUnit;
      const truth = rasterize(box, CAMERA, "centre", [px, py]);
      for (let k = 0; k < truth.id.length; k++) {
        if (truth.id[k] === -1) continue;
        const i = (k % truth.width) + truth.x - Math.round(px) - sprite.x;
        const j =
          Math.floor(k / truth.width) + truth.y - Math.round(py) - sprite.y;
        expect(sprite.id[j * sprite.width + i]).not.toBe(-1);
      }
    }
  });
});
