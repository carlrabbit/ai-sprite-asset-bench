/**
 * appearance: variants and render-partition membership. Collections are checked against the
 * actual native cubes and hierarchy; priority is read from the persisted collection name.
 */
import { expect } from "bun:test";
import { transformSeed } from "../../tests/fixtures/realization/seeds";
import { type GroupContext, realizeOk } from "../context";
import { bb } from "../probe";

const T = "transform.voxel";

interface Coll {
  name: string;
  children: string[];
}

export async function appearance(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "appearance",
    "partitions are exact native collections independent of bones",
    async () => {
      await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const colls = await bb<Coll[]>(page, "collections");
      const by = Object.fromEntries(colls.map((c) => [c.name, c.children]));
      // Layer shell (priority 0); layer trim (10): its direct parts and its explicit `default` sublayer
      // are two independent partitions that share the semantic priority.
      expect(Object.keys(by).sort()).toEqual([
        "hinge_asset:shell@0",
        "hinge_asset:trim/default@10",
        "hinge_asset:trim@10",
      ]);
      expect(by["hinge_asset:shell@0"]).toEqual(["hinge_asset/shell:plate#0"]);
      expect(by["hinge_asset:trim@10"]).toEqual([
        "hinge_asset/trim:base_pin#0",
      ]);
      expect(by["hinge_asset:trim/default@10"]).toEqual([
        "hinge_asset/trim/default:child_pin#0",
      ]);
      // Membership is independent of the bone hierarchy: the semantic trim layer spans root and child.
      const parents = new Set<string>();
      for (const n of [
        ...(by["hinge_asset:trim@10"] ?? []),
        ...(by["hinge_asset:trim/default@10"] ?? []),
      ])
        parents.add(await bb<string>(page, "parentName", n));
      expect([...parents].sort()).toEqual([
        "hinge_asset/child",
        "hinge_asset/root",
      ]);
      // The bones are not reparented to organize layers.
      expect(await bb(page, "parentName", "hinge_asset/child")).toBe(
        "hinge_asset/root",
      );
      // Every cube belongs to exactly one partition.
      const members = colls.flatMap((c) => c.children).sort();
      expect(members).toEqual((await bb<string[]>(page, "cubes")).sort());
    },
  );

  await ctx.scenario(
    "appearance",
    "variant replaces only the shell layer",
    async () => {
      await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "teal_asset" },
      });
      const colls = await bb<Coll[]>(page, "collections");
      expect(colls.map((c) => c.name).sort()).toEqual([
        "teal_asset:shell@0",
        "teal_asset:trim/default@10",
        "teal_asset:trim@10",
      ]);
      // Replacement shell: pin (density 4, teal) instead of block (density 2, copper): a 0.25 cube.
      const plate = "teal_asset/shell:plate#0";
      const b = await bb<{ lo: number[]; hi: number[] }>(page, "bounds", plate);
      for (let i = 0; i < 3; i++)
        expect(
          Math.abs((b.hi[i] as number) - (b.lo[i] as number) - 0.25),
        ).toBeLessThan(1e-6);
      const faces = await bb<Record<string, { texture: string; rgb: string }>>(
        page,
        "faces",
        plate,
      );
      for (const f of Object.values(faces)) {
        expect(f.texture).toBe("mat:transform.voxel#teal");
        expect(f.rgb).toBe("#287F83");
      }
      // Same rig semantics, trim unchanged, and no copper left over in the project.
      expect(await bb(page, "parentName", plate)).toBe("teal_asset/child");
      expect(
        (await bb<{ name: string }[]>(page, "textures")).map((t) => t.name),
      ).toEqual(["mat:transform.voxel#teal"]);
      expect((await bb<string[]>(page, "cubes")).sort()).toEqual([
        "teal_asset/shell:plate#0",
        "teal_asset/trim/default:child_pin#0",
        "teal_asset/trim:base_pin#0",
      ]);
    },
  );
}
