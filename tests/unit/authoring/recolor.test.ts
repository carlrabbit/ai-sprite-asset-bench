import { describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import {
  geometry,
  material,
  model,
  type PhysicalAssetDef,
  physicalAsset,
} from "../../../src/author";
import { bundleOf } from "../../../src/author/bundle";
import { generatedDefinitions } from "../../../src/author/origin";
import { selectDefinitions } from "../../../src/author/select";
import { assembleScene, authorPhysical } from "../../../src/authoring/scene";
import { evaluateGeometry } from "../../../src/authoring/voxels";
import { compileBundle } from "../../../src/domain";
import { planRealization } from "../../../src/realize/plan";
import { recolorMaterialsOf } from "../../../src/spatial/produce";
import { repoRegistry } from "./helpers";

const root = resolve(import.meta.dir, "../../..");
const LIBRARY_WHITE =
  "library/material/tintable_white/material.ts#tintable_white";
const white = material("cloth", "#FFFFFF", { recolorable: true });

/** A 20 cm wall of two adjacent halves, optionally painted on its front face. */
function wall(left: unknown, right: unknown, paint?: string): PhysicalAssetDef {
  const half = (key: string, x: number, use: unknown) => ({
    key,
    minCm: [x, 0, 0] as const,
    sizeCm: [10, 20, 10] as const,
    material: use as string,
  });
  return physicalAsset({
    key: "wall",
    model: model({
      key: "recolor_wall",
      children: [
        {
          key: "slab",
          inline: {
            pieces: [half("left", -10, left), half("right", 0, right)],
            ...(paint
              ? {
                  regions: [
                    {
                      id: "front",
                      kind: "planar_region" as const,
                      role: "exterior_surface",
                      positionCm: [-10, 0, 10] as const,
                      sizeCm: [20, 20] as const,
                      stepCm: 1 as const,
                    },
                  ],
                  effects: [
                    {
                      region: "front",
                      use: "detailing.pattern",
                      parameters: {
                        kind: "fill",
                        rect_cm: [2, 2, 6, 6],
                        color: paint,
                      },
                    },
                  ],
                }
              : {}),
          },
        },
      ],
    }),
  });
}

/** `locate` only for assets of source modules; the walls below are built by the test itself. */
async function planned(
  def: PhysicalAssetDef,
  locate?: (file: string) => string,
) {
  const authored = authorPhysical(
    await repoRegistry(),
    def,
    locate ? { locate } : {},
  );
  const r = planRealization(authored.lowered.model, {
    kind: "asset",
    id: authored.lowered.assetId,
  });
  if (!r.ok) throw new Error(r.diagnostics[0]?.message);
  return r.plan;
}
const idsOf = (plan: Awaited<ReturnType<typeof planned>>) =>
  recolorMaterialsOf(plan).map((m) => m.materialId);

describe("recolorable materials", () => {
  test("identity is the material, never its RGB", async () => {
    const plan = await planned(wall(white, "#FFFFFF"));
    // equal color, different material: two boxes, one of them tintable
    expect(plan.instances[0]?.parts.flatMap((p) => p.boxes)).toHaveLength(2);
    expect(recolorMaterialsOf(plan)).toHaveLength(1);
    expect(
      recolorMaterialsOf(await planned(wall("#FFFFFF", "#804020"))),
    ).toEqual([]);
  });

  test("only a white base may be recolorable", async () => {
    const tan = material("tan", "#C0A080", { recolorable: true });
    const reg = await repoRegistry();
    expect(() => authorPhysical(reg, wall(tan, "#FFFFFF"))).toThrow(
      "base color must be #FFFFFF",
    );
    // typed declarations are checked by the domain too
    const r = compileBundle(bundleOf("workspace/x", [tan]));
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.diagnostics[0]?.code).toBe("material.recolorable-not-white");
    expect(compileBundle(bundleOf("workspace/x", [white])).ok).toBe(true);
    expect(() =>
      bundleOf("workspace/x", [white, material("cloth", "#FFFFFF")]),
    ).toThrow("two different definitions use the key 'cloth'");
  });

  test("detail on a tintable surface must stay neutral gray", async () => {
    const reg = await repoRegistry();
    expect(() =>
      authorPhysical(reg, wall(white, "#FFFFFF", "#C03020")),
    ).toThrow("not neutral gray");
    expect(() =>
      authorPhysical(reg, wall(white, "#FFFFFF", "#808080")),
    ).not.toThrow();
    // ordinary materials keep accepting colored detail
    expect(() =>
      authorPhysical(reg, wall("#FFFFFF", "#804020", "#C03020")),
    ).not.toThrow();
  });

  test("the reference figure declares two tints and leaves the rest alone", async () => {
    const selected = selectDefinitions(
      root,
      ["productions/appearance_reference/tinted.ts"],
      root,
      "workspace/",
      join(root, "library"),
    );
    const of = async (key: string) => {
      const def = selected.physical.find((a) => a.key === key);
      if (!def) throw new Error(`no asset ${key}`);
      return idsOf(await planned(def, selected.locate));
    };
    expect(await of("tinted")).toEqual([
      LIBRARY_WHITE,
      "workspace/productions/appearance_reference/tinted.ts#fabric",
    ]);
    expect(await of("painted")).toEqual([]);
  });
});

describe("recolorable material identity", () => {
  const FIRST = "workspace/tests/fixtures/recolor/first.ts";
  const SECOND = "workspace/tests/fixtures/recolor/second.ts";
  // each source selected and authored on its own, as independent production does
  const produced = async (file: "first" | "second", key: string) => {
    const selected = selectDefinitions(
      root,
      [`tests/fixtures/recolor/${file}.ts`],
      root,
      "workspace/",
      join(root, "library"),
    );
    const def = selected.physical.find((a) => a.key === key);
    if (!def) throw new Error(`no asset ${key}`);
    const scene = assembleScene(await repoRegistry(), {
      bundles: selected.bundles,
      physical: [def],
      locate: selected.locate,
    });
    const compiled = compileBundle(scene.bundle);
    if (!compiled.ok) throw new Error(compiled.diagnostics[0]?.message);
    const id = scene.assets[0]?.lowered.assetId as string;
    const plan = planRealization(compiled.model, { kind: "asset", id });
    if (!plan.ok) throw new Error(plan.diagnostics[0]?.message);
    return { plan: plan.plan };
  };

  test("a local key spelling a library id stays a local material", async () => {
    const mangled = await produced("first", "lookalikes");
    expect(idsOf(mangled.plan)).toEqual([
      LIBRARY_WHITE,
      `${FIRST}#material_2e_tintable_5f_white`,
    ]);
    const spelled = await produced("first", "lookalikes_local");
    expect(idsOf(spelled.plan)).toEqual([
      LIBRARY_WHITE,
      `${FIRST}#tintable_white`,
    ]);
    expect(recolorMaterialsOf(spelled.plan).map((m) => m.id)).toEqual([1, 2]);
  });

  test("a library material is one identity in every source", async () => {
    const one = await produced("first", "shared_first");
    const two = await produced("second", "shared_second");
    expect(idsOf(one.plan)).toEqual([LIBRARY_WHITE]);
    expect(idsOf(two.plan)).toEqual([LIBRARY_WHITE]);
  });

  test("equal keys and colors of different modules are different materials", async () => {
    // one asset uses both, so they have to stay apart inside one dictionary too
    const { plan } = await produced("second", "twins");
    expect(idsOf(plan)).toEqual([`${FIRST}#cloth`, `${SECOND}#cloth`]);
  });

  test("repeated references to one declaration stay one material", async () => {
    // a piece and a slot, next to the module's own typed declaration of the same material
    const { plan } = await produced("first", "repeated");
    expect(idsOf(plan)).toEqual([`${FIRST}#cloth`]);
    const slab = plan.instances[0]?.parts.find((p) => p.component === "slab");
    expect(slab?.boxes.map((b) => b.material)).toEqual([`${FIRST}#cloth`]);
  });

  test("voxel geometry names the same identities", async () => {
    const selected = selectDefinitions(
      root,
      ["tests/fixtures/recolor/first.ts#cloth"],
      root,
      "workspace/",
      join(root, "library"),
    );
    const cloth = selected.bundles[0]?.declarations[0]?.id;
    expect(cloth).toBe(`${FIRST}#cloth`);
    const { cloth: def } = await import("../../fixtures/recolor/first");
    const block = generatedDefinitions(() =>
      geometry({
        key: "block",
        size: [2, 1, 1],
        cellCm: 10,
        operations: [
          { op: "fill", material: def },
          { op: "point", material: "material.tintable_white", at: [1, 0, 0] },
        ],
      }),
    );
    const v = evaluateGeometry(
      block,
      "block",
      {},
      await repoRegistry(),
      "t",
      selected.locate,
    );
    expect(Object.keys(v.materials).sort()).toEqual([
      LIBRARY_WHITE,
      `${FIRST}#cloth`,
    ]);
  });
});
