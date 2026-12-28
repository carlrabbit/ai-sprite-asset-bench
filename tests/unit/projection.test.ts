import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { run } from "../../src/cli/main";
import { cameraBasis, project } from "../../src/preview/camera";
import {
  ProjectionError,
  type SearchRequest,
  searchProfiles,
  validateProfile,
} from "../../src/preview/projection";

const deg = (sine: number) => (Math.asin(sine) * 180) / Math.PI;
const HV05 = {
  pixelsPerUnit: 22 * Math.SQRT2,
  elevation: deg(7 / 11),
  azimuth: 315,
};
const HALF = { x: 0.5, z: 0.5, y: 0.5 };
const request = (over: Partial<SearchRequest> = {}): SearchRequest => ({
  pixelsPerUnit: { desired: 32, deviation: 4 },
  elevation: { desired: 35, deviation: 6 },
  azimuth: { desired: 315, deviation: 0 },
  intervals: HALF,
  ...over,
});
const same = (
  a: { pixelsPerUnit: number; elevation: number; azimuth: number },
  b: typeof a,
) =>
  Math.abs(a.pixelsPerUnit - b.pixelsPerUnit) < 1e-9 &&
  Math.abs(a.elevation - b.elevation) < 1e-9 &&
  Math.abs(a.azimuth - b.azimuth) < 1e-9;

async function cli(...argv: string[]) {
  let text = "";
  const code = await run(["projection", ...argv], {
    cwd: resolve(import.meta.dir, "../.."),
    env: {},
    repoRoot: resolve(import.meta.dir, "../.."),
    out: (t) => {
      text += t;
    },
  });
  return { code, body: JSON.parse(text) };
}

describe("validate", () => {
  test("hv05 puts 50 cm steps on (11,-7), (0,-12) and (11,7), proven in integers", () => {
    const v = validateProfile(HV05, HALF);
    expect(v.compatible).toBe(true);
    expect(v.axes.x.integer).toEqual([11, -7]);
    expect(v.axes.y?.integer).toEqual([0, -12]);
    expect(v.axes.z.integer).toEqual([11, 7]);
    expect(v.axes.x.centreTies).toBe(true);
    expect(v.axes.y?.centreTies).toBe(false);
    expect(v.evidence).toBe("integer-identity");
  });

  test("the A2 profiles and the incompatible baseline", () => {
    const tf50 = {
      pixelsPerUnit: 24 * Math.SQRT2,
      elevation: deg(7 / 12),
      azimuth: 315,
    };
    expect(validateProfile(tf50, { x: 0.5, z: 0.5 }).compatible).toBe(true);
    expect(validateProfile(tf50, { x: 0.5, z: 0.5 }).axes.x.centreTies).toBe(
      false,
    );
    expect(validateProfile(tf50, HALF).compatible).toBe(false);
    expect(validateProfile(HV05, { x: 1, z: 1, y: 1 }).compatible).toBe(true);
    expect(validateProfile(HV05, { x: 0.1, z: 0.1 }).compatible).toBe(false);
    const v10 = {
      pixelsPerUnit: 33 * Math.SQRT2,
      elevation: deg(17 / 33),
      azimuth: 315,
    };
    expect(validateProfile(v10, { x: 1, z: 1, y: 0.1 }).compatible).toBe(true);
    const base = { pixelsPerUnit: 32, elevation: 35, azimuth: 315 };
    expect(validateProfile(base, HALF).compatible).toBe(false);
  });

  test("vectors agree with the production camera, sign included", () => {
    const profile = { pixelsPerUnit: 41.5, elevation: -22, azimuth: 401 };
    const v = validateProfile(profile, { x: 0.3, z: 0.7, y: 1.1 });
    const basis = cameraBasis(41, -22);
    for (const [axis, step] of [
      [v.axes.x, [0.3, 0, 0]],
      [v.axes.z, [0, 0, 0.7]],
      [v.axes.y, [0, 1.1, 0]],
    ] as const) {
      const q = project(step, [0, 0, 0], basis, 41.5);
      expect(axis?.vector[0]).toBeCloseTo(q.x, 10);
      expect(axis?.vector[1]).toBeCloseTo(q.y, 10);
    }
    expect(v.profile.azimuth).toBe(41);
  });

  test("invalid input is refused", () => {
    for (const bad of [
      { ...HV05, pixelsPerUnit: 0 },
      { ...HV05, elevation: 91 },
      { ...HV05, azimuth: Number.NaN },
    ])
      expect(() => validateProfile(bad, HALF)).toThrow(ProjectionError);
    expect(() => validateProfile(HV05, { x: 0, z: 1 })).toThrow(
      ProjectionError,
    );
    expect(() => validateProfile(HV05, HALF, 0.1)).toThrow(ProjectionError);
  });
});

describe("search", () => {
  test("finds hv05 within the requested bounds, every result verified", () => {
    const found = searchProfiles(request());
    expect(found.status).toBe("found");
    expect(found.candidates.some((c) => same(c.profile, HV05))).toBe(true);
    for (const c of found.candidates) {
      expect(c.compatible).toBe(true);
      expect(c.profile.azimuth).toBe(315);
      expect(Math.abs(c.profile.pixelsPerUnit - 32)).toBeLessThanOrEqual(4);
      expect(Math.abs(c.profile.elevation - 35)).toBeLessThanOrEqual(6);
    }
    const scores = found.candidates.map((c) => c.score);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(searchProfiles(request())).toEqual(found);
    expect(JSON.parse(JSON.stringify(found))).toEqual(found);
  });

  test("equals an exhaustive integer oracle at the diagonal", () => {
    const oracle: string[] = [];
    for (let a = 1; a <= 60; a++)
      for (let b = 1; b < a; b++) {
        const ppu = (a * Math.SQRT2) / 0.5;
        const e = deg(b / a);
        const c = 0.5 * ppu * Math.cos((e * Math.PI) / 180);
        if (ppu < 28 || ppu > 36 || e < 29 || e > 41) continue;
        if (Math.abs(c - Math.round(c)) < 1e-9)
          oracle.push(`${ppu.toFixed(6)} ${e.toFixed(6)}`);
      }
    const got = searchProfiles(request()).candidates.map(
      (c) =>
        `${c.profile.pixelsPerUnit.toFixed(6)} ${c.profile.elevation.toFixed(6)}`,
    );
    expect(got.sort()).toEqual(oracle.sort());
    expect(oracle.length).toBeGreaterThan(0);
  });

  test("an arbitrary fixed azimuth, against an oracle", () => {
    // cos 0.8, sin 0.6: X and Z steps are independent integers
    const azimuth = (Math.atan2(3, 4) * 180) / Math.PI;
    const found = searchProfiles(
      request({
        pixelsPerUnit: { desired: 50, deviation: 30 },
        elevation: { desired: 30, deviation: 30 },
        azimuth: { desired: azimuth, deviation: 0 },
        intervals: { x: 1, z: 1 },
      }),
    );
    const oracle: string[] = [];
    for (let ppu = 20; ppu <= 80; ppu += 5)
      for (let s = 0; s <= 866; s++) {
        const e = s / 1000;
        const ints = [0.6 * ppu * e, 0.8 * ppu * e];
        if (ints.every((v) => Math.abs(v - Math.round(v)) < 1e-9))
          oracle.push(`${ppu} ${deg(e).toFixed(6)}`);
      }
    const got = found.candidates.map(
      (c) =>
        `${Math.round(c.profile.pixelsPerUnit)} ${c.profile.elevation.toFixed(6)}`,
    );
    expect(oracle.length).toBeGreaterThan(0);
    for (const o of oracle) expect(got).toContain(o);
    for (const c of found.candidates) expect(c.compatible).toBe(true);
  });

  test("bounded azimuth, wrap, axial azimuth, fixed parameters, unequal intervals", () => {
    const wrapped = searchProfiles(
      request({
        azimuth: { desired: -45, deviation: 2 },
      }),
    );
    expect(wrapped.candidates.some((c) => same(c.profile, HV05))).toBe(true);
    for (const c of wrapped.candidates)
      expect(Math.abs(c.deviation.azimuth)).toBeLessThanOrEqual(2);
    const across = searchProfiles(
      request({
        azimuth: { desired: 359, deviation: 2 },
        intervals: { x: 1, z: 1 },
      }),
    );
    expect(across.candidates.some((c) => c.profile.azimuth === 0)).toBe(true);
    const axial = searchProfiles(
      request({ azimuth: { desired: 90, deviation: 0 } }),
    );
    expect(axial.status).toBe("found");
    const fixed = searchProfiles(
      request({
        pixelsPerUnit: { desired: HV05.pixelsPerUnit, deviation: 0 },
        elevation: { desired: HV05.elevation, deviation: 0 },
      }),
    );
    expect(fixed.candidates.map((c) => c.profile)).toEqual([HV05]);
    const unequal = searchProfiles(
      request({ intervals: { x: 1, z: 0.5, y: 0.25 } }),
    );
    for (const c of unequal.candidates) expect(c.compatible).toBe(true);
  });

  test("an empty set is not an error, and a huge one is refused", () => {
    const empty = searchProfiles(
      request({
        pixelsPerUnit: { desired: 32, deviation: 0 },
        elevation: { desired: 35, deviation: 0 },
      }),
    );
    expect(empty.status).toBe("none");
    expect(empty.candidates).toEqual([]);
    expect(() =>
      searchProfiles(
        request({
          pixelsPerUnit: { desired: 1e6, deviation: 1e6 },
          azimuth: { desired: 0, deviation: 180 },
          intervals: { x: 1, z: 1 },
        }),
      ),
    ).toThrow(/narrow/);
  });
});

describe("cli", () => {
  const search = [
    "search",
    "--ppu",
    "32",
    "--ppu-deviation",
    "4",
    "--elevation",
    "35",
    "--elevation-deviation",
    "6",
    "--azimuth",
    "315",
    "--step",
    "0.5",
    "--step-vertical",
    "0.5",
  ];

  test("search discloses truncation; validate and errors", async () => {
    const all = await cli(...search, "--limit", "0");
    expect(all.code).toBe(0);
    expect(all.body.search.truncated).toBe(false);
    const one = await cli(...search, "--limit", "1");
    expect(one.body.search.returned).toBe(1);
    expect(one.body.search.total).toBe(all.body.search.total);
    expect(one.body.search.truncated).toBe(all.body.search.total > 1);
    const valid = await cli(
      "validate",
      "--ppu",
      String(HV05.pixelsPerUnit),
      "--elevation",
      String(HV05.elevation),
      "--azimuth",
      "315",
      "--step",
      "0.5",
    );
    expect(valid.body.validation.compatible).toBe(true);
    expect(valid.body.validation.profile).toEqual(HV05);
    for (const argv of [
      ["validate", "--ppu", "x"],
      ["search", "--ppu", "32", "--step", "1"],
      [...search, "--bogus", "1"],
      ["nothing"],
    ]) {
      const bad = await cli(...argv);
      expect(bad.code).toBe(2);
      expect(bad.body.error.code).toBe("usage");
    }
  });
});
