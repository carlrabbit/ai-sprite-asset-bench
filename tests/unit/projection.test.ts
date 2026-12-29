import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { run } from "../../src/cli/main";
import { cameraBasis, project } from "../../src/preview/camera";
import {
  ProjectionError,
  ProjectionUnsupportedError,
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
  test("hv05 puts 50 cm steps on (11,-7), (0,-12) and (11,7), an exact profile proven to exist", () => {
    const v = validateProfile(HV05, HALF);
    expect(v.compatible).toBe(true);
    expect(v.axes.x.integer).toEqual([11, -7]);
    expect(v.axes.y?.integer).toEqual([0, -12]);
    expect(v.axes.z.integer).toEqual([11, 7]);
    expect(v.axes.x.centreTies).toBe(true);
    expect(v.axes.y?.centreTies).toBe(false);
    expect(v.exactProfileProven).toBe(true);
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
          pixelsPerUnit: { desired: 2e5, deviation: 2e5 },
          azimuth: { desired: 0, deviation: 180 },
          intervals: { x: 1, z: 1 },
        }),
      ),
    ).toThrow(/narrow/);
  });
});

const fixed = (desired: number) => ({ desired, deviation: 0 });
const flat = (
  ppu: SearchRequest["pixelsPerUnit"],
  over: Partial<SearchRequest> = {},
): SearchRequest => ({
  pixelsPerUnit: ppu,
  elevation: fixed(0),
  azimuth: fixed(0),
  intervals: { x: 1, z: 1 },
  tolerancePx: 1e-6,
  ...over,
});

/** Every candidate validates and stays within the requested bounds. */
function sound(r: SearchRequest) {
  const found = searchProfiles(r);
  for (const c of found.candidates) {
    expect(
      validateProfile(c.profile, r.intervals, r.tolerancePx).compatible,
    ).toBe(true);
    for (const k of ["pixelsPerUnit", "elevation", "azimuth"] as const)
      expect(Math.abs(c.deviation[k])).toBeLessThanOrEqual(
        r[k].deviation * (1 + 1e-9) + 1e-12,
      );
  }
  return found;
}

describe("search agrees with validation", () => {
  test("a fixed profile within tolerance of the lattice is found as supplied", () => {
    const found = sound(flat(fixed(10.0000005)));
    expect(found.status).toBe("found");
    expect(found.candidates.map((c) => c.profile)).toEqual([
      { pixelsPerUnit: 10.0000005, elevation: 0, azimuth: 0 },
    ]);
    expect(found.candidates[0]?.axes.x.integer).toEqual([10, 0]);
    expect(found.candidates[0]?.exactProfileProven).toBe(false);
  });

  test("tolerance applies to residuals only, on both sides of the limit", () => {
    for (const [ppu, ok] of [
      [10.0000009, true],
      [9.9999991, true],
      [10.0000012, false],
      [9.9999988, false],
    ] as const) {
      const profile = { pixelsPerUnit: ppu, elevation: 0, azimuth: 0 };
      expect(validateProfile(profile, { x: 1, z: 1 }, 1e-6).compatible).toBe(
        ok,
      );
      expect(sound(flat(fixed(ppu))).status).toBe(ok ? "found" : "none");
    }
    // bounds are not widened by the tolerance: 10 itself is outside this one
    const above = sound(flat({ desired: 10.0000008, deviation: 2e-7 }));
    expect(above.candidates).toHaveLength(1);
    expect(above.candidates[0]?.profile.pixelsPerUnit).toBe(10.0000008 - 2e-7);
  });

  test("each parameter fixed off the exact profile by less than the tolerance", () => {
    const base = {
      intervals: HALF,
      tolerancePx: 1e-6,
      azimuth: fixed(315),
    };
    for (const [ppu, elevation] of [
      [HV05.pixelsPerUnit + 1e-6, HV05.elevation],
      [HV05.pixelsPerUnit, HV05.elevation + 1e-6],
    ] as const) {
      const profile = { pixelsPerUnit: ppu, elevation, azimuth: 315 };
      expect(validateProfile(profile, HALF, 1e-6).compatible).toBe(true);
      const found = sound({
        ...base,
        pixelsPerUnit: fixed(ppu),
        elevation: fixed(elevation),
      });
      expect(found.candidates.map((c) => c.profile)).toEqual([profile]);
    }
    // fixed scale, free elevation: the refinement compensates what the exact solution cannot
    const one = sound({
      ...base,
      pixelsPerUnit: fixed(HV05.pixelsPerUnit + 1e-6),
      elevation: { desired: 39.5, deviation: 0.1 },
    });
    expect(one.status).toBe("found");
    const turned = sound({
      ...base,
      pixelsPerUnit: fixed(HV05.pixelsPerUnit + 1e-6),
      elevation: fixed(HV05.elevation),
      azimuth: { desired: 315, deviation: 1 },
    });
    expect(turned.status).toBe("found");
  });

  test("random profiles near the lattice are all found", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const exact = searchProfiles(request({ tolerancePx: 1e-6 })).candidates;
    let checked = 0;
    for (const c of exact) {
      for (let i = 0; i < 40; i++) {
        const profile = {
          pixelsPerUnit: c.profile.pixelsPerUnit + (random() - 0.5) * 4e-6,
          elevation: c.profile.elevation + (random() - 0.5) * 1e-5,
          azimuth: 315,
        };
        if (!validateProfile(profile, HALF, 1e-6).compatible) continue;
        checked++;
        const found = searchProfiles({
          pixelsPerUnit: fixed(profile.pixelsPerUnit),
          elevation: fixed(profile.elevation),
          azimuth: fixed(315),
          intervals: HALF,
          tolerancePx: 1e-6,
        });
        expect(found.candidates.map((f) => f.profile)).toEqual([profile]);
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("representable range", () => {
  const profile = (pixelsPerUnit: number) => ({
    pixelsPerUnit,
    elevation: 0,
    azimuth: 0,
  });
  const steps = (g: number) => ({ x: g, z: g });

  test("magnitudes that cannot be resolved are unsupported, not compatible", () => {
    for (const [ppu, g] of [
      [1e17 + 16, 1],
      [2 ** 53, 1],
      [1e308, 10],
      [1e200, 1e200],
      [1e-300, 1],
      [1, 1e-320],
      [1e-10, 1],
    ] as const)
      expect(() => validateProfile(profile(ppu), steps(g))).toThrow(
        ProjectionUnsupportedError,
      );
    const limit = 1e-9 / (8 * Number.EPSILON);
    expect(validateProfile(profile(limit), steps(1)).tolerancePx).toBe(1e-9);
    expect(() => validateProfile(profile(limit * 1.01), steps(1))).toThrow(
      /cannot be resolved/,
    );
    expect(() => validateProfile(profile(10), steps(1), 1e-300)).toThrow(
      ProjectionUnsupportedError,
    );
  });

  test("search refuses them instead of looping or reporting none", () => {
    for (const r of [
      flat(fixed(1e17)),
      flat({ desired: 1e308, deviation: 1e308 }),
      flat({ desired: 10, deviation: 1e300 }),
      flat(fixed(10), { intervals: { x: 1e300, z: 1 } }),
      flat(fixed(10), { intervals: { x: 1e-320, z: 1 } }),
      flat(
        { desired: 1e5, deviation: 1e5 },
        {
          azimuth: { desired: 0, deviation: 180 },
        },
      ),
    ])
      expect(() => searchProfiles(r)).toThrow(ProjectionUnsupportedError);
  });

  test("extreme finite angles and small residuals stay well defined", () => {
    const v = validateProfile({ ...HV05, azimuth: 315 + 360 * 2 ** 40 }, HALF);
    expect(v.compatible).toBe(true);
    const far = validateProfile({ ...HV05, azimuth: 1e300 }, HALF);
    expect(Number.isFinite(far.maxResidualPx)).toBe(true);
    // a lower bound at or below zero is clipped to the smallest resolvable scale
    const wide = sound(flat({ desired: 10, deviation: 20 }));
    expect(wide.bounds.pixelsPerUnit[0]).toBeGreaterThan(0);
    expect(wide.candidates).toHaveLength(30);
  });

  test("the proof needs intervals that are exactly whole micrometres", () => {
    const off = { x: 0.5, z: 0.5, y: 0.5 + 1e-13 };
    const v = validateProfile(HV05, off);
    expect(v.compatible).toBe(true);
    expect(v.exactProfileProven).toBe(false);
  });
});

describe("what a search establishes", () => {
  const free = { desired: 35, deviation: 1e-6 };

  test("a fixed incompatible profile is conclusively none", () => {
    const found = searchProfiles(
      request({
        pixelsPerUnit: fixed(32),
        elevation: fixed(35),
      }),
    );
    expect(found).toMatchObject({ status: "none", complete: true });
    expect(found.candidates).toEqual([]);
  });

  test("a fixed compatible profile is complete, and hv05 keeps its precision", () => {
    const found = sound(
      request({
        pixelsPerUnit: fixed(HV05.pixelsPerUnit),
        elevation: fixed(HV05.elevation),
      }),
    );
    expect(found).toMatchObject({ status: "found", complete: true });
    expect(found.candidates.map((c) => c.profile)).toEqual([HV05]);
    expect(found.candidates[0]?.exactProfileProven).toBe(true);
  });

  test("a free parameter is never complete and never none", () => {
    const found = sound(request());
    expect(found).toMatchObject({ status: "found", complete: false });
    expect(found.candidates.some((c) => same(c.profile, HV05))).toBe(true);
    for (const over of [
      { pixelsPerUnit: fixed(32), elevation: free },
      { pixelsPerUnit: { desired: 32, deviation: 1e-6 }, elevation: fixed(35) },
      {
        pixelsPerUnit: fixed(32),
        elevation: fixed(35),
        azimuth: { desired: 315, deviation: 1e-6 },
      },
    ]) {
      const empty = searchProfiles(request(over));
      expect(empty.candidates).toEqual([]);
      expect(empty).toMatchObject({ status: "inconclusive", complete: false });
    }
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

  test("status and completeness are serialized; error codes differ", async () => {
    const fixedArgs = (ppu: string, elevation: string, deviation = "0") => [
      "search",
      "--ppu",
      ppu,
      "--ppu-deviation",
      "0",
      "--elevation",
      elevation,
      "--elevation-deviation",
      deviation,
      "--azimuth",
      "315",
      "--step",
      "0.5",
      "--step-vertical",
      "0.5",
    ];
    for (const [argv, status, complete] of [
      [fixedArgs("32", "35"), "none", true],
      [fixedArgs("32", "35", "0.000001"), "inconclusive", false],
      [
        fixedArgs(String(HV05.pixelsPerUnit), String(HV05.elevation)),
        "found",
        true,
      ],
      [search, "found", false],
    ] as const) {
      const out = await cli(...argv);
      expect(out.code).toBe(0);
      expect(out.body.search).toMatchObject({ status, complete });
    }
    for (const [argv, code] of [
      [fixedArgs("-1", "35"), "usage"],
      [fixedArgs("1e17", "35"), "unsupported"],
    ] as const) {
      const out = await cli(...argv);
      expect(out.code).toBe(2);
      expect(out.body.ok).toBe(false);
      expect(out.body.error.code).toBe(code);
    }
  });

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
