// Pure spatial layer on the tiny authored stack: dictionary and selections, the shared sampling
// schedule, the plan-derived static scene and the profile rules of spatial outputs.

import { describe, expect, test } from "bun:test";
import { compileBundle } from "../../../src/domain";
import { planRealization, type RealizeTarget } from "../../../src/realize/plan";
import { scheduleOf } from "../../../src/spatial/produce";
import { boundsOf, dictionaryOf, selectMaps } from "../../../src/spatial/scene";
import {
  needsNativeEvaluation,
  staticScene,
} from "../../../src/spatial/static";
import { productionSeed } from "../../fixtures/production/seed";

const STACK: RealizeTarget = { kind: "asset", id: "stack.ts#stack" };

const compiled = (patch: (profile: Record<string, unknown>) => void) => {
  const bundle = JSON.parse(JSON.stringify(productionSeed()));
  patch(
    bundle.declarations.find(
      (d: { kind: string; id: string }) =>
        d.kind === "production" && d.id.endsWith("sprites"),
    ),
  );
  return compileBundle(bundle);
};
const profileOf = (patch: (p: Record<string, unknown>) => void = () => {}) => {
  const r = compiled(patch);
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
  const p = r.model.find("production", "stack.ts#sprites");
  if (!p) throw new Error("no profile");
  return p;
};
const rejected = (patch: (p: Record<string, unknown>) => void) => {
  const r = compiled(patch);
  return r.ok ? [] : r.diagnostics.map((d) => d.code);
};
const planned = (target: RealizeTarget) => {
  const r = compiled(() => {});
  if (!r.ok) throw new Error("seed");
  const p = planRealization(r.model, target, {});
  if (!p.ok) throw new Error(JSON.stringify(p.diagnostics));
  return p.plan;
};
const spatialOnly = (spatial: unknown) => (p: Record<string, unknown>) => {
  delete p.views;
  delete p.channels;
  delete p.depthRange;
  delete p.fps;
  p.spatial = spatial;
};

describe("profiles", () => {
  test("a spatial-only profile needs no views, channels, scale or fps", () => {
    const p = profileOf(spatialOnly({ times: [0.5, 0] }));
    expect([p.visual, p.channels, p.views]).toEqual([false, [], []]);
    expect(p.spatial.times).toEqual([0, 0.5]);
  });
  test("contradictory spatial settings are refused", () => {
    const map = (extra: object) => ({
      maps: [{ name: "m", space: "ground", cellSize: 1, ...extra }],
    });
    const select = [{ component: "" }];
    expect(rejected(spatialOnly({ times: [0, 0] }))).toContain(
      "production.spatial-times",
    );
    expect(rejected(spatialOnly(map({ select, cellSize: 0 })))).toContain(
      "production.map-cell-size",
    );
    expect(rejected(spatialOnly(map({ select, space: "sprite" })))).toContain(
      "production.map-space",
    );
    expect(rejected(spatialOnly(map({ select: [{}] })))).toContain(
      "production.map-selector",
    );
    expect(
      rejected((p) => {
        p.channels = ["identity"];
      }),
    ).toContain("production.channels");
    expect(
      rejected((p) => {
        delete p.views;
      }),
    ).toContain("production.views-missing");
  });
});

describe("schedule", () => {
  const drift: RealizeTarget = { ...STACK, animation: "drift" };
  test("frame and spatial times merge; each distinct time is one step", () => {
    const profile = profileOf((p) => {
      p.spatial = { times: [0, 0.13, 0.4] };
    });
    const s = scheduleOf(profile, planned(drift).motion);
    expect(s.frames.map((f) => f.timeSeconds)).toEqual([0, 0.4]);
    expect(s.spatialTimes).toEqual([0, 0.13, 0.4]);
    expect(s.steps).toEqual([
      { time: 0, frame: 0, spatial: 0 },
      { time: 0.13, frame: null, spatial: 1 },
      { time: 0.4, frame: 1, spatial: 2 },
    ]);
  });
  test("without explicit times the spatial times are the frame times", () => {
    const s = scheduleOf(profileOf(), planned(drift).motion);
    expect(s.spatialTimes).toEqual(s.frames.map((f) => f.timeSeconds));
  });
});

describe("static scene and dictionary", () => {
  test("cuboids are placed by the plan and owned by their components", () => {
    const plan = planned(STACK);
    expect(needsNativeEvaluation(plan)).toBe(false);
    const scene = staticScene(plan);
    const dictionary = dictionaryOf(plan);
    expect(dictionary.components.map((c) => [c.id, c.path])).toEqual(
      (plan.instances[0]?.components ?? []).map((path, i) => [i + 1, path]),
    );
    for (const cube of scene.cubes)
      expect(() =>
        dictionary.idOf(cube.instance, cube.component),
      ).not.toThrow();
    const max = boundsOf(scene.cubes.flatMap((c) => c.corners))?.max;
    expect(max?.[2]).toBe(3); // the front cell sits at z = 2 and is 1 m deep
    expect(
      selectMaps(
        [
          {
            name: "m",
            space: "ground",
            cellSize: 1,
            select: [{ instance: null, component: "", region: null }],
          },
        ],
        dictionary,
      )[0]?.components.size,
    ).toBe(dictionary.components.length);
  });
});
