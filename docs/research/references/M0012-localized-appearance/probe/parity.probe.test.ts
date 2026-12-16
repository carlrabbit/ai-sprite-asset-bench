// M0012 Step 1 research probe (real host): candidate A/C renderer over the NATIVE geometry versus
// the current product path (whole-face bake), plus baseline native allocation and persistence, and
// the derived cuboid segmentation variant.
// Run: bun run build; bun test ./docs/research/references/M0012-localized-appearance/probe/parity.probe.test.ts

import { expect, test } from "bun:test";
import { join } from "node:path";
import { op, realize } from "../../../../../integration/context";
import { repoRegistry } from "../../../../../tests/unit/authoring/helpers";
import { encodePng } from "./png";
import {
  authorFixture,
  seamSpec,
  segmentedWallSpec,
  wallExpected,
  wallSpec,
} from "./fixtures";
import {
  diff,
  localJob,
  OUT,
  productViews,
  renderLocal,
  withEditor,
  writeJson,
} from "./harness";
import { localize } from "./localized";

const VIEWS = [
  { azimuth: 0, elevation: 0, ppu: 100 },
  { azimuth: 0, elevation: 0, ppu: 32 },
  { azimuth: 180, elevation: 0, ppu: 100 },
  { azimuth: 35, elevation: 25, ppu: 57 },
  { azimuth: 63, elevation: 11, ppu: 113 },
];
const LIGHTS: [number, number, number, number][] = [[0, 0, 1, 0.5]];

const profiles = (bundleOf: typeof import("../../../../../src/author/bundle").bundleOf, production: typeof import("../../../../../src/author/values").production) =>
  bundleOf(
    "workspace/m12.ts",
    VIEWS.flatMap((v, i) =>
      [false, true].map((lit) =>
        production({
          key: `v${i}${lit ? "lit" : "flat"}`,
          elevation: v.elevation,
          views: [{ name: "a", azimuth: v.azimuth }],
          pixelsPerUnit: v.ppu,
          fps: 1,
          depthRange: [-16, 16],
          lightingSpace: "world",
          ambient: lit ? 0.25 : 1,
          lights: lit ? [{ direction: [0, 0, 1], intensity: 0.5 }] : [],
          channels: ["color", "depth"],
        }),
      ),
    ),
  );

test("localized consumer vs current product path on the real host", async () => {
  const { bundleOf, mergeBundles } = await import("../../../../../src/author/bundle");
  const { production } = await import("../../../../../src/author/values");
  const reg = await repoRegistry();
  const extra = profiles(bundleOf, production);
  const results: Record<string, unknown> = {};
  const mode = await withEditor(async (ctx) => {
    const { page } = ctx;
    results.limits = await page.evaluate(() => (globalThis as any).__m12.limits());
    const fixtures = {
      wall: authorFixture(reg, "wall_w", wallSpec("forward")),
      wallReverse: authorFixture(reg, "wall_r", wallSpec("reverse")),
      seams: authorFixture(reg, "seams", seamSpec()),
      segmented: authorFixture(reg, "wall_s", segmentedWallSpec("forward")),
    };
    const rendered: Record<string, Awaited<ReturnType<typeof productViews>>> = {};
    for (const [name, a] of Object.entries(fixtures)) {
      const bundle = mergeBundles([a.lowered.bundle, extra]);
      const layers = localize(reg, a);
      const job = localJob(a, layers);
      const target = { kind: "asset" as const, id: a.lowered.assetId };
      const row: Record<string, unknown> = {
        patches: a.appearance.patches.map((p) => [p.width, p.height, p.stepCm]),
        bakedCells: a.appearance.patches.reduce((n, p) => n + p.width * p.height, 0),
      };
      // 1. current product path (native face textures + product offscreen renderer)
      const t0 = performance.now();
      const real = await realize(page, { bundle, target, key: name, authoring: a.wire ?? undefined } as never);
      if (!real.ok) throw new Error(`${name}: ${real.failure.message}`);
      row.realizeMs = Math.round(performance.now() - t0);
      row.info = await op(page, "detailInfo", name);
      const product: Awaited<ReturnType<typeof productViews>> = [];
      for (let i = 0; i < VIEWS.length; i++)
        for (const lit of [false, true])
          product.push(
            ...(await productViews(page, {
              key: name,
              profile: `v${i}${lit ? "lit" : "flat"}`,
              sheet: false,
            })),
          );
      rendered[name] = product;
      row.info = await op(page, "detailInfo", name);
      row.native = await page.evaluate(() => ({
        cubes: Cube.all.length,
        textures: Texture.all.map((t) => [t.name, t.width, t.height, t.source.length]),
      }));
      // native persistence of the current path
      const path = join(ctx.artifactDir, `${name}.bbmodel`);
      const saved = await op<{ ok: boolean; bytes: number }>(page, "save", { key: name, path, overwrite: true });
      row.savedBytes = saved.bytes;
      await ctx.resetProjects();
      const opened = await op<{ ok: boolean }>(page, "open", path);
      expect(opened.ok).toBe(true);
      row.reopened = await page.evaluate(() => ({
        cubes: Cube.all.length,
        textures: Texture.all.map((t) => [t.name, t.width, t.height]),
        texturedFaces: Cube.all.reduce(
          (n, c) =>
            n +
            Object.values(c.faces).filter((f) =>
              Texture.all.find((t) => t.uuid === f.texture)?.name.startsWith("detail:"),
            ).length,
          0,
        ),
      }));
      await ctx.resetProjects();

      // 2. same geometry WITHOUT the appearance extension, candidate renderer with localized grids
      const bare = await realize(page, { bundle, target, key: `${name}_bare` });
      if (!bare.ok) throw new Error(bare.failure.message);
      row.bareNative = await page.evaluate(() => ({
        cubes: Cube.all.length,
        drawGroups: Cube.all.map((c) => (c.mesh.geometry as any).groups.length),
        textures: Texture.all.map((t) => [t.name, t.width, t.height, t.source.length]),
      }));
      row.localizedLayers = (job.layers as { width: number; height: number }[]).map((l) => [l.width, l.height]);
      const compare: unknown[] = [];
      let k = 0;
      for (let i = 0; i < VIEWS.length; i++)
        for (const lit of [false, true]) {
          const v = VIEWS[i] as (typeof VIEWS)[number];
          const local = await renderLocal(page, job, {
            ...v,
            unlit: !lit,
            ambient: lit ? 0.25 : 1,
            lights: lit ? LIGHTS : [],
          });
          const want = product[k++] as (typeof product)[number];
          compare.push({ view: v, lit, offset: [local.offset, want.offset], atlas: local.atlas, glError: local.glError, ...diff(want, local) });
        }
      row.candidateVsProduct = compare;
      results[name] = row;
      await ctx.resetProjects();
    }

    // 3. absolute color oracle for both paths on the front view at 1 px per cm (not just parity)
    for (const [name, order] of [["wall", "forward"], ["wallReverse", "reverse"], ["segmented", "forward"]] as const) {
      const img = rendered[name]?.[0];
      if (!img) throw new Error("no image");
      let bad = 0;
      for (let y = 0; y < img.height; y++)
        for (let x = 0; x < img.width; x++) {
          const want = wallExpected(order, x + 0.5, img.height - y - 0.5);
          const o = (y * img.width + x) * 4;
          if (img.data[o] !== want[0] || img.data[o + 1] !== want[1] || img.data[o + 2] !== want[2] || img.data[o + 3] !== 255) bad++;
        }
      (results[name] as Record<string, unknown>).productVsOracle = { pixels: img.width * img.height, bad };
    }
    // 4. derived segmentation: identical color, coverage (T-junctions) in every view
    results.segmentedVsWhole = (rendered.wall ?? []).map((w, i) => diff(w, (rendered.segmented ?? [])[i] as typeof w));
    const keep = (name: string, i: number, file: string) => {
      const img = rendered[name]?.[i];
      return img ? Bun.write(join(OUT, file), encodePng(img)) : undefined;
    };
    await keep("seams", 6, "seams-oblique.png");
    await keep("seams", 4, "seams-back.png");
  });
  results.shutdown = mode;
  await writeJson("parity.json", results);
  console.log(JSON.stringify(results));
}, 300_000);
