// M0012 Step 1 research probe (real host): native-motion discriminator on the existing IK fixture
// (`coordinated` / moving_follow), the hybrid overlay view (candidate C), native material override
// (C2), derived segmentation and native Mesh elements under a rig, persistence of localized data,
// sampler/uniform limits and resource/ownership cleanup.
// Run: bun run build; bun test ./docs/research/references/M0012-localized-appearance/probe/motion.probe.test.ts

import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { op, realize } from "../../../../../integration/context";
import { mergeBundles, bundleOf } from "../../../../../src/author/bundle";
import { production } from "../../../../../src/author/values";
import { newGrid, put, type RGB } from "../../../../../src/authoring/effects";
import { toBase64 } from "../../../../../src/authoring/wire";
import { compileBundle } from "../../../../../src/domain";
import { cameraBasis, project, type Vec3 } from "../../../../../src/preview/camera";
import { compose, frameOf } from "../../../../../src/realize/frames";
import { planRealization } from "../../../../../src/realize/plan";
import { coordinated } from "../../../../../tests/fixtures/realization/motion";
import { fromBase64 } from "../../../../../tests/support/png";
import { isF } from "./fixtures";
import {
  diff,
  encodeLayer,
  type Image,
  type LocalJob,
  OUT,
  productViews,
  renderLocal,
  withEditor,
  writeDataUrl,
  writeJson,
} from "./harness";
import type { Layer } from "./localized";
import { encodePng } from "./png";

const TARGET = { kind: "composition" as const, id: "contrast.ts#moving_follow" };
const PPU = 200;
const VIEW = { azimuth: 20, elevation: 15, ppu: PPU };
const TIMES = [0.7, 0, 0.5, 0.2, 0.7];

/** Right hand: asymmetric L, 10 x 10 cells. Torso: the F at cell offset (10, 5) of a 40 x 40 face. */
const handL = (i: number, j: number) => (i >= 1 && i < 3 && j >= 1 && j < 9) || (i >= 3 && i < 8 && j >= 1 && j < 3);

test("localized mark follows native FK/IK; hybrid view; persistence and lifetime", async () => {
  const base = coordinated();
  const bundle = mergeBundles([
    base,
    bundleOf("workspace/m12.ts", [
      production({
        key: "m12",
        elevation: VIEW.elevation,
        views: [{ name: "a", azimuth: VIEW.azimuth }],
        pixelsPerUnit: PPU,
        fps: 1,
        depthRange: [-16, 16],
        lightingSpace: "world",
        ambient: 1,
        lights: [],
        channels: ["color"],
      }),
    ]),
  ]);
  const compiled = compileBundle(bundle);
  if (!compiled.ok) throw new Error("compile");
  const planned = planRealization(compiled.model, TARGET);
  if (!planned.ok) throw new Error("plan");
  const plan = planned.plan;
  const actor = plan.instances.find((i) => i.name === "actor");
  if (!actor) throw new Error("no actor");
  const colors = new Map(plan.materials.map((m) => [m.id, m.color]));

  // Rest asset-frame side faces of a part box, centimeters: origin, U, V, outward normal.
  type Side = "south" | "north" | "east" | "west";
  const face = (name: string, side: Side) => {
    const part = actor.parts.find((p) => p.name === name);
    const bone = actor.bones.find((b) => b.name === part?.bone);
    const box = part?.boxes[0];
    if (!part || !bone || !box) throw new Error(name);
    const f = compose(bone.frame, frameOf(part.position, part.rotation));
    const lo = [0, 1, 2].map((a) => Math.round(((f.t[a] as number) + (box.lo[a] as number)) * 100)) as [number, number, number];
    const hi = [0, 1, 2].map((a) => Math.round(((f.t[a] as number) + (box.hi[a] as number)) * 100)) as [number, number, number];
    const spec = {
      south: { origin: [lo[0], lo[1], hi[2]], u: [1, 0, 0], n: [0, 0, 1], w: hi[0] - lo[0], axis: 2, at: 1 },
      north: { origin: [hi[0], lo[1], lo[2]], u: [-1, 0, 0], n: [0, 0, -1], w: hi[0] - lo[0], axis: 2, at: 0 },
      east: { origin: [hi[0], lo[1], hi[2]], u: [0, 0, -1], n: [1, 0, 0], w: hi[2] - lo[2], axis: 0, at: 1 },
      west: { origin: [lo[0], lo[1], lo[2]], u: [0, 0, 1], n: [-1, 0, 0], w: hi[2] - lo[2], axis: 0, at: 0 },
    }[side] as { origin: [number, number, number]; u: [number, number, number]; n: [number, number, number]; w: number; axis: number; at: number };
    const corners: Record<string, Vec3> = {};
    for (let bits = 0; bits < 8; bits++) {
      const bit = [(bits >> 2) & 1, (bits >> 1) & 1, bits & 1];
      if (bit[spec.axis] !== spec.at) continue;
      corners[bit.join("")] = [0, 1, 2].map((a) => (bit[a] ? hi[a] : lo[a]) as number) as unknown as Vec3;
    }
    return { part: name, side, ...spec, h: hi[1] - lo[1], corners, color: colors.get(box.material) as string };
  };
  type Face = ReturnType<typeof face>;
  const layerOf = (f: Face, du: number, dv: number, w: number, h: number, on: (i: number, j: number) => boolean, c: RGB): Layer => {
    const grid = newGrid(w, h, 1);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on(i, j)) put(grid, i, j, c);
    const origin = [0, 1, 2].map((a) => (f.origin[a] as number) + (f.u[a] as number) * du + (a === 1 ? dv : 0)) as unknown as Vec3;
    return { ref: f.part, origin, u: f.u, v: [0, 1, 0], n: f.n, sizeU: w, sizeV: h, step: 1, grid };
  };
  const armMark = (i: number, j: number) => (i >= 2 && i < 4 && j >= 4 && j < 22) || (i >= 4 && i < 8 && j >= 4 && j < 8);
  const marked: { face: Face; layer: Layer; rgb: RGB }[] = [];
  const add = (f: Face, w: number, h: number, on: (i: number, j: number) => boolean, rgb: RGB) =>
    marked.push({ face: f, layer: layerOf(f, 0, 0, w, h, on, rgb), rgb });
  add(face("right_lower", "south"), 10, 30, armMark, [255, 0, 255]);
  add(face("right_lower", "north"), 10, 30, armMark, [255, 255, 0]);
  add(face("right_lower", "east"), 10, 30, armMark, [0, 255, 255]);
  add(face("right_lower", "west"), 10, 30, armMark, [0, 255, 0]);
  add(face("right_hand", "south"), 10, 10, handL, [255, 0, 0]);
  add(face("right_leg", "south"), 20, 30, isF, [0, 0, 255]);
  const layers = marked.map((m) => m.layer);
  const leg = marked[5]!.face;
  const rgbOf = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const baseColors: Record<string, number[]> = {};
  for (const inst of plan.instances)
    for (const p of inst.parts) p.boxes.forEach((b, i) => { baseColors[`${inst.name}|${p.name}|${i}`] = rgbOf(colors.get(b.material) as string); });
  const job: LocalJob = {
    layers: layers.map(encodeLayer),
    bindings: marked.map((m, i) => ({ instance: "actor", part: m.face.part, box: 0, face: m.face.side, corners: m.face.corners, layers: [i] })),
    base: baseColors,
  };

  // The same marks through the CURRENT product path: one full-face patch per face.
  const wire = {
    version: 1,
    patches: marked.map(({ face: f, layer: l }, i) => {
      const data = new Uint8Array(f.w * f.h * 4);
      for (let y = 0; y < f.h; y++)
        for (let x = 0; x < f.w; x++)
          if (x < l.grid.width && y < l.grid.height && l.grid.marked[y * l.grid.width + x])
            data.set([...(l.grid.cur[y * l.grid.width + x] as RGB), 255], (y * f.w + x) * 4);
      return { id: `p${i}`, origin: f.origin, u: f.u, v: [0, 1, 0], width: f.w, height: f.h, stepCm: 1, data: toBase64(data) };
    }),
    bindings: marked.map(({ face: f }, i) => ({ asset: actor.asset, part: f.part, box: 0, face: f.side, patch: `p${i}` })),
  };

  const out: Record<string, unknown> = { faces: marked.map((m) => [m.face.part, m.face.side, m.face.w, m.face.h]) };
  const mode = await withEditor(async (ctx) => {
    const { page } = ctx;
    // An unrelated native project that must stay untouched.
    const unrelated = await page.evaluate(async () => {
      newProject(Formats.free as never);
      new Cube({ name: "unrelated", from: [0, 0, 0], to: [4, 4, 4] }).init();
      Project!.saved = true;
      return { uuid: Project!.uuid, cubes: Cube.all.length };
    });

    // ---- current product path at each time -----------------------------------------------------
    const real = await realize(page, { bundle, target: TARGET, key: "rig", authoring: wire } as never);
    if (!real.ok) throw new Error(`${real.failure.code}: ${real.failure.message}`);
    const distinct = await productViews(page, { key: "rig", profile: "m12", times: [...new Set(TIMES)], sheet: false });
    const product = TIMES.map((t) => distinct.find((v) => v.time === t) as (typeof distinct)[number]);
    const scenes: unknown[] = [];
    const anchors: unknown[] = [];
    for (const t of TIMES) {
      await op(page, "setTime", { key: "rig", time: t });
      scenes.push(await page.evaluate(() => (globalThis as any).__m12.scene()));
      const e = await op<any>(page, "evaluate", { key: "rig", times: [t] });
      const s = e.samples[0];
      const a = (i: string, n: string) => s.instances.find((x: any) => x.name === i).anchors.find((x: any) => x.name === n).position as number[];
      anchors.push({ t, grip: a("actor", "right_grip"), handle: a("prop", "handle"), follow: s.constraints.find((c: any) => c.kind === "follow")?.active });
    }
    out.ik = anchors.map((x: any) => ({ t: x.t, follow: x.follow, gripToHandle: Math.hypot(...x.grip.map((v: number, i: number) => v - x.handle[i])) }));
    // native viewport with the current native textures, at t=0.7
    await op(page, "setTime", { key: "rig", time: 0.7 });
    const look = () =>
      page.evaluate(() => {
        const p = (globalThis as any).Preview.selected;
        p.controls.target.set(-2, 10, 2);
        p.camera.position.set(12, 18, 30);
        p.controls.update();
        (globalThis as any).Canvas.updateAll?.();
      });
    const shot = async (file: string) => {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const box = await page.evaluate(() => {
        const r = (globalThis as any).Preview.selected.canvas.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      await page.screenshot({ path: join(OUT, file), clip: box, scale: "css" });
    };
    await look();
    await shot("native-baked-t07.png");
    const savedPath = join(ctx.artifactDir, "rig-baked.bbmodel");
    const saved = await op<{ bytes: number }>(page, "save", { key: "rig", path: savedPath, overwrite: true });
    out.bakedSave = { bytes: saved.bytes, animations: await page.evaluate(() => (globalThis as any).Animation?.all?.length ?? null) };
    await op(page, "release", "rig");

    // ---- candidate renderer on the same native scene, no native detail textures -----------------
    const bare = await realize(page, { bundle, target: TARGET, key: "bare" });
    if (!bare.ok) throw new Error(bare.failure.message);
    const compare: unknown[] = [];
    let previous: Image | undefined;
    for (const [n, t] of TIMES.entries()) {
      await op(page, "setTime", { key: "bare", time: t });
      const local = await renderLocal(page, job, { ...VIEW, unlit: true });
      const want = product[n] as (typeof product)[number];
      // Independent placement oracle: mark centroid predicted from the NATIVE world matrix of the
      // cube (bilinear over its world face corners) versus the centroid of rendered mark pixels.
      const scene = scenes[n] as { name: string; matrix: number[]; local: { min: number[]; max: number[] } }[];
      const basis = cameraBasis(VIEW.azimuth, VIEW.elevation);
      // Predicted screen centroid of each mark: bilinear over the face's NATIVE world corners.
      const predict = (m: (typeof marked)[number]) => {
        const c = scene.find((x) => x.name.startsWith("actor/") && x.name.endsWith(`:${m.face.part}#0`));
        if (!c) throw new Error("no cube");
        const l = m.layer;
        let su = 0;
        let sv = 0;
        let count = 0;
        for (let j = 0; j < l.grid.height; j++)
          for (let i = 0; i < l.grid.width; i++)
            if (l.grid.marked[j * l.grid.width + i]) {
              su += i + 0.5;
              sv += j + 0.5;
              count++;
            }
        const s = su / count / m.face.w;
        const tt = sv / count / m.face.h;
        const corner = (bit: number) => (bit ? c.local.max : c.local.min);
        const uAxis = m.face.axis === 2 ? 0 : 2;
        const uFrom = (m.face.u[uAxis] as number) > 0 ? 0 : 1;
        const p = [0, 0, 0];
        p[m.face.axis] = corner(m.face.at)[m.face.axis] as number;
        p[1] = c.local.min[1]! + tt * (c.local.max[1]! - c.local.min[1]!);
        p[uAxis] = corner(uFrom)[uAxis]! + s * (corner(1 - uFrom)[uAxis]! - corner(uFrom)[uAxis]!);
        const mx = c.matrix;
        const w = [0, 1, 2].map((r) => (mx[r]! * p[0]! + mx[4 + r]! * p[1]! + mx[8 + r]! * p[2]! + mx[12 + r]!) / 16) as unknown as Vec3;
        const q = project(w, [0, 0, 0], basis, PPU);
        return { x: q.x - local.offset[0], y: q.y - local.offset[1] };
      };
      const observed = (c: RGB) => {
        let x = 0;
        let y = 0;
        let k = 0;
        for (let i = 0; i < local.data.length; i += 4)
          if (local.data[i] === c[0] && local.data[i + 1] === c[1] && local.data[i + 2] === c[2] && local.data[i + 3]) {
            x += ((i / 4) % local.width) + 0.5;
            y += Math.floor(i / 4 / local.width) + 0.5;
            k++;
          }
        return { x: k ? x / k : null, y: k ? y / k : null, pixels: k };
      };
      compare.push({
        t,
        vsProduct: diff(want, local),
        mismatched: [...Array(local.width * local.height).keys()]
          .filter((i) => [0, 1, 2, 3].some((k) => local.data[i * 4 + k] !== want.data[i * 4 + k]))
          .slice(0, 8)
          .map((i) => ({ x: i % local.width, y: Math.floor(i / local.width), native: [...want.data.subarray(i * 4, i * 4 + 3)], local: [...local.data.subarray(i * 4, i * 4 + 3)] })),
        marks: marked.map((m) => {
          const o = observed(m.rgb);
          const p = predict(m);
          // Full visibility: rendered pixel count near the face's projected mark area.
          return { face: `${m.face.part}.${m.face.side}`, pixels: o.pixels, errorPx: o.pixels ? Math.hypot((o.x as number) - p.x, (o.y as number) - p.y) : null };
        }),
      });
      previous = local;
      if (n === 0) await Bun.write(join(OUT, "rig-local-t07.png"), encodePng(local));
      if (n === 1) await Bun.write(join(OUT, "rig-local-t0.png"), encodePng(local));
    }
    out.motion = compare;

    // ---- candidate C: overlay view following the native camera and native evaluated scene -------
    await op(page, "setTime", { key: "bare", time: 0.7 });
    await look();
    await shot("native-bare-t07.png");
    await page.evaluate((j) => (globalThis as any).__m12.overlayOpen(j), { ...job, toCamera: [0, 0, 1], unlit: true, ambient: 1, lights: [] });
    await shot("overlay-t07.png");
    const at07 = await page.evaluate(() => (globalThis as any).__m12.overlayRead());
    await op(page, "setTime", { key: "bare", time: 0 });
    await shot("overlay-t0.png");
    const at0 = await page.evaluate(() => (globalThis as any).__m12.overlayRead());
    await op(page, "setTime", { key: "bare", time: 0.7 });
    const again = await page.evaluate(() => (globalThis as any).__m12.overlayRead());
    out.overlay = {
      changesWithNativeTime: at07 !== at0,
      returnsExactly: at07 === again,
      frames: await page.evaluate(() => (globalThis as any).__m12.overlayClose()),
      canvasLeft: await page.evaluate(() => document.querySelectorAll("#m12-overlay").length),
    };

    // ---- C2: replace the native cube materials ---------------------------------------------------
    await page.evaluate((j) => (globalThis as any).__m12.overrideNative(j), { ...job, toCamera: [0, 0, 1], unlit: true, ambient: 1, lights: [] });
    const status = () => page.evaluate(() => (globalThis as any).__m12.override.status().filter(Boolean).length as number);
    const total = await page.evaluate(() => (globalThis as any).__m12.override.status().length as number);
    const c2: Record<string, unknown> = { total, applied: await status() };
    await look();
    c2.afterCanvasUpdateAll = await status();
    await shot("override-t07.png");
    await op(page, "setTime", { key: "bare", time: 0 });
    c2.afterSetTime = await status();
    await page.evaluate(() => { const c = Cube.all.find((x) => x.name.endsWith(":right_hand#0"))!; c.select(); (globalThis as any).updateSelection(); });
    c2.afterSelect = await status();
    await page.evaluate(() => (globalThis as any).Canvas.updateAllFaces());
    c2.afterUpdateAllFaces = await status();
    await page.evaluate((uuid) => ModelProject.all.find((p) => p.uuid === uuid)!.select(), unrelated.uuid);
    await page.evaluate(() => ModelProject.all.find((p) => p.uuid !== Project!.uuid)!.select());
    c2.afterProjectSwitch = await status();
    await page.evaluate(() => (globalThis as any).__m12.override.restore());
    out.override = c2;

    // ---- derived segmentation under the rig: split the torso cube natively -----------------------
    await op(page, "setTime", { key: "bare", time: 0 });
    const whole = await renderLocal(page, { ...job, bindings: [], layers: [] }, { ...VIEW, unlit: true });
    const wholeAt: Image[] = [whole];
    await op(page, "setTime", { key: "bare", time: 0.7 });
    const unmarked = await renderLocal(page, { ...job, bindings: [], layers: [] }, { ...VIEW, unlit: true });
    await op(page, "setTime", { key: "bare", time: 0 });
    const split = await page.evaluate(() => {
      const c = Cube.all.find((x) => x.name.startsWith("actor/") && x.name.endsWith(":right_leg#0"))!;
      const [x0] = c.from;
      const [x1, y1, z1] = c.to;
      const cut = [x0 + (x1 - x0) * 0.25, x0 + (x1 - x0) * 0.75];
      const base = c.name.replace(/#0$/, "");
      const made = [[cut[0], cut[1], 1], [cut[1], x1, 2]].map(([a, b, n]) => {
        const k = new Cube({ name: `${base}#${n}`, from: [a!, c.from[1], c.from[2]], to: [b!, y1, z1], origin: c.origin, rotation: c.rotation }).addTo(c.parent as Group).init();
        k.applyTexture(Texture.all.find((t) => t.uuid === c.faces.south!.texture)!, true);
        return k;
      });
      c.to[0] = cut[0]!;
      (globalThis as any).Canvas.updateAll();
      return made.length + 1;
    });
    const splitColors = { ...job.base };
    for (const n of [1, 2]) splitColors[`actor|right_leg|${n}`] = splitColors["actor|right_leg|0"] as number[];
    const segmented: unknown[] = [];
    for (const t of [0, 0.7]) {
      await op(page, "setTime", { key: "bare", time: t });
      // Evaluation re-lays out owned cubes from the plan, so the split of the owned cube is re-applied
      // (in a product this segmentation would be part of the native layout itself).
      await page.evaluate(() => {
        const c = Cube.all.find((x) => x.name.startsWith("actor/") && x.name.endsWith(":right_leg#0"))!;
        const piece = Cube.all.find((x) => x.name.startsWith("actor/") && x.name.endsWith(":right_leg#1"))!;
        c.to[0] = piece.from[0];
        (globalThis as any).Canvas.updateAll();
      });
      const s = await renderLocal(page, { bindings: [], layers: [], base: splitColors }, { ...VIEW, unlit: true });
      const w = t === 0 ? (wholeAt[0] as Image) : (unmarked as Image);
      segmented.push({ t, ...diff(w, s) });
    }
    out.segmentedUnderRig = { pieces: split, segmented };
    await op(page, "release", "bare");

    // ---- native Mesh element with two textures under a bone: save / reopen -----------------------
    out.mesh = await (async () => {
      const r = await realize(page, { bundle, target: TARGET, key: "mesh" });
      if (!r.ok) throw new Error(r.failure.message);
      const before = await page.evaluate(() => {
        const hand = Cube.all.find((x) => x.name.startsWith("actor/") && x.name.endsWith(":right_hand#0"))!;
        const tex = (name: string, color: string, size: number) => {
          const cv = document.createElement("canvas");
          cv.width = cv.height = size;
          const g = cv.getContext("2d")!;
          g.fillStyle = color;
          g.fillRect(0, 0, size, size);
          return new Texture({ name }).fromDataURL(cv.toDataURL()).add(false);
        };
        const a = tex("m12a", "#ff00ff", 10);
        const b = tex("m12b", "#c99c76", 16);
        const z = hand.to[2] + 0.001;
        const [x0, y0] = hand.from;
        const [x1, y1] = hand.to;
        const xm = (x0 + x1) / 2;
        const mesh = new Mesh({ name: "m12_mesh", vertices: {}, origin: [0, 0, 0] });
        const v = mesh.addVertices([x0, y0, z], [xm, y0, z], [x1, y0, z], [x0, y1, z], [xm, y1, z], [x1, y1, z]);
        const quad = (ids: string[], t: Texture, s: number) =>
          new MeshFace(mesh, { vertices: ids, uv: { [ids[0]!]: [0, s], [ids[1]!]: [s, s], [ids[2]!]: [s, 0], [ids[3]!]: [0, 0] }, texture: t.uuid });
        mesh.addFaces(quad([v[0]!, v[1]!, v[4]!, v[3]!], a, 10), quad([v[1]!, v[2]!, v[5]!, v[4]!], b, 16));
        mesh.addTo(hand.parent as Group).init();
        (globalThis as any).Canvas.updateAll();
        return { parent: (mesh.parent as Group).name };
      });
      const world = () =>
        page.evaluate(() => {
          const m = (globalThis as any).Mesh.all.find((x: any) => x.name === "m12_mesh");
          m.mesh.updateWorldMatrix(true, false);
          return [...m.mesh.matrixWorld.elements.slice(12, 15)] as number[];
        });
      const w0 = (await op(page, "setTime", { key: "mesh", time: 0 }), await world());
      const w7 = (await op(page, "setTime", { key: "mesh", time: 0.7 }), await world());
      const path = join(ctx.artifactDir, "rig-mesh.bbmodel");
      await op(page, "save", { key: "mesh", path, overwrite: true });
      await op(page, "release", "mesh");
      const opened = await op<{ ok: boolean }>(page, "open", path);
      const after = await page.evaluate(() => {
        const m = (globalThis as any).Mesh.all.find((x: any) => x.name === "m12_mesh");
        return m ? { faces: Object.keys(m.faces).length, parent: m.parent.name, textures: Texture.all.filter((t) => t.name.startsWith("m12")).map((t) => [t.name, t.width]) } : null;
      });
      return { before, followsBone: w0.join() !== w7.join(), reopened: opened.ok, after };
    })();

    // ---- persisted plugin data on the project: what survives save / reopen -----------------------
    out.projectProperty = await page.evaluate(async (dir) => {
      const g = globalThis as any;
      newProject(Formats.free as never);
      new Cube({ name: "c", from: [0, 0, 0], to: [4, 4, 4] }).init();
      const property = new g.Property(g.ModelProject, "string", "m12_appearance");
      g.Project.m12_appearance = JSON.stringify({ layers: 1 });
      const withProp = g.Codecs.project.compile({ bitmaps: true });
      g.Project.saved = true;
      await g.Project.close(true);
      g.loadModelFile({ name: "a.bbmodel", path: `${dir}\\m12-a.bbmodel`, content: withProp });
      const registered = g.Project.m12_appearance ?? null;
      g.Project.saved = true;
      await g.Project.close(true);
      property.delete();
      g.loadModelFile({ name: "b.bbmodel", path: `${dir}\\m12-b.bbmodel`, content: withProp });
      const resaved = g.Codecs.project.compile({ bitmaps: true });
      g.Project.saved = true;
      await g.Project.close(true);
      return {
        compiledHasKey: withProp.includes("m12_appearance"),
        restoredWithPluginProperty: registered,
        keptWhenResavedWithoutProperty: resaved.includes("m12_appearance"),
      };
    }, ctx.artifactDir);

    // ---- sampler / uniform limits: many localized layers on one face -----------------------------
    const limit = await realize(page, { bundle, target: TARGET, key: "limit" });
    if (!limit.ok) throw new Error(limit.failure.message);
    const many: unknown[] = [];
    for (const count of [17, 64, 150, 220]) {
      const ls = Array.from({ length: count }, (_, k) => layerOf(leg, k % 20, Math.floor(k / 20), 1, 1, () => true, [255, 0, 255]));
      const j: LocalJob = { ...job, layers: ls.map(encodeLayer), bindings: [{ instance: "actor", part: leg.part, box: 0, face: leg.side, corners: leg.corners, layers: ls.map((_, i) => i) }] };
      await op(page, "setTime", { key: "limit", time: 0 });
      const img = await renderLocal(page, j, { azimuth: 0, elevation: 0, ppu: 100, unlit: true });
      let pixels = 0;
      for (let i = 0; i < img.data.length; i += 4) if (img.data[i] === 255 && img.data[i + 1] === 0 && img.data[i + 2] === 255) pixels++;
      // Oracle: ONE layer holding the same cells must render the identical image.
      const single = layerOf(leg, 0, 0, 20, Math.ceil(count / 20), (i, j) => j * 20 + i < count, [255, 0, 255]);
      const one = await renderLocal(page, { ...j, layers: [encodeLayer(single)], bindings: [{ ...j.bindings[0]!, layers: [0] }] }, { azimuth: 0, elevation: 0, ppu: 100, unlit: true });
      many.push({ layers: count, markPixels: pixels, glError: img.glError, vsSingleLayer: diff(one, img) });
    }
    out.manyLayers = many;

    out.unrelatedUntouched = await page.evaluate((u) => {
      const p = ModelProject.all.find((x) => x.uuid === u.uuid)!;
      p.select();
      return { open: Boolean(p), cubes: Cube.all.length === u.cubes, saved: p.saved };
    }, unrelated);
  });
  out.shutdown = mode;
  await writeJson("motion.json", out);
  console.log(JSON.stringify(out));
  expect(mode).toBeDefined();
}, 300_000);
