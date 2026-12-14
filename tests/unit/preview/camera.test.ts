import { describe, expect, test } from "bun:test";
import {
  cameraBasis,
  cropBounds,
  depthExtent,
  ORIENTATION_VIEWS,
  project,
} from "../../../src/preview/camera";
import { cellCorners, FLAT_MAPS } from "../../fixtures/preview/seed";
import { must } from "../../support/png";

describe("camera basis", () => {
  test("canonical azimuths at elevation 0 are exact", () => {
    expect(cameraBasis(0, 0)).toEqual({
      C: [0, 0, 1],
      R: [1, 0, 0],
      U: [0, 1, 0],
    });
    // left: camera on +X, screen right is -Z
    expect(cameraBasis(90, 0)).toEqual({
      C: [1, 0, 0],
      R: [0, 0, -1],
      U: [0, 1, 0],
    });
    expect(cameraBasis(180, 0)).toEqual({
      C: [0, 0, -1],
      R: [-1, 0, 0],
      U: [0, 1, 0],
    });
    expect(cameraBasis(270, 0)).toEqual({
      C: [-1, 0, 0],
      R: [0, 0, 1],
      U: [0, 1, 0],
    });
  });

  test("the basis is right handed and orthonormal for oblique views", () => {
    for (const [a, e] of [
      [45, 30],
      [135, -20],
      [300, 60],
    ] as const) {
      const { C, R, U } = cameraBasis(a, e);
      const d = (p: readonly number[], q: readonly number[]) =>
        must(p[0]) * must(q[0]) +
        must(p[1]) * must(q[1]) +
        must(p[2]) * must(q[2]);
      expect(d(C, R)).toBeCloseTo(0, 12);
      expect(d(C, U)).toBeCloseTo(0, 12);
      expect(d(R, U)).toBeCloseTo(0, 12);
      expect(d(U, U)).toBeCloseTo(1, 12);
      // R x U = C
      const c: number[] = [
        R[1] * U[2] - R[2] * U[1],
        R[2] * U[0] - R[0] * U[2],
        R[0] * U[1] - R[1] * U[0],
      ];
      for (const [i, v] of c.entries())
        expect(v).toBeCloseTo(C[i] as number, 12);
    }
  });

  test("poles use the exact pole vector; azimuth only rotates the image", () => {
    expect(cameraBasis(0, 90)).toEqual({
      C: [0, 1, 0],
      R: [1, 0, 0],
      U: [0, 0, -1],
    });
    expect(cameraBasis(90, 90)).toEqual({
      C: [0, 1, 0],
      R: [0, 0, -1],
      U: [-1, 0, 0],
    });
    expect(cameraBasis(0, -90)).toEqual({
      C: [0, -1, 0],
      R: [1, 0, 0],
      U: [0, 0, 1],
    });
    expect(cameraBasis(90, 90).C).toEqual(cameraBasis(0, 90).C);
  });

  test("elevated oblique camera follows C = (sin a cos e, sin e, cos a cos e)", () => {
    const { C } = cameraBasis(45, 30);
    expect(C[0]).toBeCloseTo(Math.sin(Math.PI / 4) * Math.cos(Math.PI / 6), 12);
    expect(C[1]).toBeCloseTo(0.5, 12);
    expect(C[2]).toBeCloseTo(Math.cos(Math.PI / 4) * Math.cos(Math.PI / 6), 12);
  });
});

describe("projection and crop lattice", () => {
  test("project: x = dot(P-O,R)*ppu, y = -dot(P-O,U)*ppu relative to the origin", () => {
    const b = cameraBasis(0, 0);
    expect(project([1, 2, 3], [0, 0, 0], b, 4)).toEqual({ x: 4, y: -8 });
    expect(project([1, 2, 3], [1, 1, 1], b, 4)).toEqual({ x: 0, y: -4 });
  });

  const origin = [0, 0, 0] as const;
  const views: [string, number, number, string][] = [
    ["flat/front", 0, 0, "flat/front"],
    ["flat/left", 90, 0, "flat/left"],
    ["flat/back", 180, 0, "flat/back"],
    ["flat/right", 270, 0, "flat/right"],
    ["top/overhead", 0, 90, "top/overhead"],
    ["top/rotated", 90, 90, "top/rotated"],
    ["bottom/below", 0, -90, "bottom/below"],
  ];
  for (const [name, az, el, key] of views) {
    test(`seed crop offset and size: ${name}`, () => {
      const crop = cropBounds(cellCorners(), origin, cameraBasis(az, el), 4);
      const want = FLAT_MAPS[key];
      expect(crop).toEqual({
        x: must(want).offset[0],
        y: must(want).offset[1],
        width: 8,
        height: 8,
      });
    });
  }

  test("integer padding extends every side and keeps the lattice", () => {
    const crop = cropBounds(cellCorners(), origin, cameraBasis(0, 0), 4, 3);
    expect(crop).toEqual({ x: -3, y: -11, width: 14, height: 14 });
  });

  test("a shifted pose keeps the registration instead of recentering", () => {
    const crop = cropBounds(
      cellCorners([1, 0, 0]),
      origin,
      cameraBasis(0, 0),
      4,
    );
    expect(crop).toEqual({ x: 4, y: -8, width: 8, height: 8 });
  });

  test("pixels per unit scales the same unit faces", () => {
    const crop = cropBounds(cellCorners(), origin, cameraBasis(0, 0), 8);
    expect(crop).toEqual({ x: 0, y: -16, width: 16, height: 16 });
  });

  test("fractional and negative origins floor and ceil on the common lattice", () => {
    // Points from -0.3 to 0.55 units at 4 px/unit: -1.2 .. 2.2 px
    const pts: [number, number, number][] = [
      [-0.3, 0, 0],
      [0.55, 0.1, 0],
    ];
    expect(cropBounds(pts, origin, cameraBasis(0, 0), 4)).toEqual({
      x: -2,
      y: -1,
      width: 5,
      height: 1,
    });
    expect(cropBounds(pts, [1.5, 0, 0], cameraBasis(0, 0), 4)?.x).toBe(-8);
  });

  test("float noise on an exact lattice line does not add a pixel", () => {
    const noisy = 2 + 3e-6;
    const crop = cropBounds(
      [
        [0, 0, 0],
        [noisy, 1, 0],
      ],
      origin,
      cameraBasis(0, 0),
      4,
    );
    expect(crop?.width).toBe(8);
  });

  test("no geometry or non-finite input yields null, never NaN dimensions", () => {
    expect(cropBounds([], origin, cameraBasis(0, 0), 4)).toBeNull();
    expect(
      cropBounds([[Number.NaN, 0, 0]], origin, cameraBasis(0, 0), 4),
    ).toBeNull();
    expect(cropBounds([[0, 0, 0]], origin, cameraBasis(0, 0), 4)).toBeNull();
  });

  test("depth extent along C", () => {
    expect(depthExtent(cellCorners(), origin, cameraBasis(0, 0))).toEqual({
      min: 0,
      max: 2,
    });
    expect(depthExtent(cellCorners(), origin, cameraBasis(180, 0))).toEqual({
      min: -2,
      max: 0,
    });
  });

  test("orientation views are front, left, back, right at 0, 90, 180, 270", () => {
    expect(ORIENTATION_VIEWS.map((v) => [v.name, v.azimuth])).toEqual([
      ["front", 0],
      ["left", 90],
      ["back", 180],
      ["right", 270],
    ]);
  });
});
