/**
 * lifecycle: the original M0001 fixture lifecycle, the product plugin's load/reload/uninstall,
 * replacement of an owned generated project, failure isolation and unrelated-project safety.
 */
import { expect } from "bun:test";
import { transformSeed } from "../../tests/fixtures/realization/seeds";
import {
  expectNear,
  type Failure,
  type GroupContext,
  op,
  PRODUCT_ID,
  realize,
  realizeOk,
} from "../context";
import { waitFor } from "../host";
import { bb } from "../probe";
import { fixtureLifecycle } from "../scenarios";

const T = "transform.voxel";
const ACTION = "ai_sprite_asset_bench_realize";

const productState = (page: GroupContext["page"]) =>
  page.evaluate(
    ([id, action]) => {
      const s = (
        globalThis as unknown as {
          __aiSpriteAssetBenchState?: Record<string, number>;
        }
      ).__aiSpriteAssetBenchState;
      return {
        state: s ? { ...s } : null,
        registered: Boolean(Plugins.registered[id as string]),
        pluginCount: Plugins.all.filter((p) => p.id === id).length,
        api: Boolean(
          (globalThis as { AiSpriteAssetBench?: unknown }).AiSpriteAssetBench,
        ),
        actions: Object.keys(BarItems).filter((k) => k === action).length,
      };
    },
    [PRODUCT_ID, ACTION] as const,
  );

/** A disposable, unrelated project the product must never touch. */
async function createUnrelated(page: GroupContext["page"]) {
  return await page.evaluate(() => {
    newProject(Formats.free as ModelFormat);
    Project.name = "unrelated_user_model";
    const c = new Cube({
      name: "unrelated_cube",
      from: [0, 0, 0],
      to: [4, 4, 4],
    }).init();
    return { uuid: Project.uuid, cube: c.uuid };
  });
}
const unrelatedState = (page: GroupContext["page"], uuid: string) =>
  page.evaluate((u) => {
    const p = ModelProject.all.find((x) => x.uuid === u);
    return p
      ? {
          exists: true,
          name: p.name,
          cubes: p.elements.filter((e) => e.type === "cube").map((e) => e.name),
          selected: Project === p,
        }
      : { exists: false };
  }, uuid);

export async function lifecycle(ctx: GroupContext): Promise<void> {
  const { page } = ctx;

  await ctx.scenario(
    "lifecycle",
    "M0001 fixture lifecycle: load, reload, uninstall",
    async () => {
      await fixtureLifecycle(page);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "product plugin: load, reload, uninstall without side effects",
    async () => {
      const loaded = await productState(page);
      expect(loaded).toMatchObject({
        registered: true,
        pluginCount: 1,
        api: true,
        actions: 1,
      });
      const loadsBefore = loaded.state?.loads ?? 0;
      const unrelated = await createUnrelated(page);

      await page.evaluate(
        (id) => Plugins.registered[id as string]?.reload(),
        PRODUCT_ID,
      );
      const reloaded = await waitFor(
        "product reload",
        async () => {
          const s = await productState(page);
          return s.state?.loads === loadsBefore + 1 && s.api && s.actions === 1
            ? s
            : undefined;
        },
        10_000,
      );
      expect(reloaded).toMatchObject({ pluginCount: 1, actions: 1 });
      expect(reloaded.state?.activeActions).toBe(1);
      // The operations still work after a reload.
      expect(
        (await op<{ ok: boolean }>(page, "ownedKeys")).ok === undefined,
      ).toBe(true);

      await page.evaluate(
        (id) => Plugins.registered[id as string]?.uninstall(),
        PRODUCT_ID,
      );
      const gone = await productState(page);
      expect(gone).toMatchObject({
        registered: false,
        pluginCount: 0,
        api: false,
        actions: 0,
      });
      expect(gone.state?.activeActions).toBe(0);
      // Unload never closes or edits the user's open projects.
      expect(await unrelatedState(page, unrelated.uuid)).toMatchObject({
        exists: true,
        name: "unrelated_user_model",
        cubes: ["unrelated_cube"],
      });
      await ctx.ensureProduct(); // later scenarios establish their own registration
      expect((await productState(page)).api).toBe(true);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "editor invocation: registered action and the form entry the dialog uses",
    async () => {
      expect((await productState(page)).actions).toBe(1);
      const labelled = await page.evaluate((id) => {
        const a = BarItems[id as string] as Action | undefined;
        return a
          ? { name: a.name, hasClick: typeof a.click === "function" }
          : null;
      }, ACTION);
      expect(labelled).toEqual({
        name: "Realize voxel DSL target...",
        hasClick: true,
      });
      const r = await page.evaluate(
        (files) =>
          (
            globalThis as unknown as {
              AiSpriteAssetBench: {
                realizeFromForm(
                  f: unknown,
                ): Promise<{ ok: boolean; summary?: { key: string } }>;
              };
            }
          ).AiSpriteAssetBench.realizeFromForm({
            files,
            entry: "transform.voxel",
            kind: "asset",
            target: "teal_asset",
            pose: "",
          }),
        transformSeed(),
      );
      expect(r.ok).toBe(true);
      expect(r.summary?.key).toBe("asset:transform.voxel#teal_asset");
      expect(await bb(page, "count", "teal_asset/root")).toBe(1);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "replacement: new generation replaces only the owned project",
    async () => {
      const unrelated = await createUnrelated(page);
      const snapshot = transformSeed();
      const first = await realizeOk(page, {
        snapshot,
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const projectsAfterFirst = (await bb<{ open: number }>(page, "project"))
        .open;
      expect(projectsAfterFirst).toBe(2);

      // Without authorization an owned target is not replaced.
      const denied = await realize(page, {
        snapshot,
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      expect(denied.ok).toBe(false);
      expect((denied as { failure: Failure }).failure.code).toBe(
        "lifecycle.target-exists",
      );
      expect((await bb<{ open: number }>(page, "project")).open).toBe(2);

      // Revised source: copper recoloured and the plate swapped for the pin; replacement authorized.
      const revised = {
        [T]: (snapshot[T] as string).replace("#B87333", "#112233"),
      };
      const next = await realizeOk(page, {
        snapshot: revised,
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
        replace: true,
      });
      expect(next.summary.projectUuid).not.toBe(first.summary.projectUuid);
      expect((await bb<{ open: number }>(page, "project")).open).toBe(2); // old closed, new opened, unrelated kept
      const exists = await page.evaluate(
        (u) => ModelProject.all.some((p) => p.uuid === u),
        first.summary.projectUuid,
      );
      expect(exists).toBe(false);
      // No stale objects of the previous realization in the new project.
      const textures = await bb<{ name: string; rgb: string }[]>(
        page,
        "textures",
      );
      expect(
        textures.find((t) => t.name === "mat:transform.voxel#copper")?.rgb,
      ).toBe("#112233");
      expect(textures).toHaveLength(2);
      expect(await bb(page, "count", "hinge_asset/root")).toBe(1);
      expect((await bb<string[]>(page, "collections")).length).toBe(3);
      // The unrelated project is untouched.
      expect(await unrelatedState(page, unrelated.uuid)).toMatchObject({
        exists: true,
        name: "unrelated_user_model",
        cubes: ["unrelated_cube"],
      });
    },
  );

  await ctx.scenario(
    "lifecycle",
    "invalid source and wrong target leave the prior good project alone",
    async () => {
      const unrelated = await createUnrelated(page);
      const good = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const goodCubes = await bb<string[]>(page, "cubes");

      const broken = {
        [T]: `${transformSeed()[T]}\ngeometry broken\n    size 0 1 1\n`,
      };
      const bad = await realize(page, {
        snapshot: broken,
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
        replace: true,
      });
      expect(bad.ok).toBe(false);
      const f = (bad as { failure: Failure }).failure;
      expect(f.phase).toBe("source");
      expect(f.diagnostics?.length ?? 0).toBeGreaterThan(0);
      expect(f.message.length).toBeGreaterThan(10);

      const wrong = await realize(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "no_such_asset" },
        replace: true,
      });
      expect(wrong.ok).toBe(false);
      expect((wrong as { failure: Failure }).failure.phase).toBe("target");
      expect((wrong as { failure: Failure }).failure.code).toBe(
        "realize.unknown-target",
      );

      const notAnAsset = await realize(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "composition", id: "hinge_asset" },
        replace: true,
      });
      expect(notAnAsset.ok).toBe(false);

      // The prior good project is exactly as it was; so is the unrelated one.
      expect((await bb<{ open: number }>(page, "project")).open).toBe(2);
      expect(
        await page.evaluate(
          (u) => ModelProject.all.some((p) => p.uuid === u),
          good.summary.projectUuid,
        ),
      ).toBe(true);
      expect(await bb<string[]>(page, "cubes")).toEqual(goodCubes);
      expectNear(
        await bb(page, "pos", "hinge_asset/child"),
        [0, 4, 3],
        1e-6,
        "prior pose intact",
      );
      expect(await unrelatedState(page, unrelated.uuid)).toMatchObject({
        exists: true,
        cubes: ["unrelated_cube"],
      });
    },
  );

  await ctx.scenario(
    "lifecycle",
    "host failure during construction is reported and discards the candidate",
    async () => {
      const unrelated = await createUnrelated(page);
      const good = await realizeOk(page, {
        snapshot: transformSeed(),
        entries: [T],
        target: { kind: "asset", id: "hinge_asset" },
      });
      const before = (await bb<{ open: number }>(page, "project")).open;
      await page.evaluate(() => {
        const original = Locator.prototype.init;
        (
          globalThis as unknown as { __restoreLocator: () => void }
        ).__restoreLocator = () => {
          Locator.prototype.init = original;
        };
        Locator.prototype.init = () => {
          throw new Error("injected host failure");
        };
      });
      let failed: { ok: boolean; failure?: Failure };
      try {
        failed = (await realize(page, {
          snapshot: transformSeed(),
          entries: [T],
          target: { kind: "asset", id: "hinge_asset" },
          replace: true,
        })) as typeof failed;
      } finally {
        await page.evaluate(() =>
          (
            globalThis as unknown as { __restoreLocator: () => void }
          ).__restoreLocator(),
        );
      }
      expect(failed.ok).toBe(false);
      expect(failed.failure?.phase).toBe("host");
      expect(failed.failure?.message).toContain("injected host failure");
      // No incomplete candidate remains; the prior generated project and the unrelated one are intact.
      expect((await bb<{ open: number }>(page, "project")).open).toBe(before);
      expect(
        await page.evaluate(
          (u) => ModelProject.all.some((p) => p.uuid === u),
          good.summary.projectUuid,
        ),
      ).toBe(true);
      expect(await unrelatedState(page, unrelated.uuid)).toMatchObject({
        exists: true,
        cubes: ["unrelated_cube"],
      });
      // Still usable afterwards.
      expect(
        (
          await realize(page, {
            snapshot: transformSeed(),
            entries: [T],
            target: { kind: "asset", id: "hinge_asset" },
            replace: true,
          })
        ).ok,
      ).toBe(true);
    },
  );
}
