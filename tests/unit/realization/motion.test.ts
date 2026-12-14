import { describe, expect, test } from "bun:test";
import { eulerMatrix, mulVec } from "../../../src/dsl/math";
import type { ResolvedAnimation, ResolvedTrack } from "../../../src/dsl/model";
import {
  clipClock,
  eventOccurrences,
  sampleTrack,
  timeProblem,
} from "../../../src/realize/motion";
import {
  type ChainJob,
  orderJobs,
  writeConflicts,
} from "../../../src/realize/schedule";

const track = (
  property: "rotate" | "translate",
  interpolation: "linear" | "step",
  keys: [number, [number, number, number]][],
): ResolvedTrack =>
  ({
    property,
    interpolation,
    keys: keys.map(([time, value]) => ({ time, value })),
  }) as unknown as ResolvedTrack;

describe("clip clock", () => {
  test("non-loop clamps with an exact terminal and holds before/after", () => {
    const c = { duration: 1, loop: false };
    expect(clipClock(c, 0.25, 0.1).phase).toBe("before");
    expect(clipClock(c, 0.25, 0.25).localTime).toBe(0);
    expect(clipClock(c, 0, 1)).toMatchObject({ localTime: 1, holding: true });
    expect(clipClock(c, 0, 5)).toMatchObject({ localTime: 1, holding: true });
  });
  test("loop wraps to [0,D) and snaps decimal seams exactly", () => {
    const c = { duration: 0.1, loop: true };
    // 0.1 + 0.2 style arithmetic must land on a seam, not 1 ulp before it
    const seam = clipClock(c, 0.2, 0.2 + 0.1 * 3);
    expect(seam.localTime).toBe(0);
    expect(seam.iteration).toBe(3);
    const mid = clipClock(c, 0, 0.25);
    expect(mid.iteration).toBe(2);
    expect(mid.localTime).toBeCloseTo(0.05, 12);
    expect(mid.holding).toBe(false);
  });
});

describe("track sampling", () => {
  test("step is exact at the key time and held before it", () => {
    const t = track("translate", "step", [
      [0, [0, 0, 0]],
      [0.5, [1, 0, 0]],
    ]);
    expect(sampleTrack(t, 0.4995)).toEqual([0, 0, 0]);
    expect(sampleTrack(t, 0.5)).toEqual([1, 0, 0]);
    expect(sampleTrack(t, 0.5005)).toEqual([1, 0, 0]);
  });
  test("rotation takes the shortest path (170 -> -170 passes through 180)", () => {
    const t = track("rotate", "linear", [
      [0, [0, 170, 0]],
      [1, [0, -170, 0]],
    ]);
    const mid = sampleTrack(t, 0.5);
    // Euler decompositions of a half turn about Y are not unique: compare the rotation itself.
    const x = mulVec(eulerMatrix(mid), [1, 0, 0]);
    expect(Math.abs(x[0] + 1) + Math.abs(x[1]) + Math.abs(x[2])).toBeLessThan(
      1e-9,
    );
  });
  test("linear translation and first/last hold", () => {
    const t = track("translate", "linear", [
      [0.2, [0, 0, 0]],
      [0.8, [3, 0, 0]],
    ]);
    expect(sampleTrack(t, 0)).toEqual([0, 0, 0]);
    expect(sampleTrack(t, 0.5)[0]).toBeCloseTo(1.5, 12);
    expect(sampleTrack(t, 9)).toEqual([3, 0, 0]);
  });
});

describe("time domain", () => {
  const comp = { kind: "composition", duration: 2, bounded: true } as const;
  const clip = { kind: "asset", duration: 1, bounded: false } as const;
  test("composition is bounded, a standalone clip is not", () => {
    expect(timeProblem(comp, 2)).toBeNull();
    expect(timeProblem(comp, 2.5)).toContain("beyond");
    expect(timeProblem(clip, 40)).toBeNull();
    expect(timeProblem(clip, -1)).toContain("negative");
    expect(timeProblem(clip, Number.NaN)).toContain("finite");
  });
});

const anim = (
  loop: boolean,
  events: { time: number; name: string; payload: string | null }[],
): ResolvedAnimation =>
  ({ id: "d#a", duration: 1, loop, events }) as unknown as ResolvedAnimation;

describe("events", () => {
  test("closed interval includes both endpoints, in declaration order", () => {
    const a = anim(false, [
      { time: 0.5, name: "b", payload: null },
      { time: 0.5, name: "a", payload: null },
      { time: 1, name: "end", payload: null },
    ]);
    const o = eventOccurrences("i", a, 0, 0.5, 1);
    expect(o.map((e) => e.name)).toEqual(["b", "a", "end"]);
  });
  test("a loop event at D equal to an event at 0 is represented once", () => {
    const a = anim(true, [
      { time: 0, name: "step", payload: "L" },
      { time: 1, name: "step", payload: "L" },
      { time: 1, name: "step", payload: "R" },
    ]);
    const o = eventOccurrences("i", a, 0, 0, 2);
    // Same-time order is iteration, then declaration: the earlier iteration's R precedes the next L.
    expect(o.map((e) => [e.time, e.payload])).toEqual([
      [0, "L"],
      [1, "R"],
      [1, "L"],
      [2, "R"],
      [2, "L"],
    ]);
  });
});

const job = (id: string, writes: string[], reads: string[]): ChainJob =>
  ({
    id,
    instance: "i",
    chain: id,
    driver: "static",
    constraint: null,
    writes,
    reads,
    follow: null,
  }) as unknown as ChainJob;

describe("chain scheduling", () => {
  test("a reader waits for its writer regardless of declaration order", () => {
    const r = orderJobs([
      job("reader", ["b"], ["a"]),
      job("writer", ["a"], []),
    ]);
    expect(r.ok && r.order.map((j) => j.id)).toEqual(["writer", "reader"]);
  });
  test("independent jobs keep their order", () => {
    const r = orderJobs([job("x", ["a"], []), job("y", ["b"], [])]);
    expect(r.ok && r.order.map((j) => j.id)).toEqual(["x", "y"]);
  });
  test("a cycle is reported with its members; a shared write is a conflict", () => {
    const r = orderJobs([job("p", ["a"], ["b"]), job("q", ["b"], ["a"])]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.cycle.map((j) => j.id).sort()).toEqual(["p", "q"]);
    expect(
      writeConflicts([job("p", ["a"], []), job("q", ["a"], [])]),
    ).toHaveLength(1);
  });
});
