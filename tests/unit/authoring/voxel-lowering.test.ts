import { describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import type { PhysicalAssetDef } from "../../../src/author";
import { selectDefinitions } from "../../../src/author/select";
import { assembleScene, authorPhysical } from "../../../src/authoring/scene";
import { compileBundle } from "../../../src/domain";
import { planRealization } from "../../../src/realize/plan";
import { repoRegistry } from "./helpers";

const root = resolve(import.meta.dir, "../../..");
const FIXTURE = "tests/fixtures/voxel/assets.ts";
const select = () =>
  selectDefinitions(root, [FIXTURE], root, "workspace/", join(root, "library"));

async function produced(key: string, qualified: boolean) {
  const selected = select();
  const def = selected.physical.find((a) => a.key === key) as PhysicalAssetDef;
  const authored = authorPhysical(
    await repoRegistry(),
    def,
    qualified ? { locate: selected.locate } : {},
  );
  const plan = planRealization(authored.lowered.model, {
    kind: "asset",
    id: authored.lowered.assetId,
  });
  if (!plan.ok) throw new Error(plan.diagnostics[0]?.message);
  return { authored, plan: plan.plan };
}

type Plan = Awaited<ReturnType<typeof produced>>["plan"];
/**
 * Everything a part shows that does not depend on source naming: a geometry id hashes its content,
 * material identities included, so only its key is compared.
 */
const shape = (plan: Plan) =>
  plan.instances.flatMap((i) =>
    i.parts.map((p) => ({
      component: p.component,
      partition: p.partition,
      bone: p.bone,
      position: p.position,
      rotation: p.rotation,
      geometry: p.geometry.slice(p.geometry.indexOf("__")),
      boxes: p.boxes.map((b) => [b.lo, b.hi]),
    })),
  );
const EVALUATED = /^authoring#g[0-9a-f]{8}__(corner|tinted|column)$/;

describe("voxel geometry of source-qualified physical assets", () => {
  for (const key of ["plain", "mixed", "jointed"])
    test(`${key}: references the evaluated geometry, as unqualified authoring does`, async () => {
      const qualified = await produced(key, true);
      expect(qualified.authored.lowered.assetId).toBe(
        `authoring/workspace/${FIXTURE}#${key}`,
      );
      const parts = qualified.plan.instances.flatMap((i) => i.parts);
      for (const p of parts) expect(p.geometry).toMatch(EVALUATED);
      // no stub survives, and every geometry of the bundle is one the parts use
      const declared = qualified.authored.lowered.bundle.declarations
        .filter((d) => d.kind === "geometry")
        .map((d) => d.id);
      expect(declared.sort()).toEqual(
        [...new Set(parts.map((p) => p.geometry))].sort(),
      );
      expect(shape(qualified.plan)).toEqual(
        shape((await produced(key, false)).plan),
      );
    });

  test("occupancy, repetition and material identities survive", async () => {
    const { plan } = await produced("mixed", true);
    const parts = plan.instances[0]?.parts ?? [];
    const of = (component: string) => {
      const p = parts.find((x) => x.component === component);
      if (!p) throw new Error(`no part ${component}`);
      return p;
    };
    const cells = (component: string) =>
      of(component).boxes.reduce(
        (n, b) =>
          n +
          [0, 1, 2].reduce(
            (v, a) => v * ((b.cellHi[a] as number) - (b.cellLo[a] as number)),
            1,
          ),
        0,
      );
    expect(["base", "again", "top", "side"].map(cells)).toEqual([3, 3, 4, 3]);
    // equal geometry is one declaration placed twice
    expect(of("again").geometry).toBe(of("base").geometry);
    expect(of("again").position).not.toEqual(of("base").position);
    const file = `workspace/${FIXTURE}`;
    const library =
      "library/material/tintable_white/material.ts#tintable_white";
    const names = of("top").boxes.map((b) => b.material);
    expect(names.slice(0, 2)).toEqual([
      `${file}#cloth`,
      `${file}#tintable_white`,
    ]);
    expect(names[2]).toBe("rgb:#808080");
    expect(names[3]).toBe(library);
    expect(of("side").boxes.map((b) => b.material)).toEqual([`${file}#cloth`]);
    // the column keeps its own origin, 10 cm from its allocation's corner
    expect(of("side").boxes[0]?.lo[0]).toBeCloseTo(-0.1);
  });

  test("bindings keep their bones and partitions", async () => {
    const { plan } = await produced("jointed", true);
    expect(
      plan.instances[0]?.parts.map((p) => [p.component, p.partition, p.bone]),
    ).toEqual([
      ["base", "body", "root"],
      ["again", "gear", "lid"],
    ]);
  });

  test("a composition of several source-qualified assets compiles and plans", async () => {
    const selected = select();
    const scene = assembleScene(await repoRegistry(), {
      bundles: selected.bundles,
      physical: selected.physical,
      locate: selected.locate,
    });
    const compiled = compileBundle(scene.bundle);
    if (!compiled.ok) throw new Error(compiled.diagnostics[0]?.message);
    const plan = planRealization(compiled.model, {
      kind: "composition",
      id: `workspace/${FIXTURE}#room`,
    });
    if (!plan.ok) throw new Error(plan.diagnostics[0]?.message);
    expect(plan.plan.instances.map((i) => i.name)).toEqual([
      "first",
      "second",
      "third",
    ]);
    const parts = plan.plan.instances.flatMap((i) => i.parts);
    expect(parts).toHaveLength(7);
    for (const p of parts) expect(p.geometry).toMatch(EVALUATED);
    // the gray corner is one declaration across all three assets
    expect(
      new Set(parts.map((p) => p.geometry).filter((g) => g.endsWith("corner")))
        .size,
    ).toBe(1);
  });
});
