import { describe, expect, test } from "bun:test";
import { eulerMatrix, mulVec } from "../../../src/domain/math";
import type {
  ResolvedAnimation,
  ResolvedTrack,
} from "../../../src/domain/model";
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

// ---- A2 F1/F2: numerical policy (no absolute snap window) -----------------------------------------

import {
  activeConstraints,
  MotionRangeError,
  sampleInstance,
  sceneEvents,
} from "../../../src/realize/motion";

describe("F1 boundaries without an absolute snap", () => {
  test("a sub-nanosecond clip is a real clip: start, middle and end differ", () => {
    const c = { duration: 5e-10, loop: false };
    expect(clipClock(c, 0, 0)).toMatchObject({ localTime: 0, holding: false });
    const mid = clipClock(c, 0, 2.5e-10);
    expect(mid.localTime).toBe(2.5e-10);
    expect(mid.holding).toBe(false);
    expect(clipClock(c, 0, 5e-10)).toMatchObject({
      localTime: 5e-10,
      holding: true,
    });
  });
  test("keys and step times closer than 1e-9 stay distinct", () => {
    const t = track("translate", "step", [
      [0, [0, 0, 0]],
      [3e-10, [1, 0, 0]],
      [6e-10, [2, 0, 0]],
    ]);
    expect(sampleTrack(t, 2.9e-10)).toEqual([0, 0, 0]);
    expect(sampleTrack(t, 3e-10)).toEqual([1, 0, 0]);
    expect(sampleTrack(t, 5.9e-10)).toEqual([1, 0, 0]);
    expect(sampleTrack(t, 6e-10)).toEqual([2, 0, 0]);
    const lin = track("translate", "linear", [
      [0, [0, 0, 0]],
      [1e-9, [10, 0, 0]],
    ]);
    expect(sampleTrack(lin, 5e-10)[0]).toBeCloseTo(5, 9);
  });
  test("a short loop keeps distinct phases", () => {
    const c = { duration: 4e-10, loop: true };
    const a = clipClock(c, 0, 1e-10);
    const b = clipClock(c, 0, 3e-10);
    expect(a.localTime).toBeCloseTo(1e-10, 20);
    expect(b.localTime).toBeCloseTo(3e-10, 20);
    expect(clipClock(c, 0, 4e-10)).toMatchObject({
      iteration: 1,
      localTime: 0,
    });
  });
  test("exact before/at/after a delayed start", () => {
    const c = { duration: 1, loop: false };
    const s = 0.3;
    expect(clipClock(c, s, 0.29999999999999993).phase).toBe("before"); // one ulp below
    expect(clipClock(c, s, 0.3).phase).toBe("active");
    expect(clipClock(c, s, 0.30000000000000004).localTime).toBeGreaterThan(0);
  });
  test("decimal seams: 0.2 start plus periods of 0.1", () => {
    const c = { duration: 0.1, loop: true };
    for (const k of [1, 2, 3, 7, 50]) {
      const t = 0.2 + 0.1 * k; // computed with rounding error
      const clock = clipClock(c, 0.2, t);
      expect(clock.localTime).toBe(0);
      expect(clock.iteration).toBe(k);
    }
    // genuinely different instants just before a seam are not collapsed onto it
    const before = clipClock(c, 0.2, 0.2 + 0.3 - 1e-9);
    expect(before.iteration).toBe(2);
    expect(before.localTime).toBeCloseTo(0.1 - 1e-9, 12);
  });
  test("disjoint narrowly separated constraint intervals are never simultaneously active", () => {
    const cons = [
      { start: 0.1, end: 0.5 },
      { start: 0.5 + 1e-12, end: 0.9 },
    ] as never;
    expect(activeConstraints(cons, 0.5)).toEqual([0]);
    expect(activeConstraints(cons, 0.5 + 1e-12)).toEqual([1]);
    expect(activeConstraints(cons, 0.1 - 1e-12)).toEqual([]);
  });
  test("composition end is exact; just past it is refused", () => {
    const d = { kind: "composition", duration: 0.7, bounded: true } as const;
    expect(timeProblem(d, 0.7)).toBeNull();
    expect(timeProblem(d, 0.7 + 1e-12)).toContain("beyond");
  });
  test("an unresolvable loop phase is refused, not returned", () => {
    const d = {
      kind: "asset",
      duration: 1,
      bounded: false,
      loops: [{ duration: 1e-3, start: 0 }],
    } as const;
    expect(timeProblem(d, 1e13)).toContain("cannot be resolved");
    expect(() => clipClock({ duration: 1e-3, loop: true }, 0, 1e13)).toThrow(
      MotionRangeError,
    );
  });
});

describe("F2 safe event enumeration", () => {
  const ev = (time: number, name: string, payload: string | null = null) => ({
    time,
    name,
    payload,
  });
  test("huge absolute times terminate with a structured refusal", () => {
    const a = anim(true, [ev(0.5, "x")]);
    for (const t of [1e20, 1e300, Number.MAX_VALUE]) {
      expect(() => eventOccurrences("i", a, 0, t, t)).toThrow(MotionRangeError);
    }
    const tiny = { ...anim(true, [ev(0, "x")]), duration: 1e-300 };
    expect(() => eventOccurrences("i", tiny as never, 0, 1, 1)).toThrow(
      MotionRangeError,
    );
  });
  test("a clip without events never iterates", () => {
    expect(eventOccurrences("i", anim(true, []), 0, 0, 1e300)).toEqual([]);
  });
  test("a late normal interval does not enumerate earlier iterations", () => {
    const a = anim(true, [ev(0.25, "x")]);
    const o = eventOccurrences("i", a, 0, 1_000_000, 1_000_002);
    expect(o.map((e) => e.iteration)).toEqual([1_000_000, 1_000_001]);
  });
  test("delayed start and zero-width interval", () => {
    const a = anim(true, [ev(0.25, "x")]);
    const o = eventOccurrences("i", a, 0.1, 2.35, 2.35);
    expect(o).toHaveLength(1);
    expect(o[0]?.iteration).toBe(2);
    expect(eventOccurrences("i", a, 0.1, 0, 0.3)).toEqual([]);
  });
  test("capacity refusal names a narrower interval and never truncates", () => {
    const a = anim(true, [ev(0.1, "x"), ev(0.2, "y")]);
    expect(() => eventOccurrences("i", a, 0, 0, 1e6, 100_000)).toThrow(
      /narrower interval/,
    );
    expect(eventOccurrences("i", a, 0, 0, 10, 100_000).length).toBe(20 + 0);
  });
  test("equal names with different payloads and duplicate multiplicity are preserved", () => {
    const a = anim(true, [
      ev(0, "step", "L"),
      ev(0, "step", "L"),
      ev(1, "step", "L"),
      ev(1, "step", "R"),
    ]);
    // D events pair one-to-one with 0 events: one L at 1 pairs with one L at 0; R stays.
    const o = eventOccurrences("i", a, 0, 1, 1);
    expect(o.map((e) => [e.iteration, e.payload])).toEqual([
      [0, "R"],
      [1, "L"],
      [1, "L"],
    ]);
  });
  test("scene events combine clips in deterministic order within capacity", () => {
    const a = anim(false, [ev(0.5, "a")]);
    const o = sceneEvents(
      [
        { instance: "p", animation: a, start: 0 },
        { instance: "q", animation: a, start: 0 },
      ],
      0,
      1,
    );
    expect(o.map((e) => e.instance)).toEqual(["p", "q"]);
    expect(() =>
      sceneEvents(
        [
          { instance: "p", animation: a, start: 0 },
          { instance: "q", animation: a, start: 0 },
        ],
        0,
        1,
        1,
      ),
    ).toThrow(MotionRangeError);
  });
});

describe("per-channel precedence (track > clip base pose > instance pose > rest, delayed clip)", () => {
  const pose = (
    rot: [string, [number, number, number]][],
    tr: [string, [number, number, number]][] = [],
  ) =>
    ({
      rotations: rot.map(([bone, value]) => ({ bone, value })),
      translations: tr.map(([bone, value]) => ({ bone, value })),
      targets: [],
    }) as never;
  const animation = {
    id: "d#a",
    duration: 1,
    loop: false,
    tracks: [
      track("rotate", "linear", [
        [0, [0, 0, 0]],
        [1, [0, 90, 0]],
      ]),
    ],
    events: [],
  } as never;
  (animation as { tracks: { target: string; property: string }[] }).tracks[0] =
    {
      ...(animation as { tracks: object[] }).tracks[0],
      target: "a",
      property: "rotate",
    } as never;
  const find = (
    s: { pose: { rotations: { bone: string; value: readonly number[] }[] } },
    b: string,
  ) => s.pose.rotations.find((r) => r.bone === b)?.value;
  test("each channel resolves independently", () => {
    const inst = pose([
      ["a", [1, 0, 0]],
      ["b", [2, 0, 0]],
      ["c", [3, 0, 0]],
    ]);
    const base = pose([
      ["b", [20, 0, 0]],
      ["c", [30, 0, 0]],
    ]);
    const s = sampleInstance(
      inst,
      { animation, basePose: base, start: 0.5 },
      1.0,
    );
    expect(find(s as never, "a")?.[1]).toBeCloseTo(45, 6); // track wins over instance pose
    expect(find(s as never, "b")).toEqual([20, 0, 0]); // base pose wins over instance pose
    expect(find(s as never, "c")).toEqual([30, 0, 0]);
    // before the delayed start only the instance pose applies (no base pose, no track)
    const early = sampleInstance(
      inst,
      { animation, basePose: base, start: 0.5 },
      0.25,
    );
    expect(find(early as never, "a")).toEqual([1, 0, 0]);
    expect(find(early as never, "b")).toEqual([2, 0, 0]);
    // no channel at all: rest (absent)
    expect(find(sampleInstance(null, null, 0) as never, "a")).toBeUndefined();
  });
});

describe("A3 F7: exact boundaries are not overridden by approximate arithmetic", () => {
  const sampleAt = (
    animation: unknown,
    start: number,
    t: number,
    pose = pose0,
  ) => sampleInstance(pose, { animation, basePose: null, start } as never, t);
  const pose0 = { rotations: [], translations: [], targets: [] } as never;
  const mover = (
    duration: number,
    loop: boolean,
    keys: [number, [number, number, number]][],
    interpolation: "linear" | "step" = "linear",
  ) => ({
    id: "d#a",
    duration,
    loop,
    tracks: [{ ...track("translate", interpolation, keys), target: "a" }],
    events: [],
  });
  const at = (s: ReturnType<typeof sampleAt>) =>
    s.pose.translations[0]?.value[0];

  test("a nonloop clip of 1e-9 s started and requested at 1e6 s is at local time zero, not holding", () => {
    const c = { duration: 1e-9, loop: false };
    expect(clipClock(c, 1e6, 1e6)).toMatchObject({
      localTime: 0,
      holding: false,
    });
    // the next representable scene time past the end is the terminal state
    expect(clipClock(c, 1e6, 1e6 + 1e-9).holding).toBe(true);
    const a = mover(1e-9, false, [
      [0, [0, 0, 0]],
      [1e-9, [1, 0, 0]],
    ]);
    expect(at(sampleAt(a, 1e6, 1e6))).toBe(0);
  });

  test("a loop at 1e15 s with a 1 s period is iteration 1e15, phase 0", () => {
    const c = { duration: 1, loop: true };
    expect(clipClock(c, 0, 1e15)).toMatchObject({
      iteration: 1e15,
      localTime: 0,
    });
    expect(clipClock(c, 0, 1e15 - 1)).toMatchObject({
      iteration: 1e15 - 1,
      localTime: 0,
    });
    const a = mover(1, true, [
      [0, [10, 0, 0]],
      [0.5, [20, 0, 0]],
    ]);
    expect(at(sampleAt(a, 0, 1e15))).toBe(10);
  });

  test("an event at 0.5 s is excluded from a zero-width query one ulp below it", () => {
    const a = anim(false, [{ time: 0.5, name: "e", payload: null }]);
    const below = 0.49999999999999994;
    expect(eventOccurrences("i", a, 0, below, below)).toEqual([]);
    expect(eventOccurrences("i", a, 0, 0.5, 0.5)).toHaveLength(1);
    expect(eventOccurrences("i", a, 0, 0.5000000000000001, 1)).toEqual([]);
  });

  test("distinct small keys after a large delay stay distinct (step and linear)", () => {
    const delay = 1e6;
    const k1 = 1e-9;
    const a = mover(
      1,
      false,
      [
        [0, [0, 0, 0]],
        [k1, [1, 0, 0]],
        [2 * k1, [2, 0, 0]],
        [1, [3, 0, 0]],
      ],
      "step",
    );
    // reconstructed scene-time boundaries, exactly
    const b1 = delay + k1;
    const b2 = delay + 2 * k1;
    expect(b1).not.toBe(delay);
    expect(b2).not.toBe(b1);
    expect(at(sampleAt(a, delay, delay))).toBe(0);
    expect(at(sampleAt(a, delay, b1))).toBe(1);
    expect(at(sampleAt(a, delay, b2))).toBe(2);
  });

  test("the sampler uses the clock: decimal seams hold through the real sampler", () => {
    const a = mover(0.1, true, [
      [0, [10, 0, 0]],
      [0.05, [20, 0, 0]],
    ]);
    for (const k of [1, 2, 3, 7, 50])
      expect(at(sampleAt(a, 0.2, 0.2 + k * 0.1))).toBe(10);
    // one ulp below a seam is the end of the previous iteration, not its start
    const below = 0.5 - 2 ** -54;
    expect(clipClock({ duration: 0.1, loop: true }, 0.2, below).iteration).toBe(
      2,
    );
  });

  test("a ten-year scene time with a one-minute loop keeps the exact phase", () => {
    const t = 3.15e8;
    const c = clipClock({ duration: 60, loop: true }, 0, t);
    expect(c.iteration * 60 + c.localTime).toBe(t);
  });
});

describe("A3 F11: loop iteration lies in its reconstructed seam interval", () => {
  const c = { duration: 0.1, loop: true };
  test("start 0.3, period 0.1, t 0.9: iteration 5 (the next seam reconstructs above t)", () => {
    expect(0.3 + 6 * 0.1).toBe(0.9000000000000001);
    const k = clipClock(c, 0.3, 0.9);
    expect(k.iteration).toBe(5);
    expect(k.localTime).toBeGreaterThan(0.0999);
    expect(k.localTime).toBeLessThanOrEqual(0.1);
    // the reconstructed seam itself starts iteration 6 at local time 0
    expect(clipClock(c, 0.3, 0.9000000000000001)).toMatchObject({
      iteration: 6,
      localTime: 0,
    });
  });
  test("every returned iteration contains t in [seam(k), seam(k+1))", () => {
    for (const start of [0, 0.2, 0.3, 0.7])
      for (let i = 0; i < 400; i++) {
        const t = start + i * 0.1;
        const { iteration: k } = clipClock(c, start, t);
        expect(t).toBeGreaterThanOrEqual(start + k * 0.1);
        expect(t).toBeLessThan(start + (k + 1) * 0.1);
      }
  });
  test("an end-of-iteration event and a start event share one timestamp", () => {
    const a = {
      id: "d#a",
      duration: 0.1,
      loop: true,
      events: [
        { time: 0.1, name: "end", payload: null },
        { time: 0, name: "begin", payload: null },
      ],
    } as never;
    const o = eventOccurrences("i", a, 0.3, 0.9, 0.9000000000000001);
    // iteration 5's end (0.1) is iteration 6's seam; both name the identical double
    const end = o.find((e) => e.name === "end");
    const begin = o.find((e) => e.name === "begin");
    expect(end?.time).toBe(0.9000000000000001);
    expect(begin?.time).toBe(end?.time as number);
    // a zero-width query at 0.9 sees neither (the reconstructed seam is above it)
    expect(eventOccurrences("i", a, 0.3, 0.9, 0.9)).toEqual([]);
  });
  test("an unresolvable seam placement is refused, never looped on", () => {
    expect(() => clipClock({ duration: 1e-3, loop: true }, 1e30, 1e30)).toThrow(
      MotionRangeError,
    ); // seams coincide at this magnitude
    expect(() =>
      clipClock({ duration: 1e-3, loop: true }, 1e17, 1e17 + 16),
    ).toThrow(MotionRangeError);
  });
});
