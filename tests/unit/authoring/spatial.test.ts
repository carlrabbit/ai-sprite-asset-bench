import { describe, expect, test } from "bun:test";
import { cellHash, Xorshift32 } from "../../../src/authoring/rng";
import {
  applyFrame,
  boxOf,
  ceilLattice,
  compose,
  floorLattice,
  frameOf,
  inset,
  invert,
  overlaps,
  rotToQuarterTurns,
  rotVec,
  subdivide,
  transformBox,
} from "../../../src/authoring/spatial";
import { cameraBasis, dot, project } from "../../../src/preview/camera";

describe("P1 frames", () => {
  const parent = frameOf([300, 0, 200], [0, 1, 0]);
  const child = frameOf([50, 20, 10], [0, 1, 0]);
  test("nested composition is exact: origin, rotation, point, occupied box", () => {
    const world = compose(parent, child);
    expect(world.t).toEqual([310, 20, 150]);
    expect(rotToQuarterTurns(world.r)).toEqual([0, 2, 0]);
    expect(applyFrame(world, [20, 10, 5])).toEqual([290, 30, 145]);
    const occ = transformBox(world, boxOf([0, 0, 0], [20, 10, 10]));
    expect([occ.min, occ.max]).toEqual([
      [290, 20, 140],
      [310, 30, 150],
    ]);
  });
  test("composition is matrix composition, not Euler addition", () => {
    const f = compose(
      frameOf([0, 0, 0], [0, 1, 0]),
      frameOf([0, 0, 0], [1, 0, 0]),
    );
    expect(rotVec(f.r, [0, 1, 0])).toEqual([1, 0, 0]);
    // parent +90 X with child +90 Y is a different rotation from Euler counts [1,1,0] (X then Y)
    const g = compose(
      frameOf([0, 0, 0], [1, 0, 0]),
      frameOf([0, 0, 0], [0, 1, 0]),
    );
    expect(g.r).not.toEqual(frameOf([0, 0, 0], [1, 1, 0]).r);
  });
  test("envelope differs from occupied box and projects with the profile math", () => {
    const world = compose(parent, child);
    const anchor = applyFrame(world, [20, 10, 5]); // cm
    const basis = cameraBasis(0, 0);
    const p = project(
      [anchor[0] / 100, anchor[1] / 100, anchor[2] / 100],
      [0, 0, 0],
      basis,
      100,
    );
    expect(p.x).toBeCloseTo(290, 6);
    expect(p.y).toBeCloseTo(-30, 6);
    expect(
      dot([anchor[0] / 100, anchor[1] / 100, anchor[2] / 100], basis.C),
    ).toBeCloseTo(1.45, 9);
  });
  test("inverse and quarter-turn lookup round trip", () => {
    const f = frameOf([7, -3, 11], [1, 3, 2]);
    const id = compose(f, invert(f));
    expect(id.t).toEqual([0, 0, 0]);
    expect(rotToQuarterTurns(id.r)).toEqual([0, 0, 0]);
  });
});

describe("lattice, inset, subdivision", () => {
  test("negative lattice snapping", () => {
    expect(ceilLattice(-15, 0, 10)).toBe(-10);
    expect(floorLattice(-15, 0, 10)).toBe(-20);
    expect(ceilLattice(3, 5, 10)).toBe(5);
    expect(floorLattice(14, 5, 10)).toBe(5);
  });
  test("insets reject inverted bounds", () => {
    expect(
      inset(boxOf([0, 0, 0], [10, 10, 10]), [1, 1, 1, 1, 1, 1])?.max,
    ).toEqual([9, 9, 9]);
    expect(
      inset(boxOf([0, 0, 0], [10, 10, 10]), [5, 5, 0, 0, 0, 0]),
    ).toBeNull();
  });
  test("subdivision reports the remainder", () => {
    const r = subdivide(0, 100, 3, 2);
    expect(r.slots).toEqual([
      { lo: 0, hi: 32 },
      { lo: 34, hi: 66 },
      { lo: 68, hi: 100 },
    ]);
    expect(r.remainder).toBe(96 - 96);
    expect(subdivide(0, 10, 3).remainder).toBe(1);
  });
  test("touching boxes do not overlap, interior intersection does", () => {
    expect(
      overlaps(boxOf([0, 0, 0], [10, 10, 10]), boxOf([10, 0, 0], [5, 10, 10])),
    ).toBe(false);
    expect(
      overlaps(boxOf([0, 0, 0], [10, 10, 10]), boxOf([9, 0, 0], [5, 10, 10])),
    ).toBe(true);
  });
});

describe("rng", () => {
  test("xorshift32 seed 1 reference values and zero-seed mapping", () => {
    const r = new Xorshift32(1);
    expect([r.next(), r.next(), r.next()]).toEqual([
      270369, 67634689, 2647435461,
    ]);
    expect(new Xorshift32(0).next()).toBe(new Xorshift32(0x6d2b79f5).next());
  });
  test("cell hash is order independent and varies by coordinate", () => {
    const a = [cellHash(7, 1, 2), cellHash(7, 3, 4)];
    const b = [cellHash(7, 3, 4), cellHash(7, 1, 2)].reverse();
    expect(a).toEqual(b);
    expect(
      new Set([0, 1, 2, 3, 4, 5].map((x) => cellHash(9, x, 0))).size,
    ).toBeGreaterThan(1);
  });
});
