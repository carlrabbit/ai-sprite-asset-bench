// M0028-A2 lattice arithmetic. The production behaviour itself is measured natively by
// productions/raster_lab (see RASTER-COMPOSITION.md).

import { describe, expect, test } from "bun:test";
import {
  CANDIDATES,
  isLattice,
  search,
  tieFree,
} from "../../productions/raster_lab/lattice";
import { cameraBasis, project } from "../../src/preview/camera";

const by = (key: string) => {
  const c = CANDIDATES.find((x) => x.key === key);
  if (!c) throw new Error(key);
  return c;
};

describe("M0028 raster lattice", () => {
  test("the current profile has no lattice at any module step", () => {
    for (const g of [0.1, 0.5, 1, 2, 4])
      expect(isLattice(by("base"), g)).toBe(false);
  });

  test("candidates have the lattices they are named for", () => {
    expect(isLattice(by("h1"), 1)).toBe(true);
    expect(isLattice(by("h1"), 0.5)).toBe(false);
    expect(isLattice(by("h05"), 0.5)).toBe(true);
    expect(isLattice(by("h05"), 0.5, 0.5)).toBe(false);
    expect(isLattice(by("hv05"), 0.5, 0.5)).toBe(true);
    expect(isLattice(by("v10"), 1, 0.1)).toBe(true);
    expect(isLattice(by("tf50"), 0.5)).toBe(true);
    expect(isLattice(by("tf100"), 1)).toBe(true);
  });

  test("odd over odd slopes can tie, one even term cannot", () => {
    for (const key of ["h05", "tf50", "tf100"])
      expect(tieFree(by(key), 1)).toBe(true);
    for (const key of ["h1", "hv05", "v10"])
      expect(tieFree(by(key), 1)).toBe(false);
  });

  test("no profile with an exact vertical step is tie free", () => {
    for (const [g, v] of [
      [1, 1],
      [0.5, 0.5],
      [1, 0.5],
      [1, 0.1],
    ] as const)
      for (const f of search(g, v, [16, 200], [1, 89]))
        expect(tieFree({ pixelsPerUnit: f.ppu, elevation: f.e }, g)).toBe(
          false,
        );
  });
});

describe("M0028 lattice origins", () => {
  test("negative and distant grid origins project onto whole pixels", () => {
    const c = by("tf50");
    const basis = cameraBasis(315, c.elevation);
    for (let i = -80; i <= 80; i += 7)
      for (let k = -80; k <= 80; k += 3) {
        const p = project(
          [i * 0.5, 0, k * 0.5],
          [0, 0, 0],
          basis,
          c.pixelsPerUnit,
        );
        expect(Math.abs(p.x - Math.round(p.x))).toBeLessThan(1e-9);
        expect(Math.abs(p.y - Math.round(p.y))).toBeLessThan(1e-9);
      }
  });
});
