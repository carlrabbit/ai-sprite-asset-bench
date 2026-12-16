// M0012 Step 1 research probe (real host): derived cuboid segmentation versus one cuboid for the
// product's depth output and the native viewport, plus its effect on coincident surfaces.
// Run: bun run build; bun test ./docs/research/references/M0012-localized-appearance/probe/segmentation.probe.test.ts

import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { op, realize } from "../../../../../integration/context";
import { mergeBundles, bundleOf } from "../../../../../src/author/bundle";
import { production } from "../../../../../src/author/values";
import { coordinated } from "../../../../../tests/fixtures/realization/motion";
import { decodePng } from "../../../../../tests/support/png";
import { repoRegistry } from "../../../../../tests/unit/authoring/helpers";
import { authorFixture, segmentedWallSpec, wallSpec } from "./fixtures";
import { diff, renderLocal, withEditor, writeJson } from "./harness";

test("derived segmentation: depth, native viewport, coincident surfaces", async () => {
  const reg = await repoRegistry();
  const views = [
    { key: "flat", azimuth: 0, elevation: 0, ppu: 100 },
    { key: "oblique", azimuth: 35, elevation: 25, ppu: 57 },
    { key: "grazing", azimuth: 63, elevation: 11, ppu: 113 },
  ];
  const profiles = bundleOf(
    "workspace/seg.ts",
    views.map((v) =>
      production({
        key: v.key,
        elevation: v.elevation,
        views: [{ name: "a", azimuth: v.azimuth }],
        pixelsPerUnit: v.ppu,
        fps: 1,
        depthRange: [-16, 16],
        lightingSpace: "world",
        ambient: 1,
        lights: [],
        channels: ["color", "depth"],
      }),
    ),
  );
  const out: Record<string, unknown> = {};
  const mode = await withEditor(async (ctx) => {
    const { page } = ctx;
    const packages: Record<string, Record<string, { color: ReturnType<typeof decodePng>; depth: ReturnType<typeof decodePng> }>> = {};
    const viewport: Record<string, Buffer> = {};
    for (const [name, spec] of [["whole", wallSpec("forward")], ["segmented", segmentedWallSpec("forward")]] as const) {
      const a = authorFixture(reg, "wall", spec);
      const r = await realize(page, { bundle: mergeBundles([a.lowered.bundle, profiles]), target: { kind: "asset", id: a.lowered.assetId }, key: name, authoring: a.wire ?? undefined } as never);
      if (!r.ok) throw new Error(r.failure.message);
      packages[name] = {};
      for (const v of views) {
        const dir = join(ctx.artifactDir, `${name}-${v.key}`);
        const p = await op<{ ok: boolean; failure?: { message: string } }>(page, "produce", { key: name, profile: v.key, outputDir: dir });
        if (!p.ok) throw new Error(p.failure?.message);
        const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
        const s = manifest.sprites[0];
        (packages[name] as Record<string, any>)[v.key] = {
          color: decodePng(new Uint8Array(await readFile(join(dir, s.colorPath)))),
          depth: decodePng(new Uint8Array(await readFile(join(dir, s.depthPath)))),
        };
      }
      // Native viewport: fixed camera, nothing selected.
      await page.evaluate(() => {
        const p = (globalThis as any).Preview.selected;
        (globalThis as any).unselectAll?.();
        p.controls.target.set(40, 24, 0);
        p.camera.position.set(95, 55, 75);
        p.controls.update();
        (globalThis as any).Canvas.updateAll();
      });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const box = await page.evaluate(() => {
        const r = (globalThis as any).Preview.selected.canvas.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      viewport[name] = await page.screenshot({ clip: box, scale: "css" });
      await op(page, "release", name);
    }
    out.produced = views.map((v) => {
      const w = packages.whole?.[v.key];
      const s = packages.segmented?.[v.key];
      if (!w || !s) throw new Error("missing");
      let depthDifferent = 0;
      let maxDepthStep = 0;
      for (let i = 0; i < w.depth.data.length; i += 4) {
        const q = (w.depth.data[i] as number) * 256 + (w.depth.data[i + 1] as number);
        const r = (s.depth.data[i] as number) * 256 + (s.depth.data[i + 1] as number);
        if (q !== r || w.depth.data[i + 3] !== s.depth.data[i + 3]) {
          depthDifferent++;
          maxDepthStep = Math.max(maxDepthStep, Math.abs(q - r));
        }
      }
      return { view: v.key, color: diff(w.color, s.color), depthDifferent, maxDepthStep };
    });
    const a = decodePng(new Uint8Array(viewport.whole as Buffer));
    const b = decodePng(new Uint8Array(viewport.segmented as Buffer));
    let differing = 0;
    let large = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const d = Math.max(...[0, 1, 2].map((k) => Math.abs((a.data[i + k] as number) - (b.data[i + k] as number))));
      if (d > 0) differing++;
      if (d > 16) large++;
    }
    out.nativeViewport = { pixels: a.data.length / 4, differing, differingByMoreThan16: large };
    await Bun.write(join(import.meta.dir, "../results/viewport-segmented.png"), viewport.segmented as Buffer);

    // Coincident surfaces (the fixture's shirt box lies exactly on its torso box): does splitting
    // one of the two change which color wins the depth tie?
    const bundle = coordinated();
    const r = await realize(page, { bundle, target: { kind: "composition", id: "contrast.ts#moving_follow" }, key: "tie" });
    if (!r.ok) throw new Error(r.failure.message);
    const base = await page.evaluate(() => {
      const colors: Record<string, number[]> = {};
      for (const c of Cube.all) {
        const m = /^([^/]+)\/.+:([A-Za-z0-9_]+)#(\d+)$/.exec(c.name)!;
        const hex = Texture.all.find((t) => t.uuid === c.faces.south!.texture)!.name.slice(-7);
        colors[`${m[1]}|${m[2]}|${m[3]}`] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
      }
      return colors;
    });
    const view = { azimuth: 20, elevation: 15, ppu: 200, unlit: true };
    const before = await renderLocal(page, { layers: [], bindings: [], base }, view);
    await page.evaluate(() => {
      const c = Cube.all.find((x) => x.name.endsWith(":torso#0"))!;
      const mid = (c.from[0] + c.to[0]) / 2;
      new Cube({ name: c.name.replace(/#0$/, "#1"), from: [mid, c.from[1], c.from[2]], to: [...c.to] as [number, number, number], origin: c.origin, rotation: c.rotation }).addTo(c.parent as Group).init().applyTexture(Texture.all.find((t) => t.uuid === c.faces.south!.texture)!, true);
      c.to[0] = mid;
      (globalThis as any).Canvas.updateAll();
    });
    const after = await renderLocal(page, { layers: [], bindings: [], base: { ...base, "actor|torso|1": base["actor|torso|0"] as number[] } }, view);
    out.coincidentSurfaces = diff(before, after);
  });
  out.shutdown = mode;
  await writeJson("segmentation.json", out);
  console.log(JSON.stringify(out));
  expect(mode).toBeDefined();
}, 300_000);
