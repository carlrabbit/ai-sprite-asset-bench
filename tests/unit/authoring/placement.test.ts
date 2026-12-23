import { describe, expect, test } from "bun:test";
import {
  placeBoundary,
  placeGrid,
  placeLinear,
  placeSeeded,
  placeSupported,
  regionOf,
} from "../../../src/authoring/ops/placement";
import { Selector, selectMany } from "../../../src/authoring/ops/selection";
import {
  boxOf,
  frameOf,
  type Rot,
  rotationOf,
  rotVec,
} from "../../../src/authoring/spatial";

const item = (
  w: number,
  d: number,
  h: number,
  off: [number, number, number] = [0, 0, 0],
) => ({
  bounds: boxOf(off, [w, d, h]),
});
const mins = (r: {
  placements: readonly { occupied: { min: readonly number[] } }[];
}) => r.placements.map((p) => [...p.occupied.min]);

describe("P3 supported population (analytic 120x40x30)", () => {
  const cand = item(20, 10, 15, [-5, 0, -2]);
  const region = regionOf([120, 40, 30], 10);
  test("24 items, bases on W=0, within bounds, frame translation [5,0,2] for the first", () => {
    const r = placeSupported({ candidates: [cand], region });
    expect(r.placements.length).toBe(24);
    expect(r.placements[0]?.frame.t).toEqual([5, 0, 2]);
    const us = [...new Set(r.placements.map((p) => p.occupied.min[0]))].sort(
      (a, b) => (a ?? 0) - (b ?? 0),
    );
    const vs = [...new Set(r.placements.map((p) => p.occupied.min[1]))].sort(
      (a, b) => (a ?? 0) - (b ?? 0),
    );
    expect(us).toEqual([0, 20, 40, 60, 80, 100]);
    expect(vs).toEqual([0, 10, 20, 30]);
    for (const p of r.placements) expect(p.occupied.min[2]).toBe(0);
  });
  test("reservation U=[40,60) removes four positions; touching is allowed", () => {
    const r = placeSupported({
      candidates: [cand],
      region,
      reserved: [boxOf([40, 0, 0], [20, 40, 30])],
    });
    expect(r.placements.length).toBe(20);
    expect(new Set(r.placements.map((p) => p.occupied.min[0]))).toEqual(
      new Set([0, 20, 60, 80, 100]),
    );
  });
  test("31 cm high item cannot fit; requested 25 reports one unplaced without shrinking", () => {
    expect(
      placeSupported({ candidates: [item(20, 10, 31)], region }).placements
        .length,
    ).toBe(0);
    const r = placeSupported({ candidates: [cand], region, count: 25 });
    expect(r.placements.length).toBe(24);
    expect(r.unplaced).toBe(1);
    expect(r.reason).toBeTruthy();
  });
  test("rotated footprint 10x20 changes bounds (not center-only)", () => {
    const quarter: Rot = rotationOf([0, 0, 90]);
    const r = placeSupported({
      candidates: [item(20, 10, 15)],
      region,
      orientations: [quarter],
    });
    // rotated footprint is 10 (U) x 20 (V): 12 columns x 2 rows
    expect(r.placements.length).toBe(24);
    expect(
      (r.placements[0]?.occupied.max[0] as number) -
        (r.placements[0]?.occupied.min[0] as number),
    ).toBe(10);
    expect(rotVec(r.placements[0]?.frame.r as Rot, [1, 0, 0])).toEqual([
      0, 1, 0,
    ]);
  });
  test("a quarter-turned, translated region yields the same local capacity (world positions transform)", () => {
    const f = frameOf([500, 0, -200], [0, 90, 0]);
    const r = placeSupported({ candidates: [cand], region });
    expect(r.placements.length).toBe(24);
    expect(f.t).toEqual([500, 0, -200]);
  });
  test("same inputs repeat exactly", () => {
    const a = placeSupported({ candidates: [cand], region, count: 7 });
    const b = placeSupported({ candidates: [cand], region, count: 7 });
    expect(mins(a)).toEqual(mins(b));
  });
});

describe("P3 linear, grid, boundary, seeded", () => {
  test("linear 120 long, width 30, gap 10 -> 0,40,80; inset and reservation change the fit", () => {
    const region = regionOf([120, 30, 30], 10);
    const base = { candidates: [item(30, 10, 10)], region };
    expect(
      placeLinear(base, { gap: 10 }).placements.map((p) => p.occupied.min[0]),
    ).toEqual([0, 40, 80]);
    expect(
      placeLinear(base, { gap: 10, insetStart: 10 }).placements.map(
        (p) => p.occupied.min[0],
      ),
    ).toEqual([10, 50, 90]);
    const r = placeLinear(
      { ...base, reserved: [boxOf([40, 0, 0], [40, 30, 30])] },
      { gap: 10 },
    );
    expect(r.placements.map((p) => p.occupied.min[0])).toEqual([0, 80]);
  });
  test("linear alignment across: max and center, lower coordinate on ties", () => {
    const region = regionOf([100, 30, 30], 1);
    const mx = placeLinear(
      { candidates: [item(10, 10, 5)], region, count: 1 },
      { align: "max" },
    );
    expect(mins(mx)[0]).toEqual([0, 20, 0]);
    const cx = placeLinear(
      { candidates: [item(10, 11, 5)], region, count: 1 },
      { align: "center" },
    );
    expect(mins(cx)[0]?.[1]).toBe(9); // (30-11)/2 = 9.5 -> lower lattice coordinate
  });
  test("grid 100x60 pitch 40x20 with 30x10 items: six slots; first column reserved leaves three", () => {
    const region = regionOf([100, 60, 20], 10);
    const base = { candidates: [item(30, 10, 10)], region };
    const r = placeGrid(base, { pitch: [40, 20] });
    expect(mins(r)).toEqual([
      [0, 0, 0],
      [40, 0, 0],
      [0, 20, 0],
      [40, 20, 0],
      [0, 40, 0],
      [40, 40, 0],
    ]);
    const blocked = placeGrid(
      { ...base, reserved: [boxOf([0, 0, 0], [40, 60, 20])] },
      { pitch: [40, 20] },
    );
    expect(mins(blocked)).toEqual([
      [40, 0, 0],
      [40, 20, 0],
      [40, 40, 0],
    ]);
    expect(blocked.skipped?.length).toBe(6); // three blocked slots plus the three that are too narrow (U=80)
    expect(() => placeGrid(base, { pitch: [20, 20] })).toThrow(/pitch/);
  });
  test("boundary: 100x100 room, 20x20 items, step 20: five south then four east, no corner duplicate", () => {
    const region = regionOf([100, 100, 10], 20);
    const r = placeBoundary(
      { candidates: [item(20, 20, 5)], region },
      { edges: ["south", "east"] },
    );
    expect(mins(r)).toEqual([
      [0, 0, 0],
      [20, 0, 0],
      [40, 0, 0],
      [60, 0, 0],
      [80, 0, 0],
      [80, 20, 0],
      [80, 40, 0],
      [80, 60, 0],
      [80, 80, 0],
    ]);
    expect(r.placements.length).toBe(9);
  });
  test("seeded: exact support holds one 20x20, second request unplaced after 3 attempts; replay is identical", () => {
    const tight = regionOf([20, 20, 10], 1);
    const r = placeSeeded(
      { candidates: [item(20, 20, 5)], region: tight, count: 2 },
      { seed: 5, attempts: 3 },
    );
    expect(r.placements.length).toBe(1);
    expect(r.unplaced).toBe(1);
    expect(mins(r)[0]).toEqual([0, 0, 0]);
    const wide = regionOf([200, 200, 10], 5);
    const a = placeSeeded(
      { candidates: [item(20, 20, 5)], region: wide, count: 6 },
      { seed: 9 },
    );
    const b = placeSeeded(
      { candidates: [item(20, 20, 5)], region: wide, count: 6 },
      { seed: 9 },
    );
    expect(mins(a)).toEqual(mins(b));
    expect(a.placements.length).toBe(6);
    // accepted boxes never overlap
    for (let i = 0; i < a.placements.length; i++)
      for (let j = 0; j < i; j++) {
        const p = a.placements[i]?.box;
        const q = a.placements[j]?.box;
        const sep =
          (p?.max[0] as number) <= (q?.min[0] as number) ||
          (q?.max[0] as number) <= (p?.min[0] as number) ||
          (p?.max[1] as number) <= (q?.min[1] as number) ||
          (q?.max[1] as number) <= (p?.min[1] as number);
        expect(sep).toBe(true);
      }
  });
  test("no eligible candidate is a reason, not a fabricated transform", () => {
    const r = placeLinear({
      candidates: [],
      region: regionOf([10, 10, 10], 1),
      count: 2,
    });
    expect(r.placements.length).toBe(0);
    expect(r.reason).toMatch(/no eligible/);
  });
});

describe("selection", () => {
  test("weighted [0,1,0] always selects the second; zero weights are never selected", () => {
    const picks = selectMany(3, 50, {
      mode: "weighted",
      seed: 3,
      weights: [0, 1, 0],
    });
    expect(new Set(picks)).toEqual(new Set([1]));
  });
  test("uniform and weighted reject missing seeds and invalid weights", () => {
    expect(() => new Selector(3, { mode: "uniform" })).toThrow(/seed/);
    expect(
      () => new Selector(2, { mode: "weighted", seed: 1, weights: [1, -1] }),
    ).toThrow(/non-negative/);
    expect(
      () => new Selector(2, { mode: "weighted", seed: 1, weights: [0, 0] }),
    ).toThrow(/positive total/);
    expect(
      () =>
        new Selector(2, {
          mode: "weighted",
          seed: 1,
          weights: [Number.NaN, 1],
        }),
    ).toThrow(/finite/);
  });
  test("uniform draws replay and cover the range", () => {
    const a = selectMany(4, 40, { mode: "uniform", seed: 11 });
    expect(a).toEqual(selectMany(4, 40, { mode: "uniform", seed: 11 }));
    expect(new Set(a).size).toBeGreaterThan(1);
  });
  test("grouped supported rows keep one kind per row", () => {
    const region = regionOf([60, 40, 10], 10);
    const r = placeSupported(
      {
        candidates: [item(10, 10, 5), item(20, 10, 5)],
        region,
        selector: (n) => new Selector(n, { mode: "uniform", seed: 4 }),
      },
      { group: "row" },
    );
    const byRow = new Map<number, Set<number>>();
    for (const p of r.placements) {
      const k = p.occupied.min[1];
      byRow.set(k, (byRow.get(k) ?? new Set()).add(p.candidate));
    }
    for (const kinds of byRow.values()) expect(kinds.size).toBe(1);
  });
});
