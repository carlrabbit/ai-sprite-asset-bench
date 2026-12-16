import { describe, expect, test } from "bun:test";
import {
  bundleOf,
  fill,
  geometry,
  material,
  point,
  remove,
} from "../../../src/author/index";
import { type Bundle, compileBundle, type OfKind } from "../../../src/domain";
import { cuboidPhysical, decomposeCuboids } from "../../../src/realize/cuboids";
import { voxelSeed } from "../../fixtures/realization/seeds";
import { near } from "./helpers";

function geometryOf(bundle: Bundle, name: string) {
  const r = compileBundle(bundle);
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
  const g = r.model.ofKind("geometry").find((x) => x.name === name);
  if (!g?.volume) throw new Error(`no geometry ${name}`);
  return g as OfKind<"geometry"> & {
    volume: NonNullable<OfKind<"geometry">["volume"]>;
  };
}

/** Independent reconstruction: every box cell, with its material, counted once. */
function reconstruct(boxes: ReturnType<typeof decomposeCuboids>): string[] {
  const keys: string[] = [];
  for (const b of boxes)
    for (let z = b.lo[2]; z < b.hi[2]; z++)
      for (let y = b.lo[1]; y < b.hi[1]; y++)
        for (let x = b.lo[0]; x < b.hi[0]; x++)
          keys.push(`${x},${y},${z}=${b.material.id}`);
  return keys.sort();
}

describe("cuboid decomposition", () => {
  test("a solid 3x3x3 block is exactly one box with half-open bounds", () => {
    const g = geometryOf(voxelSeed(), "solid");
    const boxes = decomposeCuboids(g.volume);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]?.lo).toEqual([0, 0, 0]);
    expect(boxes[0]?.hi).toEqual([3, 3, 3]);
    expect(boxes[0]?.material.id).toBe("geometry.ts#red");
    const p = cuboidPhysical(boxes[0] as never, g.volume);
    expect(p.lo).toEqual([0, 0, 0]);
    near(p.hi, [0.3, 0.3, 0.3]);
  });

  test("mixed volume: exact cell/material cover, equal-RGB materials stay distinct", () => {
    const g = geometryOf(voxelSeed(), "mixed");
    const boxes = decomposeCuboids(g.volume);
    expect(reconstruct(boxes)).toEqual(g.volume.cellKeys());
    expect(reconstruct(boxes)).toHaveLength(6);
    const ids = new Set(boxes.map((b) => b.material.id));
    expect([...ids].sort()).toEqual([
      "geometry.ts#blue",
      "geometry.ts#red",
      "geometry.ts#same_red",
    ]);
    // same RGB, different identity: never joined
    const red = g.volume.get(0, 0, 0);
    const same = g.volume.get(1, 1, 0);
    expect(red?.color).toBe(same?.color);
    expect(red?.id).not.toBe(same?.id);
    for (const b of boxes) expect(b.material.id).not.toBe("");
  });

  test("physical bounds subtract the origin after dividing by density", () => {
    const g = geometryOf(voxelSeed(), "mixed");
    const boxes = decomposeCuboids(g.volume);
    const blue = boxes.find((b) =>
      b.material.id.endsWith("#blue"),
    ) as (typeof boxes)[number];
    const p = cuboidPhysical(blue, g.volume);
    // cell (1,1,1) of 10 cm, origin (0.25,0.5,0.75)
    near(p.lo, [-0.15, -0.4, -0.65]);
    near(p.hi, [-0.05, -0.3, -0.55]);
  });

  test("empty volume has no boxes; repeated calls are identical", () => {
    const g = geometryOf(voxelSeed(), "empty");
    expect(decomposeCuboids(g.volume)).toEqual([]);
    const m = geometryOf(voxelSeed(), "mixed");
    expect(decomposeCuboids(m.volume)).toEqual(decomposeCuboids(m.volume));
  });

  test("hollow shell and sparse cells: no overlap, no lost or extra cells", () => {
    const a = material("a", "#111111");
    const b = material("b", "#222222");
    // 25 cm cells (the grid of the original density-4 fixture)
    const grid = (
      key: string,
      size: [number, number, number],
      operations: Parameters<typeof geometry>[0]["operations"],
    ) => geometry({ key, size, cellCm: 10, operations });
    const files = bundleOf("m.ts", [
      grid(
        "hollow",
        [4, 4, 4],
        [fill(a), remove({ from: [1, 1, 1], to: [2, 2, 2] })],
      ),
      grid(
        "sparse",
        [5, 3, 2],
        [
          point(a, [0, 0, 0]),
          point(b, [4, 2, 1]),
          point(a, [2, 1, 0]),
          point(a, [3, 1, 0]),
        ],
      ),
      grid(
        "striped",
        [4, 2, 1],
        [
          fill(a, { from: [0, 0, 0], to: [1, 1, 0] }),
          fill(b, { from: [2, 0, 0], to: [3, 1, 0] }),
        ],
      ),
    ]);
    for (const name of ["hollow", "sparse", "striped"]) {
      const g = geometryOf(files, name);
      const boxes = decomposeCuboids(g.volume);
      const cover = reconstruct(boxes);
      expect(cover).toEqual(g.volume.cellKeys());
      expect(new Set(cover).size).toBe(cover.length);
      for (const b of boxes)
        for (let i = 0; i < 3; i++)
          expect(b.hi[i] as number).toBeGreaterThan(b.lo[i] as number);
    }
    // 4x4x4 shell minus 2x2x2: greedy planes give 1 + 2 + 1 style cover but never one box
    expect(
      decomposeCuboids(geometryOf(files, "hollow").volume).length,
    ).toBeGreaterThan(1);
    // deterministic stable order: first box starts at the first occupied cell in x-fastest scan
    const sp = decomposeCuboids(geometryOf(files, "sparse").volume);
    expect(sp[0]?.lo).toEqual([0, 0, 0]);
    expect(sp.map((b) => b.lo.join(","))).toEqual(["0,0,0", "2,1,0", "4,2,1"]);
    expect(sp[1]?.hi).toEqual([4, 2, 1]);
  });
});
