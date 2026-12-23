/**
 * lifecycle: the original M0001 fixture lifecycle, the product plugin's load/reload/uninstall,
 * replacement of an owned generated project, failure isolation and unrelated-project safety.
 */
import { expect } from "bun:test";
import { EDITOR_MAX_STRING_LENGTH } from "../../src/domain/representation";
import { waitFor } from "../../src/host/host";
import { ikSeed, transformSeed } from "../../tests/fixtures/realization/seeds";
import {
  expectNear,
  type Failure,
  type GroupContext,
  op,
  PRODUCT_ID,
  realize,
  realizeOk,
} from "../context";
import { bb } from "../probe";
import { fixtureLifecycle } from "../scenarios";

/** Everything native about one project, read without selecting anything (state only). */
const nativeState = (page: GroupContext["page"], uuid: string) =>
  page.evaluate((u) => {
    const p = ModelProject.all.find((x) => x.uuid === u);
    if (!p) return "missing";
    return JSON.stringify({
      name: p.name,
      saved: p.saved,
      locked: p.locked,
      animations: p.animations?.length ?? 0,
      textures: p.textures.length,
      collections: p.collections.length,
      groups: p.groups.map((g) => [g.name, g.origin, g.rotation]),
      elements: p.elements.map((e) => [e.name, e.uuid]),
    });
  }, uuid);

const selectedUuid = (page: GroupContext["page"]) =>
  page.evaluate(() => Project.uuid);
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
    "the representation limit for text is the editor's own longest string",
    async () => {
      // Concatenation ropes: nothing near these lengths is materialized.
      const actual = await page.evaluate((max) => {
        // three UTF-8 bytes per character: the limit is in characters
        const fits = "\u65e5".repeat(max).length;
        let beyond = "no error";
        try {
          "x".repeat(max + 1);
        } catch (e) {
          beyond = (e as Error).name;
        }
        return { fits, beyond };
      }, EDITOR_MAX_STRING_LENGTH);
      expect(actual).toEqual({
        fits: EDITOR_MAX_STRING_LENGTH,
        beyond: "RangeError",
      });
    },
  );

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
        name: "Realize asset bundle...",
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
            bundle: files,
            kind: "asset",
            target: "teal_asset",
            pose: "",
          }),
        transformSeed(),
      );
      expect(r.ok).toBe(true);
      expect(r.summary?.key).toBe("asset:transform.ts#teal_asset");
      expect(await bb(page, "count", "teal_asset/root")).toBe(1);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "replacement: new generation replaces only the owned project",
    async () => {
      const unrelated = await createUnrelated(page);
      const bundle = transformSeed();
      const first = await realizeOk(page, {
        bundle,
        target: { kind: "asset", id: "hinge_asset" },
      });
      const projectsAfterFirst = (await bb<{ open: number }>(page, "project"))
        .open;
      expect(projectsAfterFirst).toBe(2);

      // Without authorization an owned target is not replaced.
      const denied = await realize(page, {
        bundle,
        target: { kind: "asset", id: "hinge_asset" },
      });
      expect(denied.ok).toBe(false);
      expect((denied as { failure: Failure }).failure.code).toBe(
        "lifecycle.target-exists",
      );
      expect((await bb<{ open: number }>(page, "project")).open).toBe(2);

      // Revised source: copper recoloured and the plate swapped for the pin; replacement authorized.
      const revised = structuredClone(bundle);
      for (const d of revised.declarations)
        if (d.kind === "material" && d.color === "#B87333") d.color = "#112233";
      const next = await realizeOk(page, {
        bundle: revised,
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
        textures.find((t) => t.name === "mat:transform.ts#copper")?.rgb,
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
        bundle: transformSeed(),
        target: { kind: "asset", id: "hinge_asset" },
      });
      const goodCubes = await bb<string[]>(page, "cubes");

      const broken = transformSeed();
      broken.declarations.push({
        kind: "geometry",
        id: "transform.ts#broken",
        size: [0, 1, 1],
        cellCm: 1,
        operations: [],
      });
      const bad = await realize(page, {
        bundle: broken,
        target: { kind: "asset", id: "hinge_asset" },
        replace: true,
      });
      expect(bad.ok).toBe(false);
      const f = (bad as { failure: Failure }).failure;
      expect(f.phase).toBe("source");
      expect(f.diagnostics?.length ?? 0).toBeGreaterThan(0);
      expect(f.message.length).toBeGreaterThan(10);

      const wrong = await realize(page, {
        bundle: transformSeed(),
        target: { kind: "asset", id: "no_such_asset" },
        replace: true,
      });
      expect(wrong.ok).toBe(false);
      expect((wrong as { failure: Failure }).failure.phase).toBe("target");
      expect((wrong as { failure: Failure }).failure.code).toBe(
        "realize.unknown-target",
      );

      const notAnAsset = await realize(page, {
        bundle: transformSeed(),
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
        bundle: transformSeed(),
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
          bundle: transformSeed(),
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
            bundle: transformSeed(),
            target: { kind: "asset", id: "hinge_asset" },
            replace: true,
          })
        ).ok,
      ).toBe(true);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "a named pose on a nonselected owned project changes only that project",
    async () => {
      const a = await realizeOk(page, {
        bundle: ikSeed(),
        target: { kind: "asset", id: "arm_asset" },
      });
      const aUuid = a.summary.projectUuid;
      const restHand = await bb<number[]>(page, "pos", "arm_asset/hand");
      const unrelated = await createUnrelated(page);
      const bBefore = await nativeState(page, unrelated.uuid);
      expect(await selectedUuid(page)).toBe(unrelated.uuid);

      const posed = await op<{ ok: boolean; ik: { status: string }[] }>(
        page,
        "setPose",
        a.summary.key,
        "asset_target",
      );
      expect(posed.ok).toBe(true);
      expect(posed.ik.map((o) => o.status)).toEqual(["satisfied"]);
      // The unrelated project is untouched and is the selected one again.
      expect(await nativeState(page, unrelated.uuid)).toBe(bBefore);
      expect(await selectedUuid(page)).toBe(unrelated.uuid);
      // The owned project's own native state moved: inspect it by selecting it.
      await page.evaluate(
        (u) => ModelProject.all.find((p) => p.uuid === u)?.select(),
        aUuid,
      );
      const posedHand = await bb<number[]>(page, "pos", "arm_asset/hand");
      expect(
        Math.hypot(...posedHand.map((v, k) => v - (restHand[k] as number))),
      ).toBeGreaterThan(0.1);
      await page.evaluate(
        (u) => ModelProject.all.find((p) => p.uuid === u)?.select(),
        unrelated.uuid,
      );

      // Back to rest from the other tab: pivots return exactly, B still untouched.
      expect(
        (await op<{ ok: boolean }>(page, "setPose", a.summary.key, null)).ok,
      ).toBe(true);
      expect(await nativeState(page, unrelated.uuid)).toBe(bBefore);
      await page.evaluate(
        (u) => ModelProject.all.find((p) => p.uuid === u)?.select(),
        aUuid,
      );
      expectNear(
        await bb(page, "pos", "arm_asset/hand"),
        restHand,
        1e-6,
        "rest hand",
      );
    },
  );

  await ctx.scenario(
    "lifecycle",
    "a pose that cannot select its project fails without touching either project",
    async () => {
      const a = await realizeOk(page, {
        bundle: ikSeed(),
        target: { kind: "asset", id: "arm_asset" },
      });
      const unrelated = await createUnrelated(page);
      const aBefore = await nativeState(page, a.summary.projectUuid);
      const bBefore = await nativeState(page, unrelated.uuid);
      // A locked current project refuses to give up the selection.
      await page.evaluate(() => {
        Project.locked = true;
      });
      const refused = await op<{ ok: boolean; failure?: Failure }>(
        page,
        "setPose",
        a.summary.key,
        "asset_target",
      );
      await page.evaluate((u) => {
        const b = ModelProject.all.find((p) => p.uuid === u);
        if (b) b.locked = false;
      }, unrelated.uuid);
      expect(refused.ok).toBe(false);
      expect(refused.failure?.code).toBe("lifecycle.project-context");
      expect(await nativeState(page, a.summary.projectUuid)).toBe(aBefore);
      expect(await nativeState(page, unrelated.uuid)).toBe(bBefore);
      expect(await selectedUuid(page)).toBe(unrelated.uuid);
      // Recovery: the ordinary operation works once the selection is possible again.
      expect(
        (
          await op<{ ok: boolean }>(
            page,
            "setPose",
            a.summary.key,
            "asset_target",
          )
        ).ok,
      ).toBe(true);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "switching tabs while textures load: only the candidate is built, the other project is untouched",
    async () => {
      const unrelated = await createUnrelated(page);
      const before = await nativeState(page, unrelated.uuid);
      await page.evaluate((u) => {
        const original = Texture.prototype.add;
        let switched = false;
        (
          globalThis as unknown as { __restoreTexture: () => void }
        ).__restoreTexture = () => {
          Texture.prototype.add = original;
        };
        Texture.prototype.add = function (this: Texture, ...args: unknown[]) {
          const t = (original as (...a: unknown[]) => Texture).apply(
            this,
            args,
          );
          if (!switched) {
            switched = true;
            // The user changes tab right after the first texture was added, while it is still loading.
            ModelProject.all.find((p) => p.uuid === u)?.select();
          }
          return t;
        } as typeof original;
      }, unrelated.uuid);
      let r: {
        ok: boolean;
        summary?: { projectUuid: string; counts: Record<string, number> };
      };
      try {
        r = (await realize(page, {
          bundle: transformSeed(),
          target: { kind: "composition", id: "aligned" },
        })) as typeof r;
      } finally {
        await page.evaluate(() =>
          (
            globalThis as unknown as { __restoreTexture: () => void }
          ).__restoreTexture(),
        );
      }
      expect(r.ok).toBe(true);
      expect(await nativeState(page, unrelated.uuid)).toBe(before);
      const candidate = await page.evaluate(
        (u) => {
          const p = ModelProject.all.find((x) => x.uuid === u);
          return (
            p && {
              textures: p.textures.length,
              collections: p.collections.length,
              cubes: p.elements.filter((e) => e.type === "cube").length,
            }
          );
        },
        (r.summary as { projectUuid: string }).projectUuid,
      );
      expect(candidate?.textures).toBeGreaterThan(0);
      expect(candidate?.collections).toBeGreaterThan(0);
      expect(candidate?.cubes).toBeGreaterThan(0);
      expect(await selectedUuid(page)).toBe(
        (r.summary as { projectUuid: string }).projectUuid,
      );
    },
  );

  await ctx.scenario(
    "lifecycle",
    "a candidate that Blockbench did not create is a structured failure; nothing is renamed",
    async () => {
      const unrelated = await createUnrelated(page);
      const before = await nativeState(page, unrelated.uuid);
      await page.evaluate(() => {
        const g = globalThis as unknown as {
          newProject: unknown;
          __np: unknown;
        };
        g.__np = g.newProject;
        g.newProject = () => undefined;
      });
      let r: { ok: boolean; failure?: Failure };
      try {
        r = (await realize(page, {
          bundle: transformSeed(),
          target: { kind: "asset", id: "hinge_asset" },
        })) as typeof r;
      } finally {
        await page.evaluate(() => {
          const g = globalThis as unknown as {
            newProject: unknown;
            __np: unknown;
          };
          g.newProject = g.__np;
        });
      }
      expect(r.ok).toBe(false);
      expect(r.failure?.code).toBe("lifecycle.project-context");
      expect(await nativeState(page, unrelated.uuid)).toBe(before);
      expect(await selectedUuid(page)).toBe(unrelated.uuid);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "release and replacement await real closure and report a refused close",
    async () => {
      const a = await realizeOk(page, {
        bundle: ikSeed(),
        target: { kind: "asset", id: "arm_asset" },
      });
      const b = await realizeOk(page, {
        bundle: transformSeed(),
        target: { kind: "asset", id: "hinge_asset" },
      });
      const unrelated = await createUnrelated(page);
      const bState = await nativeState(page, b.summary.projectUuid);
      const uState = await nativeState(page, unrelated.uuid);
      // An unsaved owned project: a failed close must not mark it saved (F5).
      await page.evaluate((u) => {
        const p = ModelProject.all.find((x) => x.uuid === u);
        if (p) p.saved = false;
      }, a.summary.projectUuid);
      const aState = await nativeState(page, a.summary.projectUuid);
      expect(aState).toContain('"saved":false');
      const seam = (uuid: string, mode: "refuse" | "reject") =>
        page.evaluate(
          ([u, m]) => {
            const p = ModelProject.all.find((x) => x.uuid === u) as unknown as {
              close: unknown;
            };
            p.close = async () => {
              if (m === "reject") throw new Error("injected close rejection");
              return false;
            };
          },
          [uuid, mode] as const,
        );
      const unseam = (uuid: string) =>
        page.evaluate((u) => {
          delete (
            ModelProject.all.find((x) => x.uuid === u) as unknown as {
              close?: unknown;
            }
          ).close;
        }, uuid);
      const open = () => page.evaluate(() => ModelProject.all.length);
      const count = await open();

      // Release: refused close is a failure and ownership is retained.
      await seam(a.summary.projectUuid, "refuse");
      const refused = await op<{ ok: boolean; failure?: Failure }>(
        page,
        "release",
        a.summary.key,
      );
      expect(refused.ok).toBe(false);
      expect(refused.failure?.code).toBe("lifecycle.close-failed");
      expect(await open()).toBe(count);
      expect(await op<string[]>(page, "ownedKeys")).toContain(a.summary.key);
      expect(await nativeState(page, a.summary.projectUuid)).toBe(aState);
      await unseam(a.summary.projectUuid);
      await seam(a.summary.projectUuid, "reject");
      const rejected = await op<{ ok: boolean; failure?: Failure }>(
        page,
        "release",
        a.summary.key,
      );
      expect(rejected.ok).toBe(false);
      expect(rejected.failure?.message).toContain("injected close rejection");
      expect(await nativeState(page, a.summary.projectUuid)).toBe(aState);

      // Replacement: the previous project stays open and owned, the candidate is disposed.
      const replaced = await op<{ ok: boolean; failure?: Failure }>(
        page,
        "realize",
        {
          bundle: ikSeed(),
          target: { kind: "asset", id: "arm_asset" },
          replace: true,
        },
      );
      expect(replaced.ok).toBe(false);
      expect(replaced.failure?.code).toBe("lifecycle.close-failed");
      expect(replaced.failure?.leftoverProjects).toBeUndefined();
      expect(await open()).toBe(count);
      expect(
        await page.evaluate(
          (u) => ModelProject.all.some((p) => p.uuid === u),
          a.summary.projectUuid,
        ),
      ).toBe(true);
      expect(await selectedUuid(page)).toBe(unrelated.uuid);
      expect(await nativeState(page, a.summary.projectUuid)).toBe(aState);
      expect(await nativeState(page, b.summary.projectUuid)).toBe(bState);
      expect(await nativeState(page, unrelated.uuid)).toBe(uState);

      // Restore the seam: the ordinary operations recover.
      await unseam(a.summary.projectUuid);
      const ok = await op<{ ok: boolean; summary?: { projectUuid: string } }>(
        page,
        "realize",
        {
          bundle: ikSeed(),
          target: { kind: "asset", id: "arm_asset" },
          replace: true,
        },
      );
      expect(ok.ok).toBe(true);
      expect(
        await page.evaluate(
          (u) => ModelProject.all.some((p) => p.uuid === u),
          a.summary.projectUuid,
        ),
      ).toBe(false);
      expect(await selectedUuid(page)).toBe(
        (ok.summary as { projectUuid: string }).projectUuid,
      );
      expect(await open()).toBe(count);
      const released = await op<{ ok: boolean }>(
        page,
        "release",
        a.summary.key,
      );
      expect(released.ok).toBe(true);
      expect(await open()).toBe(count - 1);
      expect(await nativeState(page, unrelated.uuid)).toBe(uState);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "a candidate that vanishes while the previous project closes is never reported as success",
    async () => {
      const a = await realizeOk(page, {
        bundle: transformSeed(),
        target: { kind: "asset", id: "hinge_asset" },
      });
      const unrelated = await createUnrelated(page);
      const uState = await nativeState(page, unrelated.uuid);
      const keep = await page.evaluate(() => ModelProject.all.length);
      // While the previous project is being closed the user closes the new (still unregistered) one.
      await page.evaluate(
        ([u, key]) => {
          const prev = ModelProject.all.find(
            (x) => x.uuid === u,
          ) as unknown as {
            close: (f?: boolean) => Promise<boolean>;
          };
          prev.close = async function (this: ModelProject, force?: boolean) {
            const fresh = ModelProject.all.find(
              (p) => p.uuid !== u && p.name === key,
            );
            if (fresh) await ModelProject.prototype.close.call(fresh, true);
            delete (this as unknown as { close?: unknown }).close;
            return ModelProject.prototype.close.call(this, force);
          };
        },
        [a.summary.projectUuid, a.summary.key] as const,
      );
      const r = await op<{ ok: boolean; failure?: Failure }>(page, "realize", {
        bundle: transformSeed(),
        target: { kind: "asset", id: "hinge_asset" },
        replace: true,
      });
      expect(r.ok).toBe(false);
      expect(r.failure?.code).toBe("lifecycle.candidate-lost");
      // Reconciled to what really remains: neither generated project, no stale ownership.
      expect(await op<string[]>(page, "ownedKeys")).not.toContain(
        a.summary.key,
      );
      expect(await page.evaluate(() => ModelProject.all.length)).toBe(keep - 1);
      expect(await nativeState(page, unrelated.uuid)).toBe(uState);
      // Recovery: a fresh realization works.
      expect(
        (
          await realize(page, {
            bundle: transformSeed(),
            target: { kind: "asset", id: "hinge_asset" },
          })
        ).ok,
      ).toBe(true);
    },
  );

  await ctx.scenario(
    "lifecycle",
    "an open candidate whose final selection is refused stays owned and says so",
    async () => {
      const a = await realizeOk(page, {
        bundle: transformSeed(),
        target: { kind: "asset", id: "hinge_asset" },
      });
      const unrelated = await createUnrelated(page);
      const uState = await nativeState(page, unrelated.uuid);
      await page.evaluate(
        ([n, prev]) => {
          const original = ModelProject.prototype.select;
          (
            globalThis as unknown as { __restoreSelect: () => void }
          ).__restoreSelect = () => {
            ModelProject.prototype.select = original;
          };
          // Refuse selecting the new generated project (same name, different uuid than the old one).
          ModelProject.prototype.select = function (this: ModelProject) {
            if (this.name === n && this.uuid !== prev) return false;
            return original.call(this);
          };
        },
        [a.summary.key, a.summary.projectUuid] as const,
      );
      let r: {
        ok: boolean;
        summary?: { projectUuid: string };
        warnings?: { code: string }[];
      };
      try {
        r = (await op(page, "realize", {
          bundle: transformSeed(),
          target: { kind: "asset", id: "hinge_asset" },
          replace: true,
        })) as typeof r;
      } finally {
        await page.evaluate(() =>
          (
            globalThis as unknown as { __restoreSelect: () => void }
          ).__restoreSelect(),
        );
      }
      expect(r.ok).toBe(true);
      expect(r.warnings?.map((w) => w.code)).toContain(
        "lifecycle.not-selected",
      );
      const uuid = (r.summary as { projectUuid: string }).projectUuid;
      // Open and owned (not a disappeared candidate), previous one gone, unrelated untouched.
      expect(
        await page.evaluate(
          (u) => ModelProject.all.some((p) => p.uuid === u),
          uuid,
        ),
      ).toBe(true);
      expect(
        await page.evaluate(
          (u) => ModelProject.all.some((p) => p.uuid === u),
          a.summary.projectUuid,
        ),
      ).toBe(false);
      expect(await op<string[]>(page, "ownedKeys")).toContain(a.summary.key);
      expect(await selectedUuid(page)).not.toBe(uuid);
      expect(await nativeState(page, unrelated.uuid)).toBe(uState);
      // Recoverable: the ordinary operation works once selection is possible again.
      expect(
        (await op<{ ok: boolean }>(page, "setPose", a.summary.key, null)).ok,
      ).toBe(true);
    },
  );
}
