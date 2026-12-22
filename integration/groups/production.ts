/**
 * production: the engine-independent sprite package written by the plugin inside the real editor.
 * Written PNG and manifest bytes are read back from disk and compared with independent analytic
 * oracles (tests/fixtures/production/seed.ts documents the hand-derived expectations); a minimal
 * test-only recomposition by decoded depth proves what a consumer may do, no product compositor.
 *
 * Three shared scenarios: depth/partitions/registration on a tiny authored asset, the synchronized
 * worked-example package (two variants), and the real SDK stdio MCP production route with
 * lifecycle and output-safety checks.
 */
import { expect } from "bun:test";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { bundleOf } from "../../src/author/bundle";
import {
  appearance,
  asset,
  geometry,
  layer,
  material,
  part,
  point,
  rig,
  rigContract,
} from "../../src/author/index";
import type { Bundle } from "../../src/domain";
import type {
  Description,
  PreviewResult,
  ProduceResult,
} from "../../src/plugin/operations";
import { cameraBasis, project } from "../../src/preview/camera";
import type { Manifest, ManifestSprite } from "../../src/preview/production";
import {
  depthBytes,
  depthFromBytes,
  dequantizeDepth,
  quantizeDepth,
} from "../../src/preview/production";
import {
  exampleWithProfile,
  productionSeed,
} from "../../tests/fixtures/production/seed";
import {
  type Decoded,
  decodePng,
  fromBase64,
  pixelAt,
} from "../../tests/support/png";
import { type GroupContext, op, realizeOk } from "../context";
import { ROOT } from "../host";
import { seedWorkspace } from "../workspace";
import { call, callOk, connectServer, startBridge, stopBridge } from "./mcp";

const STACK = { kind: "asset", id: "stack.ts#stack" } as const;
const stackReq = (extra: Record<string, unknown> = {}): never =>
  ({
    bundle: productionSeed(),
    ...extra,
  }) as never;

interface Package {
  readonly dir: string;
  readonly manifest: Manifest;
  readonly files: string[];
  png(path: string): Promise<Decoded>;
  bytes(path: string): Promise<Buffer>;
}

async function walk(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p, base)));
    else out.push(p.slice(base.length + 1).replace(/\\/g, "/"));
  }
  return out.sort();
}

/** Read a published package from disk exactly as a consumer would (manifest-relative paths). */
export async function readPackage(dir: string): Promise<Package> {
  const manifest = JSON.parse(
    await readFile(join(dir, "manifest.json"), "utf8"),
  ) as Manifest;
  return {
    dir,
    manifest,
    files: await walk(dir),
    png: async (p) => decodePng(new Uint8Array(await readFile(join(dir, p)))),
    bytes: (p) => readFile(join(dir, p)),
  };
}

const exists = (p: string) =>
  stat(p).then(
    () => true,
    () => false,
  );

export async function produceOk(
  ctx: GroupContext,
  req: Record<string, unknown>,
): Promise<Extract<ProduceResult, { ok: true }>> {
  const r = await op<ProduceResult>(ctx.page, "produce", req);
  if (!r.ok)
    throw new Error(
      `produce failed: ${r.failure.phase} ${r.failure.code}: ${r.failure.message}`,
    );
  return r;
}

const sprite = (
  m: Manifest,
  layer: string,
  frame: number,
  dir: number,
): ManifestSprite => {
  const s = m.sprites.find(
    (x) =>
      x.layerId === layer && x.frameIndex === frame && x.directionIndex === dir,
  );
  if (!s) throw new Error(`no sprite ${layer} f${frame} d${dir}`);
  return s;
};

/** Structural closure every package must satisfy, whatever its content. */
export async function expectClosedPackage(pkg: Package): Promise<void> {
  const m = pkg.manifest;
  expect(m.schemaVersion).toBe(2);
  const layerIds = new Set(m.layers.map((l) => l.id));
  const refs = new Set<string>(["manifest.json"]);
  expect(m.sprites.length).toBe(
    m.frames.length *
      m.orientations.length *
      m.directions.length *
      m.layers.length,
  );
  const seen = new Set<string>();
  for (const s of m.sprites) {
    expect(layerIds.has(s.layerId)).toBe(true);
    expect(s.frameIndex).toBeLessThan(m.frames.length);
    expect(s.directionIndex).toBeLessThan(m.directions.length);
    expect(s.orientationIndex).toBeLessThan(m.orientations.length);
    const key = `${s.layerId}|${s.frameIndex}|${s.orientationIndex}|${s.directionIndex}`;
    expect(seen.has(key), `duplicate sprite ${key}`).toBe(false);
    seen.add(key);
    if (s.colorPath === null) {
      expect(s.depthPath).toBeNull();
      expect([s.width, s.height]).toEqual([0, 0]);
      expect(s.offset).toEqual([0, 0]);
      continue;
    }
    refs.add(s.colorPath);
    const color = await pkg.png(s.colorPath);
    expect([color.width, color.height]).toEqual([s.width, s.height]);
    if (m.profile.channels.includes("depth")) {
      expect(s.depthPath).not.toBeNull();
      const dp = s.depthPath as string;
      refs.add(dp);
      const depth = await pkg.png(dp);
      expect([depth.width, depth.height]).toEqual([s.width, s.height]);
      // Binary coverage, identical in both channels; uncovered samples are all zero and covered
      // depth samples have B = 0: one aggregate count of violating pixels per sprite.
      let violations = 0;
      for (let i = 0; i < s.width * s.height; i++) {
        const c = color.data.subarray(i * 4, i * 4 + 4);
        const d = depth.data.subarray(i * 4, i * 4 + 4);
        const ca = c[3] as number;
        const ok =
          ca === (d[3] as number) &&
          (ca === 0
            ? c.every((v) => v === 0) && d.every((v) => v === 0)
            : ca === 255 && d[2] === 0);
        if (!ok) violations++;
      }
      expect(violations, `${dp} coverage/zero/B invariants`).toBe(0);
    } else expect(s.depthPath).toBeNull();
  }
  // No file other than the manifest and the referenced images exists in the package.
  expect(pkg.files).toEqual([...refs].sort());
}

/** Minimal test-only recomposition at one global pixel: higher q, then priority, then ascending id. */
export async function recomposePixel(
  pkg: Package,
  frame: number,
  dir: number,
  x: number,
  y: number,
  reverse = false,
): Promise<{ layer: string; rgb: number[]; q: number } | null> {
  const m = pkg.manifest;
  let order = m.sprites.filter(
    (s) => s.frameIndex === frame && s.directionIndex === dir,
  );
  if (reverse) order = [...order].reverse(); // draw order must not matter
  let best: { layer: string; prio: number; rgb: number[]; q: number } | null =
    null;
  for (const s of order) {
    if (!s.colorPath || !s.depthPath) continue;
    const lx = x - s.offset[0];
    const ly = y - s.offset[1];
    if (lx < 0 || ly < 0 || lx >= s.width || ly >= s.height) continue;
    const color = pixelAt(await pkg.png(s.colorPath), lx, ly);
    if (color[3] !== 255) continue;
    const d = pixelAt(await pkg.png(s.depthPath), lx, ly);
    const q = depthFromBytes(d[0] as number, d[1] as number);
    const prio = (
      m.layers.find((l) => l.id === s.layerId) as { priority: number }
    ).priority;
    const cand = {
      layer: s.layerId,
      prio,
      rgb: color.slice(0, 3) as number[],
      q,
    };
    if (
      !best ||
      cand.q > best.q ||
      (cand.q === best.q &&
        (cand.prio > best.prio ||
          (cand.prio === best.prio && cand.layer < best.layer)))
    )
      best = cand;
  }
  return best && { layer: best.layer, rgb: best.rgb, q: best.q };
}

const rgbHex = (c: readonly number[]) =>
  c.map((v) => v.toString(16).padStart(2, "0")).join("");

export async function production(ctx: GroupContext): Promise<void> {
  const { page } = ctx;
  const root = join(ctx.artifactDir, "m0006 production");
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  const timings: string[] = [];

  // ---------------------------------------------------------------------------------------------
  await ctx.scenario(
    "production",
    "partitions, depth bytes, registration and failure atomicity on the authored stack",
    async () => {
      const r = await realizeOk(
        page,
        stackReq({ target: STACK, key: "static" }),
      );
      const key = r.summary.key;
      const dir = join(root, "stack-front-back");
      const out = await produceOk(ctx, {
        key,
        profile: "sprites",
        outputDir: dir,
      });
      timings.push(`stack package ${out.production.elapsedMs} ms`);
      expect(out.production.counts).toMatchObject({
        frames: 1,
        directions: 2,
        layers: 4,
        sprites: 8,
        emptySprites: 0,
        colorFiles: 8,
        depthFiles: 8,
      });
      expect(out.production.manifestPath).toBe(join(dir, "manifest.json"));
      const pkg = await readPackage(dir);
      await expectClosedPackage(pkg);
      const m = pkg.manifest;
      expect(m).toMatchObject({
        sourceId: "stack.ts#stack",
        target: { kind: "asset", poseId: null, animationId: null },
        profileId: "stack.ts#sprites",
        durationSeconds: null,
        loop: false,
      });
      expect(m.profile).toMatchObject({
        pixelsPerUnit: 4,
        elevationDegrees: 0,
        fps: 2.5,
        depthMin: -4,
        depthMax: 4,
        channels: ["color", "depth"],
      });
      expect(m.directions).toEqual([
        { index: 0, name: "front", azimuthDegrees: 0 },
        { index: 1, name: "back", azimuthDegrees: 180 },
      ]);
      expect(m.frames).toEqual([
        { index: 0, timeSeconds: 0, durationSeconds: null },
      ]);
      // Model-owned partitions: layer, sublayers (authored order) and inherited priorities.
      expect(m.layers).toEqual([
        {
          id: "stack/body",
          instanceId: "stack",
          name: "body",
          sublayer: null,
          priority: 0,
        },
        {
          id: "stack/cover",
          instanceId: "stack",
          name: "cover",
          sublayer: null,
          priority: 1,
        },
        {
          id: "stack/decal/b",
          instanceId: "stack",
          name: "decal",
          sublayer: "b",
          priority: 2,
        },
        {
          id: "stack/decal/a",
          instanceId: "stack",
          name: "decal",
          sublayer: "a",
          priority: 2,
        },
      ]);
      expect(m.instances[0]).toMatchObject({
        id: "stack",
        assetId: "stack.ts#stack",
        appearanceId: "stack.ts#stack_appearance",
      });

      // Front: exact crops on the common lattice and the independent byte oracles.
      const body = sprite(m, "stack/body", 0, 0);
      expect([body.width, body.height, ...body.offset]).toEqual([8, 4, 0, -4]);
      const bc = await pkg.png(body.colorPath as string);
      const bd = await pkg.png(body.depthPath as string);
      for (const [x, y] of [
        [1, 1],
        [2, 2],
      ] as const) {
        expect(rgbHex(pixelAt(bc, x, y))).toBe("20a040ff"); // front cell hides the slab
        expect(Array.from(pixelAt(bd, x, y))).toEqual([223, 255, 0, 255]); // z=3
      }
      for (const [x, y] of [
        [5, 1],
        [6, 2],
      ] as const) {
        expect(rgbHex(pixelAt(bc, x, y))).toBe("c04020ff");
        expect(Array.from(pixelAt(bd, x, y))).toEqual([159, 255, 0, 255]); // z=1
      }
      const cover = sprite(m, "stack/cover", 0, 0);
      expect([cover.width, cover.height, ...cover.offset]).toEqual([
        4, 4, 4, -4,
      ]);
      const cd = await pkg.png(cover.depthPath as string);
      expect(Array.from(pixelAt(cd, 1, 1))).toEqual([191, 255, 0, 255]); // z=2
      expect(
        rgbHex(pixelAt(await pkg.png(cover.colorPath as string), 2, 2)),
      ).toBe("2040c0ff");
      for (const id of ["stack/decal/a", "stack/decal/b"]) {
        const s = sprite(m, id, 0, 0);
        expect([s.width, s.height, ...s.offset]).toEqual([4, 4, 0, -4]);
        expect(
          Array.from(pixelAt(await pkg.png(s.depthPath as string), 1, 1)),
        ).toEqual([223, 255, 0, 255]);
      }
      // Recomposition: nearest wins regardless of draw order; exact ties by priority, then id.
      for (const reverse of [false, true]) {
        const left = await recomposePixel(pkg, 0, 0, 1, -2, reverse);
        expect(left?.layer).toBe("stack/decal/a"); // q tie with body (prio 0) and decal/b (same prio): a < b
        expect(rgbHex(left?.rgb ?? [])).toBe("e0c020");
        const right = await recomposePixel(pkg, 0, 0, 5, -2, reverse);
        expect(right?.layer).toBe("stack/cover"); // nearer than the slab although the slab is drawn first
        expect(right?.q).toBe(49151);
        expect(await recomposePixel(pkg, 0, 0, 20, 20, reverse)).toBeNull(); // uncovered
      }
      // A partition hidden in the combined preview still holds its own pixels.
      const combined = await op<PreviewResult>(page, "preview", {
        key,
        profile: "sprites",
        views: ["front"],
        sheet: false,
      });
      if (!combined.ok) throw new Error(combined.failure.message);
      const cp = decodePng(
        fromBase64(combined.preview.views[0]?.png as string),
      );
      expect(rgbHex(pixelAt(cp, 5 - 0, 1)).slice(0, 6)).toBe("2040c0"); // cover hides the slab...
      expect(rgbHex(pixelAt(bc, 5, 1)).slice(0, 6)).toBe("c04020"); // ...but the body sprite keeps red

      // Back: same partitions, other registration, depth and occlusion (the slab hides its front cell).
      const bb0 = sprite(m, "stack/body", 0, 1);
      expect([bb0.width, bb0.height, ...bb0.offset]).toEqual([8, 4, -8, -4]);
      const bbc = await pkg.png(bb0.colorPath as string);
      const bbd = await pkg.png(bb0.depthPath as string);
      const qBack = quantizeDepth(0, -4, 4); // slab back face at z=0, depth -z = 0
      expect(Array.from(pixelAt(bbd, 1, 1))).toEqual([
        ...depthBytes(qBack),
        0,
        255,
      ]);
      expect(rgbHex(pixelAt(bbc, 1, 1)).slice(0, 6)).toBe("c04020");
      expect(rgbHex(pixelAt(bbc, 6, 2)).slice(0, 6)).toBe("c04020");
      const backCover = sprite(m, "stack/cover", 0, 1);
      expect([backCover.width, backCover.height, ...backCover.offset]).toEqual([
        4, 4, -8, -4,
      ]);
      expect(
        Array.from(
          pixelAt(await pkg.png(backCover.depthPath as string), 1, 1),
        ).slice(0, 2),
      ).toEqual([...depthBytes(quantizeDepth(-1, -4, 4))]);
      const left = await recomposePixel(pkg, 0, 1, -2, -2);
      expect(left?.layer).toBe("stack/body"); // behind-the-slab decals lose despite priority 2
      expect(dequantizeDepth(left?.q ?? 0, -4, 4)).toBeCloseTo(0, 3);

      // Color-only profile: no depth directory, no depth references.
      const colorDir = join(root, "stack-color");
      const co = await produceOk(ctx, {
        key,
        profile: "sprites_color",
        outputDir: colorDir,
      });
      expect(co.production.counts).toMatchObject({
        depthFiles: 0,
        colorFiles: 4,
      });
      const cpkg = await readPackage(colorDir);
      await expectClosedPackage(cpkg);
      expect(cpkg.files.some((f) => f.startsWith("depth/"))).toBe(false);
      expect(cpkg.manifest.profile.channels).toEqual(["color"]);

      // An occluded out-of-range surface is no error: the slab's rear face (z=0) is outside
      // [0.5, 3.5] but hidden by its own front face.
      const farDir = join(root, "stack-occluded-far");
      await produceOk(ctx, { key, profile: "occluded_far", outputDir: farDir });
      await expectClosedPackage(await readPackage(farDir));

      // Covered out-of-range nearest surface: failure, nothing published, nothing left behind.
      const badDir = join(root, "stack-narrow");
      const bad = await op<ProduceResult>(page, "produce", {
        key,
        profile: "narrow",
        outputDir: badDir,
      });
      expect(bad.ok).toBe(false);
      if (!bad.ok) {
        expect(bad.failure.code).toBe("production.depth-out-of-range");
        expect(bad.failure.message).toContain("stack/");
        expect(bad.failure.message).toContain("depth_range");
        expect(bad.failure.incompleteOutput).toBeUndefined();
      }
      expect(await exists(badDir)).toBe(false);

      // Physical range test before quantization: the nearest surface (z=3) lies 1e-5 beyond the
      // range end, which would still round to q=65535, and is rejected; exactly on the end it is
      // the end sample.
      const edgeOut = await op<ProduceResult>(page, "produce", {
        key,
        profile: "edge_out",
        outputDir: join(root, "stack-edge-out"),
      });
      expect(edgeOut.ok).toBe(false);
      if (!edgeOut.ok)
        expect(edgeOut.failure.code).toBe("production.depth-out-of-range");
      expect(await exists(join(root, "stack-edge-out"))).toBe(false);
      const collapsed = await op<ProduceResult>(page, "produce", {
        key,
        profile: "collapsed",
        outputDir: join(root, "stack-collapsed"),
      });
      expect(collapsed.ok).toBe(false);
      if (!collapsed.ok) {
        expect(collapsed.failure.code).toBe("production.depth-unrepresentable");
        expect(collapsed.failure.message).toContain("Widen depth_range");
      }
      expect(await exists(join(root, "stack-collapsed"))).toBe(false);
      const edgeDir = join(root, "stack-edge-on");
      await produceOk(ctx, { key, profile: "edge_on", outputDir: edgeDir });
      const edgePkg = await readPackage(edgeDir);
      const edgeBody = sprite(edgePkg.manifest, "stack/body", 0, 0);
      expect(
        Array.from(
          pixelAt(await edgePkg.png(edgeBody.depthPath as string), 1, 1),
        ),
      ).toEqual([255, 255, 0, 255]);

      // Existing destinations are never touched; relative, missing-parent and unknown-profile are refused.
      const taken = join(root, "taken");
      await mkdir(taken);
      await writeFile(join(taken, "keep.txt"), "sentinel");
      const refused = await op<ProduceResult>(page, "produce", {
        key,
        profile: "sprites",
        outputDir: taken,
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok)
        expect(refused.failure.code).toBe("production.output-exists");
      expect(await readdir(taken)).toEqual(["keep.txt"]);
      expect(await readFile(join(taken, "keep.txt"), "utf8")).toBe("sentinel");
      for (const [req, code] of [
        [
          { key, profile: "sprites", outputDir: "relative/out" },
          "production.bad-output",
        ],
        [
          { key, profile: "sprites", outputDir: join(root, "no parent", "x") },
          "production.parent-missing",
        ],
        [
          { key, profile: "nope", outputDir: join(root, "nope") },
          "production.unknown-target",
        ],
        [
          { key: "missing", profile: "sprites", outputDir: join(root, "nope") },
          "lifecycle.unknown-key",
        ],
      ] as const) {
        const f = await op<ProduceResult>(page, "produce", req);
        expect(f.ok).toBe(false);
        if (!f.ok) expect(f.failure.code).toBe(code);
      }
      // Permission contrast: a parent the profile never granted is refused with setup instructions.
      const ungranted = join(dirname(ctx.artifactDir), "m0006-ungranted");
      await mkdir(ungranted, { recursive: true });
      try {
        const denied = await op<ProduceResult>(page, "produce", {
          key,
          profile: "sprites",
          outputDir: join(ungranted, "pkg"),
        });
        expect(denied.ok).toBe(false);
        if (!denied.ok) {
          expect(denied.failure.code).toBe("production.permission-denied");
          expect(denied.failure.message).toContain(
            "Allow sprite production output folder",
          );
        }
        expect(await readdir(ungranted)).toEqual([]);
      } finally {
        await rm(ungranted, { recursive: true, force: true });
      }

      // Moving registration: a nonloop clip realized at a nonzero time; the package covers the
      // whole schedule and the editor keeps the time it had.
      const anim = await realizeOk(
        page,
        stackReq({
          target: { ...STACK, animation: "drift_once", time: 0.2 },
          key: "once",
        }),
      );
      const akey = anim.summary.key;
      const adir = join(root, "stack-drift-once");
      const a = await produceOk(ctx, {
        key: akey,
        profile: "sprites",
        outputDir: adir,
      });
      expect(a.production.counts.frames).toBe(3);
      const ap = await readPackage(adir);
      await expectClosedPackage(ap);
      expect(ap.manifest.frames).toEqual([
        { index: 0, timeSeconds: 0, durationSeconds: 0.4 },
        { index: 1, timeSeconds: 0.4, durationSeconds: 0.4 },
        { index: 2, timeSeconds: 0.8, durationSeconds: 0 },
      ]);
      expect(ap.manifest).toMatchObject({ durationSeconds: 0.8, loop: false });
      expect(ap.manifest.target.animationId).toBe("stack.ts#drift_once");
      const inst = ap.manifest.instances[0];
      expect(inst?.samples.map((s) => s.root.position)).toEqual([
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
      ]);
      expect(inst?.samples.map((s) => s.root.projected[0])).toEqual([
        [0, 0],
        [4, 0],
        [8, 0],
      ]);
      expect(inst?.samples.map((s) => s.root.projected[1])).toEqual([
        [0, 0],
        [-4, 0],
        [-8, 0],
      ]);
      // The body sprite moves across the common lattice with the root; its pixels do not change.
      const offs = [0, 1, 2].map(
        (f) => sprite(ap.manifest, "stack/body", f, 0).offset,
      );
      expect(offs).toEqual([
        [0, -4],
        [4, -4],
        [8, -4],
      ]);
      const b0 = await ap.bytes(
        sprite(ap.manifest, "stack/body", 0, 0).colorPath as string,
      );
      const b2 = await ap.bytes(
        sprite(ap.manifest, "stack/body", 2, 0).colorPath as string,
      );
      expect(b0.equals(b2)).toBe(true);
      expect(ap.manifest.events).toEqual([]);
      const desc = await op<{ ok: true; description: Description }>(
        page,
        "describe",
        akey,
      );
      expect(desc.description.summary.motion.time).toBe(0.2);
      expect(desc.description.summary.motion.valid).toBe(true);

      // Elevated oblique view: silhouette corners are uncovered, depth stays inside the partition's span.
      const oDir = join(root, "stack-oblique");
      await produceOk(ctx, { key, profile: "oblique", outputDir: oDir });
      const op1 = await readPackage(oDir);
      await expectClosedPackage(op1);
      const ob = sprite(op1.manifest, "stack/body", 0, 0);
      const oc = await pkg2(op1, ob.colorPath as string);
      expect(Array.from(pixelAt(oc, 0, 0))).toEqual([0, 0, 0, 0]);
      const basis = cameraBasis(45, 30);
      const lo =
        -Math.abs(basis.C[0]) * 2 -
        Math.abs(basis.C[1]) -
        Math.abs(basis.C[2]) * 4;
      const hi =
        Math.abs(basis.C[0]) * 2 +
        Math.abs(basis.C[1]) +
        Math.abs(basis.C[2]) * 4;
      const od = await pkg2(op1, ob.depthPath as string);
      let covered = 0;
      for (let i = 0; i < od.width * od.height; i++)
        if (od.data[i * 4 + 3] === 255) {
          covered++;
          const d = dequantizeDepth(
            depthFromBytes(
              od.data[i * 4] as number,
              od.data[i * 4 + 1] as number,
            ),
            -4,
            4,
          );
          expect(d).toBeGreaterThanOrEqual(lo - 1e-3);
          expect(d).toBeLessThanOrEqual(hi + 1e-3);
        }
      expect(covered).toBeGreaterThan(20);
      void project;
    },
  );

  // ---------------------------------------------------------------------------------------------
  await ctx.scenario(
    "production",
    "synchronized worked-example package: timing, membership, anchors and variants",
    async () => {
      const docs = exampleWithProfile();
      const key = (id: string) =>
        realizeOk(page, {
          bundle: docs,
          target: { kind: "composition", id },
        }).then((r) => r.summary.key);
      const green = await key("scene.ts#green_reach");
      const blue = await key("scene.ts#blue_reach");
      const gDir = join(root, "reach-green");
      const bDir = join(root, "reach-blue");
      const g = await produceOk(ctx, {
        key: green,
        profile: "quick",
        outputDir: gDir,
      });
      const b = await produceOk(ctx, {
        key: blue,
        profile: "quick",
        outputDir: bDir,
      });
      timings.push(
        `worked example ${g.production.elapsedMs} ms / ${b.production.elapsedMs} ms`,
      );
      expect(g.production.counts).toMatchObject({
        frames: 3,
        directions: 2,
        layers: 5,
        sprites: 30,
        events: 1,
      });
      const gp = await readPackage(gDir);
      const bp = await readPackage(bDir);
      await expectClosedPackage(gp);
      await expectClosedPackage(bp);
      const m = gp.manifest;
      expect(m.frames.map((f) => [f.timeSeconds, f.durationSeconds])).toEqual([
        [0, 0.4],
        [0.4, 0.4],
        [0.8, 0],
      ]);
      expect(m).toMatchObject({
        durationSeconds: 0.8,
        loop: false,
        sourceId: "scene.ts#green_reach",
      });
      expect(m.layers.map((l) => [l.id, l.priority])).toEqual([
        ["actor/body", 0],
        ["actor/legs", 20],
        ["actor/shirt/torso", 40],
        ["actor/shirt/sleeves", 40],
        ["prop/body", 0],
      ]);
      expect(m.events).toEqual([
        {
          instanceId: "actor",
          timeSeconds: 0.4,
          name: "contact",
          payload: null,
        },
      ]);
      expect(m.instances.map((i) => [i.id, i.assetId])).toEqual([
        ["actor", "worker.ts#green_worker"],
        ["prop", "scene.ts#crate"],
      ]);
      expect(m.instances[0]?.footprint).not.toBeNull();
      // Anchors come from the native frames: the prop handle is fixed, the grip reaches it.
      const handle = m.instances[1]?.samples.map((s) =>
        s.anchors.find((a) => a.name === "handle"),
      );
      for (const a of handle ?? []) {
        expect(a?.position[0]).toBeCloseTo(-0.28, 6);
        expect(a?.position[1]).toBeCloseTo(0.72, 6);
        expect(a?.position[2]).toBeCloseTo(0.28, 6);
      }
      const grip = m.instances[0]?.samples.map((s) =>
        s.anchors.find((a) => a.name === "right_grip"),
      );
      for (const i of [1, 2]) {
        expect(grip?.[i]?.position[0]).toBeCloseTo(-0.28, 2);
        expect(grip?.[i]?.position[1]).toBeCloseTo(0.72, 2);
        expect(grip?.[i]?.position[2]).toBeCloseTo(0.28, 2);
      }
      expect(grip?.[0]?.position[2]).toBeLessThan(0.08); // not yet reached at t=0
      const basis0 = cameraBasis(0, 45);
      const want = project([-0.28, 0.72, 0.28], [0, 0, 0], basis0, 10);
      expect(handle?.[0]?.projected[0]?.[0]).toBeCloseTo(want.x, 6);
      expect(handle?.[0]?.projected[0]?.[1]).toBeCloseTo(want.y, 6);
      // Motion is real: the reaching arm's partition changes across frames, the static prop's does not.
      const bodyDepth = async (f: number) =>
        gp.bytes(sprite(m, "actor/body", f, 0).depthPath as string);
      expect((await bodyDepth(0)).equals(await bodyDepth(2))).toBe(false);
      const propColor = async (f: number) =>
        gp.bytes(sprite(m, "prop/body", f, 0).colorPath as string);
      expect((await propColor(0)).equals(await propColor(2))).toBe(true);
      expect(sprite(m, "prop/body", 0, 0).offset).toEqual(
        sprite(m, "prop/body", 2, 0).offset,
      );
      // Variants: unchanged partitions are byte-identical; the changed shirt differs in color only.
      for (const layer of ["actor/body", "actor/legs", "prop/body"])
        for (let f = 0; f < 3; f++)
          for (let d = 0; d < 2; d++) {
            const sg = sprite(m, layer, f, d);
            const sb = sprite(bp.manifest, layer, f, d);
            expect(sb).toEqual(sg);
            if (sg.colorPath) {
              expect(
                (await gp.bytes(sg.colorPath)).equals(
                  await bp.bytes(sb.colorPath as string),
                ),
              ).toBe(true);
              expect(
                (await gp.bytes(sg.depthPath as string)).equals(
                  await bp.bytes(sb.depthPath as string),
                ),
              ).toBe(true);
            }
          }
      const st = sprite(m, "actor/shirt/torso", 0, 0);
      const stb = sprite(bp.manifest, "actor/shirt/torso", 0, 0);
      expect(stb.offset).toEqual(st.offset);
      expect(
        (await gp.bytes(st.colorPath as string)).equals(
          await bp.bytes(stb.colorPath as string),
        ),
      ).toBe(false);
      expect(
        (await gp.bytes(st.depthPath as string)).equals(
          await bp.bytes(stb.depthPath as string),
        ),
      ).toBe(true);
      expect(bp.manifest.sourceId).toBe("scene.ts#blue_reach");

      // Representative inspectable artifacts (ignored by Git), not fixtures.
      const art = join(ROOT, ".tmp", "m0006-artifacts");
      await rm(art, { recursive: true, force: true });
      await mkdir(join(art, "color"), { recursive: true });
      await mkdir(join(art, "depth"), { recursive: true });
      await writeFile(
        join(art, "reach-green-manifest.json"),
        JSON.stringify(m, null, 1),
      );
      for (const [layer, f] of [
        ["actor/body", 1],
        ["actor/shirt/torso", 1],
      ] as const) {
        const s = sprite(m, layer, f, 0);
        await copyFile(
          join(gDir, s.colorPath as string),
          join(art, "color", s.colorPath?.split("/").pop() as string),
        );
        await copyFile(
          join(gDir, s.depthPath as string),
          join(art, "depth", s.depthPath?.split("/").pop() as string),
        );
      }
    },
  );

  // ---------------------------------------------------------------------------------------------
  await ctx.scenario(
    "production",
    "real MCP production route: compact result, looping package, refusal, late failure and restoration",
    async () => {
      const port = await startBridge(ctx);
      const c = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: "t0ken-for-tests-only-0123456789abcdef",
      });
      try {
        const tools = (await c.client.listTools()).tools.map((t) => t.name);
        expect(tools).toContain("produce");
        const st = await callOk(c, "status");
        expect(st.structuredContent?.capabilities.bridgeOperations).toContain(
          "produce",
        );

        const workspace = await seedWorkspace(
          join(root, "mcp ws"),
          "stack.ts",
          "production",
        );
        const realizeVia = async (anim: string, key: string, time?: number) =>
          (
            await callOk(c, "realize", {
              workspace,
              sources: ["stack.ts"],
              key,
              target: {
                kind: STACK.kind,
                id: "workspace/stack.ts#stack",
                animation: anim,
                ...(time !== undefined ? { time } : {}),
              },
            })
          ).structuredContent?.summary.key as string;

        // Looping clip through the real tool; the destination name contains spaces.
        const loopKey = await realizeVia("drift", "loop");
        const dir = join(root, "mcp out", "loop package");
        await mkdir(join(root, "mcp out"), { recursive: true });
        const res = await callOk(c, "produce", {
          key: loopKey,
          profile: "sprites",
          outputDir: dir,
        });
        expect(res.content.every((x) => x.type === "text")).toBe(true); // no image payload
        expect(JSON.stringify(res).length).toBeLessThan(6000);
        const p = res.structuredContent?.production;
        expect(p.counts).toMatchObject({
          frames: 2,
          directions: 2,
          layers: 4,
          sprites: 16,
          events: 3,
        });
        expect(p.manifestPath).toBe(join(dir, "manifest.json"));
        const pkg = await readPackage(dir);
        await expectClosedPackage(pkg);
        expect(pkg.manifest.loop).toBe(true);
        expect(
          pkg.manifest.frames.map((f) => [f.timeSeconds, f.durationSeconds]),
        ).toEqual([
          [0, 0.4],
          [0.4, 0.4],
        ]);
        // One authored cycle: the paired step (0 and 0.8) once at 0, the unmatched end stays at 0.8.
        expect(pkg.manifest.events).toEqual([
          { instanceId: "stack", timeSeconds: 0, name: "step", payload: "L" },
          { instanceId: "stack", timeSeconds: 0.4, name: "mid", payload: null },
          { instanceId: "stack", timeSeconds: 0.8, name: "end", payload: null },
        ]);
        expect(
          pkg.manifest.instances[0]?.samples.map((s) => s.root.position[0]),
        ).toEqual([0, 1]);
        // The manifest-relative paths resolve to real PNGs of the claimed size.
        const first = pkg.manifest.sprites.find((s) => s.colorPath);
        expect((await pkg.png(first?.colorPath as string)).width).toBe(
          first?.width as number,
        );

        // Existing destination with sentinel content: refused, unchanged.
        const taken = join(root, "mcp out", "taken dir");
        await mkdir(taken);
        await writeFile(join(taken, "sentinel.txt"), "keep");
        const exist = await call(c, "produce", {
          key: loopKey,
          profile: "sprites",
          outputDir: taken,
        });
        expect(exist.isError).toBe(true);
        expect(exist.structuredContent?.failure.code).toBe(
          "production.output-exists",
        );
        expect(await readdir(taken)).toEqual(["sentinel.txt"]);

        // Unavailable permission: one contrast, no dialog, no file.
        const ungranted = join(dirname(ctx.artifactDir), "m0006-ungranted-mcp");
        await mkdir(ungranted, { recursive: true });
        try {
          const denied = await call(c, "produce", {
            key: loopKey,
            profile: "sprites",
            outputDir: join(ungranted, "pkg"),
          });
          expect(denied.isError).toBe(true);
          expect(denied.structuredContent?.failure.code).toBe(
            "production.permission-denied",
          );
          expect(await readdir(ungranted)).toEqual([]);
        } finally {
          await rm(ungranted, { recursive: true, force: true });
        }

        // Late failure: frame 1 of `approach` leaves the depth range after frame 0 was written.
        const lateKey = await realizeVia("approach", "late", 0.2);
        // An unrelated project is the selected one; production must give the selection back.
        const other = await realizeOk(page, {
          bundle: previewlessOther(),
          target: { kind: "asset", id: "other.ts#o" },
        });
        const otherUuid = other.summary.projectUuid;
        await page.evaluate(
          (k) =>
            (
              globalThis as unknown as {
                AiSpriteAssetBench: { describe(k: string): unknown };
              }
            ).AiSpriteAssetBench.describe(k),
          lateKey,
        );
        const lateDir = join(root, "mcp out", "late failure");
        const late = await call(c, "produce", {
          key: lateKey,
          profile: "sprites",
          outputDir: lateDir,
        });
        expect(late.isError).toBe(true);
        expect(late.structuredContent?.failure.code).toBe(
          "production.depth-out-of-range",
        );
        expect(late.structuredContent?.failure.message).toContain("frame 1");
        expect(await exists(lateDir)).toBe(false); // frame 0's images were created, then removed; no manifest
        const state = await page.evaluate(
          ([u, k]) => ({
            selected: Project.uuid,
            other: ModelProject.all.find((p) => p.uuid === u)?.saved,
            time: (
              globalThis as unknown as {
                AiSpriteAssetBench: {
                  describe(k: string): {
                    description: {
                      summary: { motion: { time: number; valid: boolean } };
                    };
                  };
                };
              }
            ).AiSpriteAssetBench.describe(k as string).description.summary
              .motion,
          }),
          [otherUuid, lateKey] as const,
        );
        expect(state.selected).toBe(otherUuid);
        expect(state.time).toMatchObject({ time: 0.2, valid: true });

        // An existing unreliable marker survives a production that fails before any evaluation
        // (project selection) and is cleared only by a successful native restoration.
        const lateMotion = (): Promise<{ valid: boolean }> =>
          page.evaluate(
            async (k) =>
              (
                (await (
                  globalThis as unknown as {
                    AiSpriteAssetBench: {
                      describe(k: string): Promise<{
                        description: {
                          summary: { motion: { valid: boolean } };
                        };
                      }>;
                    };
                  }
                ).AiSpriteAssetBench.describe(k)) as {
                  description: { summary: { motion: { valid: boolean } } };
                }
              ).description.summary.motion,
            lateKey,
          );
        await page.evaluate(() => {
          const c = (
            globalThis as unknown as { Canvas: Record<string, unknown> }
          ).Canvas as { updateAll: (...a: unknown[]) => unknown };
          const original = c.updateAll;
          (globalThis as Record<string, unknown>).__restoreCanvas = () => {
            c.updateAll = original;
          };
          c.updateAll = () => {
            throw new Error("injected host failure");
          };
        });
        try {
          const broken = await op<{ ok: boolean; failure?: { code: string } }>(
            page,
            "setTime",
            { key: lateKey, time: 0.4 },
          );
          expect(broken.ok).toBe(false);
          expect(broken.failure?.code).toBe("motion.restore-failed");
        } finally {
          await page.evaluate(() =>
            (
              globalThis as unknown as { __restoreCanvas?: () => void }
            ).__restoreCanvas?.(),
          );
        }
        expect((await lateMotion()).valid).toBe(false);
        const lateUuid = await page.evaluate(
          async (k) =>
            (
              (await (
                globalThis as unknown as {
                  AiSpriteAssetBench: {
                    describe(k: string): Promise<{
                      description: { summary: { projectUuid: string } };
                    }>;
                  };
                }
              ).AiSpriteAssetBench.describe(k)) as {
                description: { summary: { projectUuid: string } };
              }
            ).description.summary.projectUuid,
          lateKey,
        );
        await page.evaluate((u) => {
          const p = ModelProject.all.find((x) => x.uuid === u) as unknown as {
            select: () => unknown;
          };
          const original = p.select;
          (globalThis as Record<string, unknown>).__restoreSelect = () => {
            p.select = original;
          };
          p.select = () => {
            throw new Error("injected selection failure");
          };
        }, lateUuid);
        try {
          const unselectable = await op<ProduceResult>(page, "produce", {
            key: lateKey,
            profile: "sprites",
            outputDir: join(root, "mcp out", "no selection"),
          });
          expect(unselectable.ok).toBe(false);
          if (!unselectable.ok)
            expect(unselectable.failure.message).toContain(
              "injected selection failure",
            );
        } finally {
          await page.evaluate(() =>
            (
              globalThis as unknown as { __restoreSelect?: () => void }
            ).__restoreSelect?.(),
          );
        }
        expect((await lateMotion()).valid).toBe(false); // marker untouched
        const recovering = await op<ProduceResult>(page, "produce", {
          key: lateKey,
          profile: "sprites",
          outputDir: join(root, "mcp out", "recovering"),
        });
        expect(recovering.ok).toBe(false); // the approach leaves the range at frame 1 ...
        expect((await lateMotion()).valid).toBe(true); // ... but the restoration healed the state

        // The editor is healthy: a small production succeeds right after the failure.
        const again = await callOk(c, "produce", {
          key: loopKey,
          profile: "sprites_color",
          outputDir: join(root, "mcp out", "after failure"),
        });
        expect(again.structuredContent?.production.counts.depthFiles).toBe(0);
        await expectClosedPackage(
          await readPackage(join(root, "mcp out", "after failure")),
        );
      } finally {
        await c.close();
        await stopBridge(ctx);
      }
    },
  );

  console.log(`production measurements: ${timings.join("; ")}`);
}

const pkg2 = (p: Package, path: string) => p.png(path);

/** A second, unrelated one-cell asset (the project production must not disturb). */
function previewlessOther(): Bundle {
  const m = material("m", "#808080");
  const g = geometry({
    key: "g",
    size: [1, 1, 1],
    cellCm: 100,
    operations: [point(m, [0, 0, 0])],
  });
  const c = rigContract({ key: "c", bones: [{ name: "root", parent: null }] });
  const r = rig({
    key: "r",
    contract: c,
    bones: [{ name: "root", position: [0, 0, 0] }],
  });
  const a = appearance({
    key: "a",
    rig: r,
    layers: [layer("l", 0, [part("p", g, { attach: "root" })])],
  });
  return bundleOf("other.ts", [asset({ key: "o", appearance: a })]);
}
