import { describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import {
  material,
  model,
  type PhysicalAssetDef,
  physicalAsset,
} from "../../../src/author";
import { bundleOf } from "../../../src/author/bundle";
import { selectDefinitions } from "../../../src/author/select";
import { authorPhysical } from "../../../src/authoring/scene";
import { compileBundle } from "../../../src/domain";
import { planRealization } from "../../../src/realize/plan";
import { recolorMaterialsOf } from "../../../src/spatial/produce";
import { repoRegistry } from "./helpers";

const root = resolve(import.meta.dir, "../../..");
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

async function planned(def: PhysicalAssetDef) {
  const authored = authorPhysical(await repoRegistry(), def);
  const r = planRealization(authored.lowered.model, {
    kind: "asset",
    id: authored.lowered.assetId,
  });
  if (!r.ok) throw new Error(r.diagnostics[0]?.message);
  return r.plan;
}
const names = (ids: readonly { materialId: string }[]) =>
  ids.map((m) => m.materialId.slice(m.materialId.lastIndexOf("#") + 1));

describe("recolorable materials", () => {
  test("identity is the material, never its RGB", async () => {
    const plan = await planned(wall(white, "#FFFFFF"));
    // equal color, different material: two boxes, one of them tintable
    expect(plan.instances[0]?.parts.flatMap((p) => p.boxes)).toHaveLength(2);
    expect(recolorMaterialsOf(plan)).toEqual([
      { id: 1, materialId: expect.stringContaining("#tint_cloth") },
    ]);
    const two = await planned(wall(white, "material.tintable_white"));
    expect(names(recolorMaterialsOf(two))).toEqual([
      "tint_cloth",
      "tint_material_2e_tintable_5f_white",
    ]);
    expect(recolorMaterialsOf(two).map((m) => m.id)).toEqual([1, 2]);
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
      return names(recolorMaterialsOf(await planned(def)));
    };
    expect(await of("tinted")).toEqual(
      ["tint_material_2e_tintable_5f_white", "tint_fabric"].sort(),
    );
    expect(await of("painted")).toEqual([]);
  });
});
