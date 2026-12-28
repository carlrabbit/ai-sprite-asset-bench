// M0028 landscape kit: the joins and support regions the inventory promises, checked against the
// authored solids (10 cm cells). Production behaviour itself is verified by native production.

import { beforeAll, describe, expect, test } from "bun:test";
import {
  AZIMUTH,
  ELEVATION,
  LATTICE_METRES,
  PIXELS_PER_METRE,
} from "../../productions/landscape/view";
import { registerAuthorModule } from "../../src/author/load";
import { validateProfile } from "../../src/preview/projection";

interface Piece {
  readonly minCm: readonly [number, number, number];
  readonly sizeCm: readonly [number, number, number];
  readonly material: string;
}
interface Spec {
  readonly children: readonly {
    readonly use: { readonly spec: { readonly pieces: readonly Piece[] } };
  }[];
  readonly regions?: readonly Region[];
}
interface Region {
  readonly id: string;
  readonly role: string;
  readonly positionCm: readonly [number, number, number];
  readonly sizeCm?: readonly number[];
}

let entries: readonly { id: string; family: string; build: () => unknown }[];
const cache = new Map<
  string,
  { cells: Map<string, string>; regions: Region[] }
>();

beforeAll(async () => {
  registerAuthorModule();
  entries = (await import("../../productions/landscape/catalogue")).ENTRIES;
});

function solid(id: string) {
  let found = cache.get(id);
  if (!found) {
    const entry = entries.find((e) => e.id === id);
    if (!entry) throw new Error(`no entry ${id}`);
    const { spec } = (entry.build() as { model: { spec: Spec } }).model;
    const cells = new Map<string, string>();
    for (const child of spec.children)
      for (const p of child.use.spec.pieces)
        for (let x = 0; x < p.sizeCm[0]; x += 10)
          for (let y = 0; y < p.sizeCm[1]; y += 10)
            for (let z = 0; z < p.sizeCm[2]; z += 10)
              cells.set(
                `${p.minCm[0] + x},${p.minCm[1] + y},${p.minCm[2] + z}`,
                p.material,
              );
    found = { cells, regions: [...(spec.regions ?? [])] };
    cache.set(id, found);
  }
  return found;
}

/** Top material along one edge of a ground tile, ordered by increasing x or z. */
function edge(id: string, side: "north" | "south" | "west" | "east"): string {
  const { cells } = solid(id);
  return Array.from({ length: 20 }, (_, i) => {
    const at = -100 + i * 10;
    const [x, z] = {
      north: [at, -100],
      south: [at, 90],
      west: [-100, at],
      east: [90, at],
    }[side] as [number, number];
    return cells.get(`${x},-10,${z}`);
  }).join();
}

describe("M0028 landscape kit", () => {
  test("the common view keeps 50 cm steps on whole pixels", () => {
    const g = LATTICE_METRES;
    const found = validateProfile(
      {
        pixelsPerUnit: PIXELS_PER_METRE,
        elevation: ELEVATION,
        azimuth: AZIMUTH,
      },
      { x: g, z: g, y: g },
    );
    expect(found.compatible).toBe(true);
    expect(found.axes.x.integer).toEqual([11, -7]);
    expect(found.axes.y?.integer).toEqual([0, -12]);
    expect(found.axes.z.integer).toEqual([11, 7]);
  });

  test("package identities are unique and path safe", () => {
    const ids = entries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9_]+$/);
  });

  test("every 2 m ground edge is one material or splits exactly at its midpoint", () => {
    const tiles = entries.filter(
      (e) => e.family === "ground" && !e.id.endsWith("_400"),
    );
    for (const { id } of tiles)
      for (const side of ["north", "south", "west", "east"] as const) {
        const colors = edge(id, side).split(",");
        expect(new Set(colors.slice(0, 10)).size).toBe(1);
        expect(new Set(colors.slice(10)).size).toBe(1);
      }
  });

  test("straight, corner and inner tiles of a bay share their edges", () => {
    const pairs = [
      ["earth_sand_corner_r180", "south", "earth_sand_inner_r0", "north"],
      ["earth_sand_straight_r90", "east", "earth_sand_inner_r0", "west"],
      ["earth_sand_corner_r180", "east", "earth_sand_straight_r90", "west"],
      ["earth_sand_inner_r0", "east", "ground_sand_a", "west"],
      ["earth_sand_corner_r90", "south", "earth_sand_inner_r270", "north"],
    ] as const;
    for (const [a, sa, b, sb] of pairs) expect(edge(a, sa)).toBe(edge(b, sb));
  });

  test("second interiors differ inside and keep the same edges", () => {
    const second = entries.filter((e) => /_straight_r\d+_b$/.test(e.id));
    expect(second.length).toBe(12);
    for (const { id } of second) {
      const base = id.slice(0, -2);
      for (const side of ["north", "south", "west", "east"] as const)
        expect(edge(id, side)).toBe(edge(base, side));
      const layout = (name: string) =>
        JSON.stringify([...solid(name).cells].sort());
      expect(layout(id)).not.toBe(layout(base));
    }
  });

  test("neighbouring tiles of the ground expanse share every edge", async () => {
    const { EXPANSE, EXPANSE_TILES } = await import(
      "../../productions/landscape/compositions"
    );
    const at = (i: number, k: number) =>
      EXPANSE.placements[k * EXPANSE_TILES.x + i]?.[0] as string;
    for (let k = 0; k < EXPANSE_TILES.z; k++)
      for (let i = 0; i < EXPANSE_TILES.x; i++) {
        if (i + 1 < EXPANSE_TILES.x)
          expect(edge(at(i, k), "east")).toBe(edge(at(i + 1, k), "west"));
        if (k + 1 < EXPANSE_TILES.z)
          expect(edge(at(i, k), "south")).toBe(edge(at(i, k + 1), "north"));
      }
  });

  test("joining sides of escarpment sections carry the identical cross section", () => {
    const section = (id: string, x: number) =>
      [...solid(id).cells.keys()]
        .map((k) => k.split(",").map(Number) as [number, number, number])
        .filter((c) => c[0] === x)
        .map((c) => `${c[1]},${c[2]}`)
        .sort()
        .join(";");
    const reference = section("cliff_a", -200);
    const left = ["cliff_a", "cliff_b", "cliff_path"];
    for (const id of [...left, "cliff_return_right", "cliff_end_right"])
      expect(section(id, -200)).toBe(reference);
    for (const id of [...left, "cliff_return_left", "cliff_end_left"])
      expect(section(id, 190)).toBe(reference);
    const tall = section("cliff_tall_a", -200);
    expect(tall).not.toBe(reference);
    expect(section("cliff_tall_a", 190)).toBe(tall);
    expect(section("cliff_tall_b", -200)).toBe(tall);
    expect(section("cliff_tall_b", 190)).toBe(tall);
  });

  test("every support face is fully backed by solid and clear above", () => {
    for (const { id } of entries) {
      const { cells, regions } = solid(id);
      for (const r of regions.filter((r) => r.role === "support_face")) {
        const [x0, y, z1] = r.positionCm;
        const [w, d] = r.sizeCm as [number, number];
        const bad: string[] = [];
        for (let x = x0; x < x0 + w; x += 10)
          for (let z = z1 - d; z < z1; z += 10)
            if (
              !cells.has(`${x},${y - 10},${z}`) ||
              cells.has(`${x},${y},${z}`)
            )
              bad.push(`${x},${z}`);
        expect({ id, region: r.id, bad }).toEqual({
          id,
          region: r.id,
          bad: [],
        });
      }
    }
  });
});
