import { describe, expect, test } from "bun:test";
import { codes, edit, fails, ok } from "./helpers";

const PROD = (views: string, extra = "") =>
  [
    "production p",
    "    projection orthographic",
    "    elevation 45",
    ...views.split("\n").map((l) => `    ${l}`),
    "    pixels_per_unit 64",
    "    fps 10",
    "    depth_range -4 4",
    "    channels",
    "        color",
    "        depth",
    ...extra
      .split("\n")
      .filter((l) => l !== "")
      .map((l) => `    ${l}`),
    "",
  ].join("\n");

const profile = (views: string, extra = "") =>
  ok({ "main.voxel": PROD(views, extra) }).find("production", "main.voxel#p");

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

describe("views and directions", () => {
  const explicit = CANON.map(([n, a]) => `    ${n} ${a}`).join("\n");

  test("eight explicit canonical views equal 'directions 8', in order, with canonical identities", () => {
    const a = profile(`views\n${explicit}`);
    const b = profile("directions 8");
    expect(a?.views).toEqual(b?.views);
    expect(
      a?.views.map((v) => [v.index, v.name, v.azimuth, v.canonical]),
    ).toEqual(CANON.map(([n, az], i) => [i, n, az, true]));
    expect(a?.viewSource).toBe("views");
    expect(b?.viewSource).toBe("directions");
  });

  test("generated names: canonical where the angle matches the shorthand, view_i otherwise", () => {
    expect(profile("directions 1")?.views.map((v) => v.name)).toEqual([
      "front",
    ]);
    expect(
      profile("directions 2")?.views.map((v) => [v.name, v.azimuth]),
    ).toEqual([
      ["front", 0],
      ["back", 180],
    ]);
    expect(profile("directions 4")?.views.map((v) => v.name)).toEqual([
      "front",
      "left",
      "back",
      "right",
    ]);
    expect(
      profile("directions 3")?.views.map((v) => [
        v.name,
        v.azimuth,
        v.canonical,
      ]),
    ).toEqual([
      ["front", 0, true],
      ["view_1", 120, false],
      ["view_2", 240, false],
    ]);
    const v16 = profile("directions 16")?.views;
    expect(v16?.map((v) => v.name).slice(0, 4)).toEqual([
      "front",
      "view_1",
      "front_left",
      "view_3",
    ]);
    expect(v16?.[1]?.azimuth).toBe(22.5);
    expect(v16?.[15]?.azimuth).toBe(337.5);
    // generation is exact (integer arithmetic), never accumulated
    expect(profile("directions 7")?.views[6]?.azimuth).toBe((360 * 6) / 7);
  });

  test("nonuniform and single custom views keep declaration order as the direction index", () => {
    const nonuniform = profile(
      "views\n    rear 250\n    front 0\n    side 100.5",
    );
    expect(
      nonuniform?.views.map((v) => [v.index, v.name, v.azimuth, v.canonical]),
    ).toEqual([
      [0, "rear", 250, false],
      [1, "front", 0, true],
      [2, "side", 100.5, false],
    ]);
    expect(profile("views\n    only 33")?.views).toEqual([
      { index: 0, name: "only", azimuth: 33, canonical: false },
    ]);
  });

  test("invalid view sets are rejected", () => {
    const bad = (views: string) => codes(fails({ "main.voxel": PROD(views) }));
    expect(bad("views\n    a 10\n    b 10")).toEqual([
      "production.view-duplicate",
    ]);
    expect(bad("views\n    a 0\n    b 0.0")).toEqual([
      "production.view-duplicate",
    ]);
    expect(bad("views\n    a 10\n    a 20")).toEqual([
      "production.view-duplicate",
    ]);
    expect(bad("views\n    front 10")).toEqual(["production.view-name"]);
    expect(bad("views\n    a 360")).toEqual(["production.view-azimuth"]);
    expect(bad("views\n    a -1")).toEqual(["production.view-azimuth"]);
    expect(bad("directions 0")).toEqual(["production.directions"]);
    expect(bad("directions 2\nviews\n    a 1")).toEqual([
      "production.views-conflict",
    ]);
    expect(
      codes(
        fails({
          "main.voxel": PROD("directions 2").replace("    directions 2\n", ""),
        }),
      ),
    ).toEqual(["production.views-missing"]);
  });
});

describe("elevation, scale, sampling and lighting", () => {
  test("both vertical poles are valid elevations; beyond them is not", () => {
    for (const e of [90, -90, 0, 89.5]) {
      const src = edit(PROD("directions 4"), "elevation 45", `elevation ${e}`);
      expect(
        ok({ "main.voxel": src }).find("production", "main.voxel#p")?.elevation,
      ).toBe(e);
    }
    for (const e of ["90.1", "-91", "180"]) {
      const src = edit(PROD("directions 4"), "elevation 45", `elevation ${e}`);
      expect(codes(fails({ "main.voxel": src }))).toEqual([
        "production.elevation",
      ]);
    }
  });

  test("defaults: ambient 1, world lighting space, no lights means flat output", () => {
    const p = profile("directions 8");
    expect(p).toMatchObject({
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
    const p = profile(
      "directions 8",
      "lighting_space camera\nambient 0.25\nlight direction 0 3 4 intensity 0.5\nlight direction -1 0 0 intensity 0",
    );
    expect(p?.lightingSpace).toBe("camera");
    expect(p?.ambient).toBe(0.25);
    expect(p?.unlit).toBe(false);
    expect(p?.lights).toEqual([
      { direction: [0, 3, 4], unitDirection: [0, 0.6, 0.8], intensity: 0.5 },
      { direction: [-1, 0, 0], unitDirection: [-1, 0, 0], intensity: 0 },
    ]);
    expect(profile("directions 8", "lighting_space asset")?.lightingSpace).toBe(
      "asset",
    );
    expect(
      profile("directions 8", "light direction 1 1 1 intensity 1")?.unlit,
    ).toBe(false);
    expect(profile("directions 8", "ambient 1")?.unlit).toBe(true);
  });

  test("a color-only profile is valid but not depth-compatible", () => {
    const src = edit(PROD("directions 8"), "        depth\n", "");
    const p = ok({ "main.voxel": src }).find("production", "main.voxel#p");
    expect(p?.channels).toEqual(["color"]);
    expect(p?.depthCompatible).toBe(false);
  });

  test("invalid scalar and combination values are rejected", () => {
    const p = PROD("directions 8");
    const bad = (from: string, to: string) =>
      codes(fails({ "main.voxel": edit(p, from, to) }));
    expect(bad("pixels_per_unit 64", "pixels_per_unit 0")).toEqual([
      "production.pixels-per-unit",
    ]);
    expect(bad("fps 10", "fps -1")).toEqual(["production.fps"]);
    expect(bad("depth_range -4 4", "depth_range 4 -4")).toEqual([
      "production.depth-range",
    ]);
    expect(bad("depth_range -4 4", "depth_range 2 2")).toEqual([
      "production.depth-range",
    ]);
    expect(bad("        color\n", "")).toEqual(["production.channels"]);
    expect(bad("        depth\n", "        color\n")).toEqual([
      "production.channels",
    ]);
    expect(bad("directions 8", "directions 8\n    ambient -0.5")).toEqual([
      "production.ambient",
    ]);
    expect(
      bad(
        "directions 8",
        "directions 8\n    light direction 0 0 0 intensity 1",
      ),
    ).toEqual(["production.light-direction"]);
    expect(
      bad(
        "directions 8",
        "directions 8\n    light direction 0 1 0 intensity -1",
      ),
    ).toEqual(["production.light-intensity"]);
    expect(bad("directions 8", "directions 8\n    directions 4")).toEqual([
      "decl.duplicate-field",
    ]);
    expect(bad("    fps 10\n", "")).toEqual(["decl.missing-field"]);
    expect(bad("    projection orthographic\n", "")).toEqual([
      "decl.missing-field",
    ]);
    // grammar-level rejects: non-integer direction count, unknown lighting space
    expect(bad("directions 8", "directions 2.5")[0]).toBe(
      "syntax.unexpected-token",
    );
    expect(bad("directions 8", "directions 8\n    lighting_space sky")[0]).toBe(
      "syntax.unexpected-token",
    );
  });
});
