import { describe, expect, test } from "bun:test";
import { type ProductionDef, production } from "../../../src/author/index";
import { bundle, codes, fails, mutate, ok } from "./helpers";

type Input = Omit<ProductionDef, "$def">;
const input = (extra: Partial<Input> = {}): Input => ({
  key: "p",
  elevation: 45,
  pixelsPerUnit: 64,
  fps: 10,
  depthRange: [-4, 4],
  channels: ["color", "depth"],
  ...extra,
});
const make = (extra: Partial<Input>) => bundle(production(input(extra)));
const profile = (extra: Partial<Input>) =>
  ok(make(extra)).find("production", "main.ts#p");
const bad = (extra: Partial<Input>) => codes(fails(make(extra)));

const CANON = [
  ["front", 0],
  ["front_left", 45],
  ["left", 90],
  ["back_left", 135],
  ["back", 180],
  ["back_right", 225],
  ["right", 270],
  ["front_right", 315],
] as const;
const views = (...v: [string, number][]) =>
  v.map(([name, azimuth]) => ({ name, azimuth }));

describe("views and directions", () => {
  const explicit = CANON.map(([name, azimuth]) => ({ name, azimuth }));

  test("eight explicit canonical views equal 'directions 8', in order, with canonical identities", () => {
    const a = profile({ views: explicit });
    const b = profile({ directions: 8 });
    expect(a?.views).toEqual(b?.views);
    expect(
      a?.views.map((v) => [v.index, v.name, v.azimuth, v.canonical]),
    ).toEqual(CANON.map(([n, az], i) => [i, n, az, true]));
    expect(a?.viewSource).toBe("views");
    expect(b?.viewSource).toBe("directions");
  });

  test("generated names: canonical where the angle matches the shorthand, view_i otherwise", () => {
    const of = (directions: number) => profile({ directions })?.views;
    expect(of(1)?.map((v) => v.name)).toEqual(["front"]);
    expect(of(2)?.map((v) => [v.name, v.azimuth])).toEqual([
      ["front", 0],
      ["back", 180],
    ]);
    expect(of(4)?.map((v) => v.name)).toEqual([
      "front",
      "left",
      "back",
      "right",
    ]);
    expect(of(3)?.map((v) => [v.name, v.azimuth, v.canonical])).toEqual([
      ["front", 0, true],
      ["view_1", 120, false],
      ["view_2", 240, false],
    ]);
    const v16 = of(16);
    expect(v16?.map((v) => v.name).slice(0, 4)).toEqual([
      "front",
      "view_1",
      "front_left",
      "view_3",
    ]);
    expect(v16?.[1]?.azimuth).toBe(22.5);
    expect(v16?.[15]?.azimuth).toBe(337.5);
    // generation is exact (integer arithmetic), never accumulated
    expect(of(7)?.[6]?.azimuth).toBe((360 * 6) / 7);
  });

  test("nonuniform and single custom views keep declaration order as the direction index", () => {
    const nonuniform = profile({
      views: views(["rear", 250], ["front", 0], ["side", 100.5]),
    });
    expect(
      nonuniform?.views.map((v) => [v.index, v.name, v.azimuth, v.canonical]),
    ).toEqual([
      [0, "rear", 250, false],
      [1, "front", 0, true],
      [2, "side", 100.5, false],
    ]);
    expect(profile({ views: views(["only", 33]) })?.views).toEqual([
      { index: 0, name: "only", azimuth: 33, canonical: false },
    ]);
  });

  test("invalid view sets are rejected", () => {
    const v = (...list: [string, number][]) => bad({ views: views(...list) });
    expect(v(["a", 10], ["b", 10])).toEqual(["production.view-duplicate"]);
    expect(v(["a", 0], ["b", -0])).toEqual(["production.view-duplicate"]);
    expect(v(["a", 10], ["a", 20])).toEqual(["production.view-duplicate"]);
    expect(v(["front", 10])).toEqual(["production.view-name"]);
    expect(v(["a", 360])).toEqual(["production.view-azimuth"]);
    expect(v(["a", -1])).toEqual(["production.view-azimuth"]);
    expect(bad({ directions: 0 })).toEqual(["production.directions"]);
    expect(bad({ directions: 2, views: views(["a", 1]) })).toEqual([
      "production.views-conflict",
    ]);
    expect(bad({})).toEqual(["production.views-missing"]);
  });
});

describe("elevation, scale, sampling and lighting", () => {
  const four = { directions: 4 };
  const eight = { directions: 8 };

  test("both vertical poles are valid elevations; beyond them is not", () => {
    for (const elevation of [90, -90, 0, 89.5])
      expect(profile({ ...four, elevation })?.elevation).toBe(elevation);
    for (const elevation of [90.1, -91, 180])
      expect(bad({ ...four, elevation })).toEqual(["production.elevation"]);
  });

  test("defaults: ambient 1, world lighting space, no lights means flat output", () => {
    expect(profile(eight)).toMatchObject({
      projection: "orthographic",
      elevation: 45,
      pixelsPerUnit: 64,
      fps: 10,
      depthRange: { min: -4, max: 4 },
      ambient: 1,
      lightingSpace: "world",
      lights: [],
      channels: ["color", "depth"],
      depthCompatible: true,
      unlit: true,
    });
  });

  test("lights are normalized; lighting space is selectable; ambient < 1 or lights make it lit", () => {
    const p = profile({
      ...eight,
      lightingSpace: "camera",
      ambient: 0.25,
      lights: [
        { direction: [0, 3, 4], intensity: 0.5 },
        { direction: [-1, 0, 0], intensity: 0 },
      ],
    });
    expect(p?.lightingSpace).toBe("camera");
    expect(p?.ambient).toBe(0.25);
    expect(p?.unlit).toBe(false);
    expect(p?.lights).toEqual([
      { direction: [0, 3, 4], unitDirection: [0, 0.6, 0.8], intensity: 0.5 },
      { direction: [-1, 0, 0], unitDirection: [-1, 0, 0], intensity: 0 },
    ]);
    expect(profile({ ...eight, lightingSpace: "asset" })?.lightingSpace).toBe(
      "asset",
    );
    expect(
      profile({ ...eight, lights: [{ direction: [1, 1, 1], intensity: 1 }] })
        ?.unlit,
    ).toBe(false);
    expect(profile({ ...eight, ambient: 1 })?.unlit).toBe(true);
  });

  test("a color-only profile is valid but not depth-compatible", () => {
    const p = profile({ ...eight, channels: ["color"] });
    expect(p?.channels).toEqual(["color"]);
    expect(p?.depthCompatible).toBe(false);
  });

  test("invalid scalar and combination values are rejected", () => {
    const of = (extra: Partial<Input>) => bad({ ...eight, ...extra });
    expect(of({ pixelsPerUnit: 0 })).toEqual(["production.pixels-per-unit"]);
    expect(of({ fps: -1 })).toEqual(["production.fps"]);
    expect(of({ depthRange: [4, -4] })).toEqual(["production.depth-range"]);
    expect(of({ depthRange: [2, 2] })).toEqual(["production.depth-range"]);
    expect(of({ channels: [] })).toEqual(["production.channels"]);
    expect(of({ channels: ["color", "color"] })).toEqual([
      "production.channels",
    ]);
    expect(of({ ambient: -0.5 })).toEqual(["production.ambient"]);
    expect(of({ lights: [{ direction: [0, 0, 0], intensity: 1 }] })).toEqual([
      "production.light-direction",
    ]);
    expect(of({ lights: [{ direction: [0, 1, 0], intensity: -1 }] })).toEqual([
      "production.light-intensity",
    ]);
    // missing fields, non-integer counts and unknown spaces are schema violations
    const broken = (patch: Record<string, unknown>) =>
      codes(
        fails(
          mutate(make(eight), (d) => {
            const p = d<"production">("p") as unknown as Record<
              string,
              unknown
            >;
            for (const [k, v] of Object.entries(patch))
              if (v === undefined) delete p[k];
              else p[k] = v;
          }),
        ),
      )[0];
    // fps is optional in the schema (spatial-only profiles have none) but required with views
    expect(broken({ fps: undefined })).toBe("production.field-missing");
    for (const patch of [
      { projection: undefined },
      { directions: 2.5 },
      { lightingSpace: "sky" },
    ])
      expect(broken(patch)).toBe("bundle.invalid");
  });
});

describe("orientation samples", () => {
  const sample = (name: string, x: number, y: number, z: number) => ({
    name,
    rotation: [x, y, z] as [number, number, number],
  });
  const of = (extra: Partial<Input>) => profile(extra)?.orientations ?? [];

  test("omitted means the single identity sample", () => {
    expect(of({ directions: 1 })).toEqual([
      {
        index: 0,
        name: "identity",
        rotationDegrees: [0, 0, 0],
        matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
        quaternion: [0, 0, 0, 1],
      },
    ]);
  });

  test("declaration order is kept and equal rotations under distinct names stay distinct", () => {
    const got = of({
      directions: 1,
      orientations: [sample("turned", 0, 90, 0), sample("again", 0, 450, 0)],
    });
    expect(got.map((o) => [o.index, o.name])).toEqual([
      [0, "turned"],
      [1, "again"],
    ]);
    expect(got[0]?.matrix).toEqual(got[1]?.matrix as never);
    expect(got[0]?.matrix).toEqual([0, 0, 1, 0, 1, 0, -1, 0, 0]);
  });

  test("an empty list, a repeated name and nonfinite angles are refused", () => {
    expect(bad({ directions: 1, orientations: [] })).toContain(
      "production.orientations-empty",
    );
    expect(
      bad({
        directions: 1,
        orientations: [sample("a", 0, 0, 0), sample("a", 0, 90, 0)],
      }),
    ).toContain("production.orientation-duplicate");
    expect(
      fails(
        mutate(make({ directions: 1 }), (get) => {
          (get<"production">("p") as { orientations?: unknown }).orientations =
            [sample("a", Number.POSITIVE_INFINITY, 0, 0)];
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});
