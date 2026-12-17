import { describe, expect, test } from "bun:test";
import {
  cyclePhase,
  drift,
  easedKeys,
  nominalSpeed,
  periodicKeys,
  poseGap,
  segmentDrift,
  smoothstep,
  stanceSlip,
  stepBreakpoints,
  stepOffset,
  twoBoneJoint,
} from "../../../src/author/index";

const step = { duty: 0.6, halfStroke: 0.2, lift: 0.1 };

describe("motion helpers", () => {
  test("phase wraps and easing meets its ends", () => {
    expect(cyclePhase(1.25)).toBeCloseTo(0.25, 12);
    expect(cyclePhase(-0.25)).toBeCloseTo(0.75, 12);
    expect([smoothstep(0), smoothstep(0.5), smoothstep(1)]).toEqual([
      0, 0.5, 1,
    ]);
  });

  test("a periodic track repeats its first key at the end and keys the breakpoints", () => {
    const keys = periodicKeys(
      2,
      { samples: 4, breakpoints: stepBreakpoints(step.duty, 0.5) },
      (p) => [p < 0.5 ? p : 1 - p, 0, 0],
    );
    const times = keys.map((k) => (k as [number, unknown])[0]);
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBe(2);
    expect(new Set(times).size).toBe(times.length);
    // duty 0.6 with offset 0.5: lift-off at cycle 0.1, touch-down at 0.5
    expect(times.some((t) => Math.abs(t - 0.2) < 1e-9)).toBe(true);
    expect((keys.at(-1) as unknown as unknown[])[1]).toEqual(
      (keys[0] as unknown as unknown[])[1] as never,
    );
  });

  test("stance moves backward at the nominal speed and swing clears the ground", () => {
    expect(stepOffset(0, step)).toEqual([0, 0.2]);
    expect(stepOffset(0.3, step)[0]).toBe(0);
    expect(stepOffset(0.3, step)[1]).toBeCloseTo(0, 12);
    expect(stepOffset(0.6, step)[1]).toBeCloseTo(-0.2, 12);
    expect(stepOffset(0.8, step)[0]).toBeCloseTo(0.1, 12);
    expect(nominalSpeed(step, 1)).toBeCloseTo(0.4 / 0.6, 12);
    const track = [0, 0.15, 0.3, 0.45].map((t) => ({
      time: t,
      position: [0, 0, stepOffset(t, step)[1]] as const,
    }));
    expect(stanceSlip(track, nominalSpeed(step, 1))).toBeLessThan(1e-9);
    expect(stanceSlip(track, 0)).toBeGreaterThan(0.2);
  });

  test("eased waypoints pass through every waypoint", () => {
    const keys = easedKeys(
      [
        [0, [0, 0, 0]],
        [1, [1, 0, 0]],
        [3, [1, 2, 0]],
      ],
      4,
    ) as unknown as [number, number[]][];
    expect(keys.find((k) => k[0] === 1)?.[1]).toEqual([1, 0, 0]);
    expect(keys.at(-1)).toEqual([3, [1, 2, 0]]);
    expect(keys.find((k) => k[0] === 0.5)?.[1]?.[0]).toBeCloseTo(0.5, 12);
  });

  test("two-bone placement keeps both lengths on the requested side", () => {
    const knee = twoBoneJoint([1, 0], [0.2, 0], 0.5, 0.5, 1);
    expect(Math.hypot(1 - knee[0], knee[1])).toBeCloseTo(0.5, 12);
    expect(Math.hypot(knee[0] - 0.2, knee[1])).toBeCloseTo(0.5, 12);
    expect(knee[1]).toBeGreaterThan(0);
    expect(twoBoneJoint([1, 0], [0.2, 0], 0.5, 0.5, -1)[1]).toBeLessThan(0);
  });
});

describe("sample validation helpers", () => {
  const instance = (x: number) => ({
    name: "a",
    anchors: [],
    joints: [
      { name: "p", position: [0, 0, 0], rotation: [0, 0, 0, 1] },
      { name: "c", position: [x, 0, 0], rotation: [0, 0, 0, 1] },
    ],
  });
  const samples = [1, 1.02].map((x, i) => ({
    time: i,
    instances: [instance(x)],
    ik: [],
  }));

  test("drift, segment stretch and loop gap are measured independently", () => {
    expect(
      drift([
        [0, 0, 0],
        [0, 3, 4],
      ]),
    ).toBeCloseTo(5, 12);
    expect(segmentDrift(samples as never, "a", [["p", "c"]])).toBeCloseTo(
      0.02,
      12,
    );
    expect(
      poseGap(samples[0] as never, samples[1] as never, "a").position,
    ).toBeCloseTo(0.02, 12);
  });
});
