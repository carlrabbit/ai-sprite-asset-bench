import { describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import { selectDefinitions } from "../../../src/author/select";
import { assembleScene, authorPhysical } from "../../../src/authoring/scene";
import { compileBundle } from "../../../src/domain";
import { planRealization } from "../../../src/realize/plan";
import { newInstances } from "../../../src/spatial/produce";
import { repoRegistry } from "./helpers";

const root = resolve(import.meta.dir, "../../..");
const ADULT = "humanoid.adult.standard";
const LARGE = "humanoid.adult.large";
const CHILD = "humanoid.child.standard";

const reference = () =>
  selectDefinitions(
    root,
    ["productions/spatial_reference/modular.ts"],
    root,
    "workspace/",
    join(root, "library"),
  );

const asset = (key: string) => {
  const found = reference().physical.find((a) => a.key === key);
  if (!found) throw new Error(`no asset ${key}`);
  return found;
};

async function sets(def: ReturnType<typeof asset>) {
  const a = authorPhysical(await repoRegistry(), def);
  return a.lowered.model.find("asset", a.lowered.assetId)?.compatibility;
}

describe("authored compatibility sets", () => {
  test("memberships are unique, in code-unit order, and optional", async () => {
    expect(await sets(asset("equipment"))).toEqual([LARGE, ADULT]);
    const crate = asset("crate");
    expect(
      await sets({ ...crate, compatibility: ["b", "a", "b", "B"] }),
    ).toEqual(["B", "a", "b"]);
    expect(await sets(crate)).toEqual([]);
    expect(await sets({ ...crate, compatibility: [] })).toEqual([]);
  });

  test("a blank id is rejected", async () => {
    const reg = await repoRegistry();
    for (const blank of ["", "  "])
      expect(() =>
        authorPhysical(reg, {
          ...asset("crate"),
          compatibility: [ADULT, blank],
        }),
      ).toThrow("compatibility set id must be a nonempty string");
  });

  test("membership and clip are published per instance, never inferred", async () => {
    const selected = reference();
    const scene = assembleScene(await repoRegistry(), {
      bundles: selected.bundles,
      physical: selected.physical,
      locate: selected.locate,
    });
    const compiled = compileBundle(scene.bundle);
    if (!compiled.ok) throw new Error(compiled.diagnostics[0]?.message);
    const instancesOf = (id: string) => {
      const planned = planRealization(compiled.model, {
        kind: "composition",
        id,
      });
      if (!planned.ok) throw new Error(planned.diagnostics[0]?.message);
      return newInstances(compiled.model, planned.plan);
    };

    expect(
      instancesOf("lineup").map((i) => [i.id, i.compatibilitySets, i.clip]),
    ).toEqual([
      ["wearer", [ADULT], null],
      ["jacket", [ADULT], null],
      // one asset twice: each instance carries its own list
      ["pack_a", [LARGE, ADULT], null],
      ["pack_b", [LARGE, ADULT], null],
      ["bystander", [CHILD], null],
      ["cargo", [], null],
    ]);

    const swing = "workspace/productions/spatial_reference/modular.ts#swing";
    expect(instancesOf("march").map((i) => [i.id, i.clip])).toEqual([
      ["wearer", { animationId: swing, startSeconds: 0 }],
      ["jacket", { animationId: swing, startSeconds: 0 }],
      ["pack_b", { animationId: swing, startSeconds: 0.25 }],
      ["cargo", null],
    ]);
  });
});
