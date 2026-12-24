// The M0025 A1 terrain references: occupied geometry of the stepped meadow and of the escarpment
// (elevations, exposed sides, approach, stair dimensions and clearance, seams, attachment frames
// and joints) read from the resolved pieces, against values computed here.
import { describe, expect, test } from "bun:test";
import {
  GRID,
  HEIGHT_MAP,
  heightOf,
  meadow_columns,
  ROUTE,
  STONES,
} from "../../../productions/terrain_reference/grid/meadow";
import {
  escarpment_modules,
  MODULES,
} from "../../../productions/terrain_reference/rock/escarpment";
import type { ModelRef } from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import { overlaps, rotVec, type V3 } from "../../../src/authoring/spatial";
import { must, repoRegistry } from "./helpers";

const build = async (asset: { model: unknown }) =>
  author(await repoRegistry(), { use: asset.model as ModelRef, name: "r" });
type Built = Awaited<ReturnType<typeof build>>;

/** Occupied 10 cm cells with the owning child, asserting that no cell is filled twice. */
function cells(a: Built): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of a.flat.pieces) {
    const owner = p.component.split("/")[1] as string;
    const { min, max } = p.box;
    for (let x = min[0]; x < max[0]; x += 10)
      for (let y = min[1]; y < max[1]; y += 10)
        for (let z = min[2]; z < max[2]; z += 10) {
          const key = `${x},${y},${z}`;
          expect(out.get(key), `${key} filled twice`).toBeUndefined();
          out.set(key, owner);
        }
  }
  return out;
}

const frameAt = (a: Built, ref: string): number[] => {
  const r = must(
    a.flat.regions.find((x) => x.ref === ref),
    ref,
  );
  return [...r.frame.t];
};

/** World point of a region's cell (0, 0) lower corner and its outward normal. */
const facing = (a: Built, ref: string): V3 => {
  const r = must(
    a.flat.regions.find((x) => x.ref === ref),
    ref,
  );
  return rotVec(r.frame.r, [0, 0, 1]);
};

describe("stepped meadow", () => {
  test("columns have the mapped heights, one turf layer on top and no overlap", async () => {
    const a = await build(meadow_columns);
    const filled = cells(a);
    expect(GRID).toHaveLength(144);
    expect(Math.max(...GRID.map((c) => heightOf(c.col, c.row)))).toBe(300);
    for (const { col, row } of GRID) {
      const h = 50 * (Number(HEIGHT_MAP[row]?.[col]) + 1);
      for (let x = col * 100; x < (col + 1) * 100; x += 10)
        for (let z = row * 100; z < (row + 1) * 100; z += 10) {
          expect(filled.has(`${x},0,${z}`)).toBe(true);
          expect(filled.has(`${x},${h - 10},${z}`)).toBe(true);
          // only an authored stone of a neighbor may stand above the column's own foot
          if (filled.get(`${x},${h},${z}`) !== undefined)
            expect(filled.get(`${x},${h},${z}`)).not.toBe(`c${col}_r${row}`);
        }
    }
    // turf material only in the top 10 cm of its own column
    for (const p of a.flat.pieces) {
      const owner = p.component.split("/")[1] as string;
      const [col, row] = owner.slice(1).split("_r").map(Number) as [
        number,
        number,
      ];
      const turf = p.material === "#607C40";
      if (turf)
        expect([p.box.min[1], p.box.max[1]]).toEqual([
          heightOf(col, row) - 10,
          heightOf(col, row),
        ]);
    }
  });

  test("side appearance stops at the neighbor's height", async () => {
    const a = await build(meadow_columns);
    let sides = 0;
    for (const region of a.flat.regions) {
      if (region.spec.kind !== "planar_region") continue;
      const owner = region.ref.split("/")[1]?.split(":")[0] as string;
      const [col, row] = owner.slice(1).split("_r").map(Number) as [
        number,
        number,
      ];
      const n = facing(a, region.ref).map((v) => Math.round(v));
      if (n[1] === 1) continue;
      const neighbor = heightOf(col + (n[0] as number), row + (n[2] as number));
      // a stone stands on its own side's foot, which its other faces share
      if (STONES.some((s) => s.col === col && s.row === row)) continue;
      expect(region.frame.t[1]).toBeGreaterThanOrEqual(neighbor);
      sides++;
    }
    expect(sides).toBeGreaterThan(100);
  });

  test("the approach climbs from the front edge in steps of at most 50 cm", () => {
    const visited: number[] = [];
    ROUTE.slice(1).forEach((b, i) => {
      const a = ROUTE[i] as readonly [number, number];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
      for (let k = 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n;
        const z = a[1] + ((b[1] - a[1]) * k) / n;
        visited.push(
          heightOf(Math.floor(x / 100), Math.floor(Math.min(z, 1199) / 100)),
        );
      }
    });
    expect(visited[0]).toBe(50);
    expect(visited.at(-1)).toBe(300);
    for (let i = 1; i < visited.length; i++)
      expect(
        Math.abs((visited[i] as number) - (visited[i - 1] as number)),
      ).toBeLessThanOrEqual(50);
  });
});

describe("escarpment", () => {
  test("seven modules occupy disjoint cells above a ground apron", async () => {
    const a = await build(escarpment_modules);
    const owners = new Set(cells(a).values());
    expect([...owners].sort()).toEqual([...MODULES].sort());
    for (const [i, x] of a.flat.pieces.entries())
      for (const y of a.flat.pieces.slice(i + 1))
        if (x.component !== y.component)
          expect(overlaps(x.box, y.box)).toBe(false);
  });

  test("attachment frames meet and the stair lands on the plateau", async () => {
    const a = await build(escarpment_modules);
    expect(frameAt(a, "r/cliff_a:end")).toEqual([260, 240, 0]);
    expect(frameAt(a, "r/cliff_b:start")).toEqual([260, 240, 0]);
    expect(frameAt(a, "r/cliff_b:end")).toEqual([600, 240, 0]);
    expect(frameAt(a, "r/cliff_return:start")).toEqual([600, 240, 0]);
    expect(frameAt(a, "r/cliff_b:landing")).toEqual([450, 240, 300]);
    expect(frameAt(a, "r/stair:top")).toEqual([450, 240, 300]);
    expect(frameAt(a, "r/terrace:rear")).toEqual([0, 0, 300]);
  });

  test("twelve 20 x 40 cm level treads, 140 cm clear, with nothing above them", async () => {
    const filled = cells(await build(escarpment_modules));
    for (let step = 1; step <= 12; step++) {
      const top = 20 * step;
      const z0 = 780 - 40 * step;
      for (let x = 380; x < 520; x += 10)
        for (let z = z0; z < z0 + 40; z += 10) {
          expect(filled.get(`${x},${top - 10},${z}`)).toBe("stair");
          for (let y = top; y < top + 220; y += 10)
            expect(filled.has(`${x},${y},${z}`)).toBe(false);
        }
    }
    // the landing: plateau directly behind the top tread, open above
    for (let x = 380; x < 520; x += 10) {
      expect(filled.get(`${x},230,290`)).toBe("cliff_b");
      expect(filled.has(`${x},240,290`)).toBe(false);
    }
  });

  test("both neighbors state the same profile at the seams", async () => {
    const filled = cells(await build(escarpment_modules));
    const depth = (x: number, y: number): number => {
      let z = 0;
      while (filled.has(`${x},${y},${z}`)) z += 10;
      return z;
    };
    for (let y = 0; y < 240; y += 10) {
      const nominal = [300, 280, 290, 300][Math.floor(y / 60)] as number;
      for (const x of [240, 250, 260, 270, 580, 590, 600, 610]) {
        // the terrace continues the cliff foot without a gap on the left
        expect(depth(x, y)).toBeGreaterThanOrEqual(nominal);
        if (y >= 100) expect(depth(x, y)).toBe(nominal);
      }
    }
  });

  test("the terrace meets the cliff face without gaps", async () => {
    const filled = cells(await build(escarpment_modules));
    for (let x = 0; x < 300; x += 10)
      for (let y = 0; y < 40; y += 10)
        // solid from behind the cliff's deepest cleft to the terrace's shortest front
        for (let z = 240; z < 450; z += 10)
          expect(filled.has(`${x},${y},${z}`), `${x},${y},${z}`).toBe(true);
  });
});
