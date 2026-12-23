import { describe, expect, test } from "bun:test";
import { createEvaluator } from "../../../src/particles/evaluate";
import { effectDataOf, resourceSlots } from "../../../src/particles/package";
import { renderVisual } from "../../../src/particles/scene";
import { tracked } from "./resolve";

const sample = () =>
  tracked("integration/fixtures/particle_sample.ts#pair", "flat").bundle;

describe("standalone sample", () => {
  test("alive counts and distinct identities", () => {
    const bundle = sample();
    const ev = createEvaluator(bundle, bundle.target.variantId);
    expect(ev.at(0.25, "o").length).toBe(4);
    expect(ev.at(0.75, "o").length).toBe(6);
    expect(ev.at(2, "o")).toEqual([]);
    const ids = ev.at(0.75, "o").map((p) => p.id);
    expect(new Set(ids).size).toBe(6);
    // repeated queries in any order give the same particles
    const again = ev.at(0.25, "o");
    ev.at(1.5, "o");
    expect(ev.at(0.25, "o")).toEqual(again);
    expect(ev.horizon).toBe(2);
  });

  test("one resource per variant, resolved data is source-qualified", () => {
    const bundle = sample();
    expect(bundle.visuals.length).toBe(2);
    expect(new Set(bundle.visuals.map((v) => v.definitionId)).size).toBe(1);
    expect(new Set(bundle.visuals.map((v) => v.variantId)).size).toBe(2);
    expect(bundle.emitters.length).toBe(2);
    expect(resourceSlots(bundle).length).toBe(2);
    expect(bundle.effects[0]?.context).toBeNull();
    const data = JSON.stringify(effectDataOf(bundle));
    expect(data).not.toContain("depth");
    for (const v of bundle.visuals)
      expect(v.definitionId).toEndWith(
        "library/particle_visual/voxel/visual.ts#voxel",
      );
  });

  test("static resources: size, offset and base opacity encoded once", () => {
    const bundle = sample();
    const images = bundle.visuals.map((v) =>
      renderVisual(v, bundle.profile, 0, 0, "neutral"),
    );
    const sorted = images.sort((a, b) => b.width - a.width);
    expect(sorted.map((i) => [i.width, i.height, ...i.offset])).toEqual([
      [10, 10, -5, -5],
      [6, 6, -3, -3],
    ]);
    for (const i of sorted) {
      const mid = ((i.height >> 1) * i.width + (i.width >> 1)) * 4;
      expect([...i.data.subarray(mid, mid + 4)]).toEqual([255, 255, 255, 166]);
    }
  });
});

describe("reference effects", () => {
  for (const [source, times] of [
    ["productions/particle_reference/smoke.ts#smoke", [1.5, 5.4]],
    ["productions/particle_reference/campfire.ts#campfire", [1.5, 7.2]],
    ["productions/particle_reference/splash.ts#splash", [0.3, 1]],
    ["productions/particle_reference/valve.ts#steam", [1.7, 3.5]],
  ] as const)
    test(source, () => {
      const profile = source.includes("valve") ? "closeup" : "review";
      const { bundle, context } = tracked(source, profile);
      const ev = createEvaluator(bundle, bundle.target.variantId);
      const identity = {
        r: [1, 0, 0, 0, 1, 0, 0, 0, 1] as const,
        t: [0, 0.72, 0] as const,
      };
      const [busy, done] = times;
      expect(ev.at(busy, "review", () => identity).length).toBeGreaterThan(4);
      expect(ev.at(done, "review", () => identity)).toEqual([]);
      expect(context === null).toBe(
        source.includes("smoke") || source.includes("splash"),
      );
    });
});
