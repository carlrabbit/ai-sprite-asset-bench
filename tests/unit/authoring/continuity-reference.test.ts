// The M0025 modular references: authored joints and orientations against hand-computed
// coordinates, no overlapping solids, and each module showing its own window of the shared pattern.
import { describe, expect, test } from "bun:test";
import {
  GRASS,
  PATCHES,
  patchPosition,
  paving_combined,
  terrain_combined,
  wall_b_detached,
  wall_b_placed,
  wall_c_placed,
  wall_combined,
} from "../../../productions/continuity_reference/modules";
import type { ModelRef } from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import type { RGB } from "../../../src/authoring/effects";
import { sampleLayers } from "../../../src/authoring/regional";
import { overlaps, rotVec, type V3 } from "../../../src/authoring/spatial";
import { boundFaces, must, repoRegistry } from "./helpers";

const build = async (asset: { model: unknown }) =>
  author(await repoRegistry(), { use: asset.model as ModelRef, name: "r" });
type Built = Awaited<ReturnType<typeof build>>;

const near = (actual: readonly number[], expected: readonly number[]) => {
  expect(actual.length).toBe(expected.length);
  expected.forEach((e, i) => {
    expect(actual[i] as number).toBeCloseTo(e, 9);
  });
};
const region = (a: Built, ref: string) =>
  must(
    a.flat.regions.find((r) => r.ref === ref),
    ref,
  );
/** A region-local point of a region in asset coordinates (cm). */
const at = (a: Built, ref: string, p: V3): V3 => {
  const f = region(a, ref).frame;
  const d = rotVec(f.r, p);
  return [f.t[0] + d[0], f.t[1] + d[1], f.t[2] + d[2]];
};
const normal = (a: Built, ref: string) =>
  rotVec(region(a, ref).frame.r, [0, 0, 1]);
const solids = (a: Built) => a.flat.pieces.map((p) => p.box);
function expectNoOverlap(a: Built): void {
  const boxes = solids(a);
  for (const [i, x] of boxes.entries())
    for (const y of boxes.slice(i + 1)) expect(overlaps(x, y)).toBe(false);
}

/** The color (rrggbb) each bound face shows at a cell of the authored region, by layer id. */
function shown(
  a: Built,
  regionRef: string,
  u: number,
  v: number,
): string | null {
  const layer = must(
    a.appearance.layers.find((l) => l.region === regionRef),
    `layer of ${regionRef}`,
  );
  const UNSET: RGB = [1, 2, 3];
  for (const b of a.appearance.bindings) {
    const own = b.layers.find((l) => l.layer === layer.id);
    if (!own) continue;
    // the region cell's center in the part's frame
    const p = [0, 1, 2].map(
      (k) =>
        (own.origin[k] as number) +
        (own.u[k] as number) * (u + 0.5) +
        (own.v[k] as number) * (v + 0.5),
    ) as unknown as [number, number, number];
    const face = boundFaces(a, b.part, b.face).find((f) =>
      f.rect.min.every((lo, k) => {
        const hi = f.rect.max[k] as number;
        return lo === hi
          ? (p[k] as number) === lo
          : (p[k] as number) >= lo && (p[k] as number) < hi;
      }),
    );
    if (!face) continue;
    const c = sampleLayers(face.layers, p, UNSET);
    return c.map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  return null;
}
const euclid = (a: number, b: number) => ((a % b) + b) % b;
const brick = (u: number, v: number): string =>
  euclid(u - (euclid(Math.floor(v / 10), 2) === 1 ? 10 : 0), 20) < 2 ||
  euclid(v, 10) < 2
    ? "d8c7ad"
    : "a65b42";

describe("wall run", () => {
  test("front edges meet at the authored joints; the corner turns toward +z", async () => {
    const a = await build(wall_combined);
    near(at(a, "r/a:front", [73, 0, 0]), [73, 0, 10]);
    near(at(a, "r/b:front", [0, 0, 0]), [73, 0, 10]);
    near(at(a, "r/b:front", [91, 60, 0]), [164, 60, 10]);
    near(at(a, "r/c:front", [0, 0, 0]), [164, 0, 10]);
    near(at(a, "r/c:front", [67, 60, 0]), [164, 60, 77]);
    near(normal(a, "r/a:front"), [0, 0, 1]);
    near(normal(a, "r/b:front"), [0, 0, 1]);
    near(normal(a, "r/c:front"), [-1, 0, 0]);
    expect(a.flat.bounds).toEqual({ min: [0, 0, 0], max: [174, 60, 77] });
    expectNoOverlap(a);
    // the post fills the square behind the two faces and touches segment b
    const post = must(
      a.flat.pieces.find((p) => p.key === "post"),
      "post",
    );
    expect(post.box).toEqual({ min: [164, 0, 0], max: [174, 60, 10] });
  });
  test("a module produced alone keeps its place in the run", async () => {
    const all = await build(wall_combined);
    for (const [asset, name] of [
      [wall_b_placed, "b"],
      [wall_c_placed, "c"],
    ] as const) {
      const one = await build(asset);
      expect(one.flat.pieces.map((p) => p.box)).toEqual(
        all.flat.pieces
          .filter((p) => p.component === `r/${name}`)
          .map((p) => p.box),
      );
    }
  });
  test("each segment shows its window of one brick field, up to the corner and past it", async () => {
    const a = await build(wall_combined);
    for (const [name, from, length] of [
      ["a", 0, 73],
      ["b", 73, 91],
      ["c", 164, 67],
    ] as const)
      for (let v = 0; v < 60; v += 1)
        for (let u = 0; u < length; u += 1)
          expect(shown(a, `r/${name}:front`, u, v)).toBe(brick(from + u, v));
  });
  test("a detached segment turned by 12, 25 and 8 degrees keeps the same bound cells", async () => {
    const whole = await build(wall_b_placed);
    const turned = await build(wall_b_detached);
    expect(turned.appearance.layers.map((l) => l.cells)).toEqual(
      whole.appearance.layers.map((l) => l.cells),
    );
    for (let v = 0; v < 60; v += 7)
      for (let u = 0; u < 91; u += 3)
        expect(shown(turned, "r/segment:front", u, v)).toBe(brick(73 + u, v));
    const n = normal(turned, "r/segment:front");
    expect(n.every((x) => Math.abs(x) > 0.05 && Math.abs(x) < 0.99)).toBe(true);
  });
});

describe("terrain run", () => {
  test("the slabs share their top edge and the second rises 30 degrees", async () => {
    const a = await build(terrain_combined);
    const flat = "r/flat:top";
    const incline = "r/incline:top";
    // top regions: U along the run, V toward -z, origin on the far (+z) edge
    near(at(a, flat, [80, 0, 0]), [80, 0, 60]);
    near(at(a, flat, [80, 60, 0]), [80, 0, 0]);
    near(at(a, incline, [0, 0, 0]), [80, 0, 60]);
    near(at(a, incline, [0, 60, 0]), [80, 0, 0]);
    const c = Math.cos(Math.PI / 6);
    near(at(a, incline, [70, 0, 0]), [80 + 70 * c, 35, 60]);
    near(normal(a, flat), [0, 1, 0]);
    near(normal(a, incline), [-0.5, c, 0]);
    expectNoOverlap(a);
  });
  test("both tops bind their own offset of one variation field", async () => {
    const a = await build(terrain_combined);
    const layers = a.appearance.report.layers.map((l) => [
      l.region,
      l.marked,
      l.faces,
    ]);
    expect(layers).toEqual([
      ["r/flat:top", 4800, 1],
      ["r/incline:top", 4200, 1],
    ]);
    // feature [9,7] straddles the joint at u = 80: one color on both sides of it
    for (const v of [0, 6, 7, 20, 59]) {
      const left = shown(a, "r/flat:top", 79, v);
      expect(left).toBe(shown(a, "r/incline:top", 0, v));
      expect(GRASS.palette.map((p) => p.slice(1).toLowerCase())).toContain(
        left as string,
      );
    }
  });
});

describe("paving", () => {
  test("patches tile the area and show one checker field", async () => {
    const a = await build(paving_combined);
    expect(a.flat.bounds).toEqual({ min: [0, -5, 0], max: [60, 0, 50] });
    expectNoOverlap(a);
    for (const [name, p] of Object.entries(PATCHES)) {
      const ref = `r/${name}:top`;
      // the region origin lies at pattern (p.u, p.v): x = u, z = 50 - v
      near(at(a, ref, [0, 0, 0]), [p.u, 0, 50 - p.v]);
      expect(patchPosition(name as keyof typeof PATCHES)[2]).toBe(
        50 - p.v - p.depth,
      );
      for (let v = 0; v < p.depth; v++)
        for (let u = 0; u < p.width; u++)
          expect(shown(a, ref, u, v)).toBe(
            euclid(
              Math.floor((p.u + u) / 7) + Math.floor((p.v + v) / 11),
              2,
            ) === 0
              ? "a39b8c"
              : "77736b",
          );
    }
  });
});
