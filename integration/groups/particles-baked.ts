/**
 * Baked effect production in the real editor, verified by decoding what was written: standalone
 * frames equal the preview's APNG frames on the common lattice; contextual frames, composited in
 * linear light over the context's own render, give the preview within the rounding of one more
 * RGBA8 quantization; and the context's render registers with its physical sprite package.
 */
import { expect } from "bun:test";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import type { BakedManifest } from "../../src/particles/baked";
import type { RealizeRequest } from "../../src/plugin/operations";
import type {
  BakedProduction,
  PreviewParticlesResult,
  ProduceParticlesResult,
} from "../../src/plugin/particles";
import {
  encodePngBytes,
  type ManifestSprite,
} from "../../src/preview/production";
import { decodeApng } from "../../tests/support/apng";
import { type Decoded, decodePng, fromBase64 } from "../../tests/support/png";
import { type GroupContext, op, realizeOk } from "../context";
import { BAKED_REVIEW_DIR } from "../review";
import { particlesOf, sceneOf } from "../scene";

type Particles = ReturnType<typeof particlesOf>;

const REF = "productions/particle_reference";
const FPS = 12;

async function ok<T extends { ok: boolean }>(
  ctx: GroupContext,
  name: string,
  req: unknown,
): Promise<Extract<T, { ok: true }>> {
  const r = await op<T>(ctx.page, name, req);
  if (!r.ok) throw new Error(`${name} failed: ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
}

const request = (p: Particles, extra: Record<string, unknown>) => ({
  bundle: p.bundle,
  target: p.bundle.target,
  occurrenceId: "review",
  ...extra,
});

async function contextOf(ctx: GroupContext, p: Particles): Promise<string> {
  if (!p.context || !p.scene) throw new Error("the effect has no context");
  const r = await realizeOk(ctx.page, {
    bundle: p.scene.bundle,
    ...(p.scene.wire ? { authoring: p.scene.wire } : {}),
    target: p.context.target,
  } as RealizeRequest);
  return r.summary.key;
}

interface Baked {
  readonly dir: string;
  readonly manifest: BakedManifest;
  readonly result: BakedProduction;
  readonly frames: readonly (readonly Decoded[])[];
}

async function bake(
  ctx: GroupContext,
  name: string,
  req: Record<string, unknown>,
): Promise<Baked> {
  const dir = join(ctx.artifactDir, `baked-${name}`);
  const made = await ok<ProduceParticlesResult>(ctx, "produceParticles", {
    ...req,
    outputDir: dir,
  });
  const manifest = JSON.parse(
    await readFile(join(dir, "manifest.json"), "utf8"),
  ) as BakedManifest;
  const frames = await Promise.all(
    manifest.sequences.map((s) =>
      Promise.all(
        s.framePaths.map(async (p) => {
          const image = decodePng(new Uint8Array(await readFile(join(dir, p))));
          expect([image.width, image.height]).toEqual([s.width, s.height]);
          return image;
        }),
      ),
    ),
  );
  // every listed frame once, and no other file
  const listed = manifest.sequences.flatMap((s) => s.framePaths);
  expect(new Set(listed).size).toBe(listed.length);
  expect((await readdir(join(dir, "frames"))).length).toBe(listed.length);
  return {
    dir,
    manifest,
    result: made.production as BakedProduction,
    frames,
  };
}

const animationsOf = async (ctx: GroupContext, req: unknown) =>
  (await ok<PreviewParticlesResult>(ctx, "previewParticles", req)).preview
    .animations;

type Pixel = readonly [number, number, number, number];
const CLEAR: Pixel = [0, 0, 0, 0];

/** The pixel of an image placed at `offset` on the common lattice; transparent outside it. */
function lattice(image: Decoded, offset: readonly number[]) {
  return (x: number, y: number): Pixel => {
    const u = x - (offset[0] as number);
    const v = y - (offset[1] as number);
    if (u < 0 || v < 0 || u >= image.width || v >= image.height) return CLEAR;
    const i = (v * image.width + u) * 4;
    const p = image.data.subarray(i, i + 4);
    return p[3] ? (p as unknown as Pixel) : CLEAR;
  };
}

const linear = (byte: number): number => {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const encoded = (v: number): number =>
  Math.round(
    255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055),
  );

/**
 * The bytes a preview may hold where the baked pixel `b` lies over the opaque pixel `o`: the
 * preview composites the unrounded particle color and alpha, each within half a step of the baked
 * ones (any color where the alpha rounded to nothing). Source-over is linear in both, so its
 * extremes are at the corners.
 */
function over(b: Pixel, o: Pixel, channel: number): [number, number] {
  const alpha = [
    Math.max(0, b[3] - 0.5) / 255,
    Math.min(255, b[3] + 0.5) / 255,
  ];
  const c = b[channel] as number;
  const color = b[3]
    ? [linear(Math.max(0, c - 0.5)), linear(Math.min(255, c + 0.5))]
    : [0, 1];
  const below = linear(o[channel] as number);
  const out = alpha.flatMap((a) => color.map((k) => k * a + below * (1 - a)));
  return [encoded(Math.min(...out)), encoded(Math.max(...out))];
}

interface Comparison {
  /** Particle pixels over the context, and context pixels no particle shows on. */
  overContext: number;
  contextOnly: number;
  /** Pixels with no context behind: exactly equal to the preview. */
  free: number;
  partialAlpha: number;
  /** Largest difference from the rounded composite of the two 8-bit images. */
  largestError: number;
}

function compareFrame(
  total: Comparison,
  baked: (x: number, y: number) => Pixel,
  context: (x: number, y: number) => Pixel,
  preview: Decoded,
  offset: readonly number[],
): void {
  const shown = lattice(preview, offset);
  for (let v = 0; v < preview.height; v++)
    for (let u = 0; u < preview.width; u++) {
      const x = (offset[0] as number) + u;
      const y = (offset[1] as number) + v;
      const [b, o, p] = [baked(x, y), context(x, y), shown(x, y)];
      if (b[3] > 0 && b[3] < 255) total.partialAlpha++;
      if (!o[3]) {
        if (String([...p]) !== String([...b]))
          throw new Error(`(${x}, ${y}): preview ${[...p]} != baked ${[...b]}`);
        if (b[3]) total.free++;
        continue;
      }
      if (o[3] !== 255 || p[3] !== 255)
        throw new Error(`(${x}, ${y}): the context is not opaque`);
      if (b[3]) total.overContext++;
      else total.contextOnly++;
      for (let c = 0; c < 3; c++) {
        const [low, high] = over(b, o, c);
        const value = p[c] as number;
        if (value < low || value > high)
          throw new Error(
            `(${x}, ${y}) channel ${c}: preview ${value} outside [${low}, ${high}] of baked ${[...b]} over ${[...o]}`,
          );
        const alpha = b[3] / 255;
        const mid = encoded(
          linear(b[c] as number) * alpha + linear(o[c] as number) * (1 - alpha),
        );
        total.largestError = Math.max(
          total.largestError,
          Math.abs(value - mid),
        );
      }
    }
}

/** No baked pixel may lie outside the preview's canvas. */
function inside(
  baked: BakedManifest["sequences"][number],
  preview: { width: number; height: number; offset: readonly number[] },
  images: readonly Decoded[],
): void {
  for (const image of images)
    for (let i = 3; i < image.data.length; i += 4) {
      if (!image.data[i]) continue;
      const n = (i - 3) / 4;
      const x = baked.offset[0] + (n % image.width);
      const y = baked.offset[1] + Math.floor(n / image.width);
      const u = x - (preview.offset[0] as number);
      const v = y - (preview.offset[1] as number);
      if (u < 0 || v < 0 || u >= preview.width || v >= preview.height)
        throw new Error(`baked pixel (${x}, ${y}) is outside the preview`);
    }
}

const sheet: { label: string; frames: Decoded[] }[] = [];
const evidence: Record<string, unknown>[] = [];

const record = (effect: string, b: Baked, facts: Record<string, unknown>) => {
  evidence.push({
    effect,
    occurrenceId: b.manifest.occurrenceId,
    animation: b.manifest.animation,
    frames: b.result.frames,
    sequences: b.manifest.sequences.map((s) => [
      s.width,
      s.height,
      ...s.offset,
    ]),
    bytesWritten: b.result.bytesWritten,
    elapsedMs: b.result.elapsedMs,
    ...facts,
  });
  sheet.push({
    label: effect,
    frames: [0.15, 0.35, 0.55, 0.75, 0.9].map(
      (at) => b.frames[1]?.[Math.floor(at * b.result.frames)] as Decoded,
    ),
  });
};

async function standalone(ctx: GroupContext): Promise<void> {
  const smoke = particlesOf(`${REF}/smoke.ts#smoke`, "review");
  const req = request(smoke, { animate: { from: 0, to: 5.4, fps: FPS } });
  const b = await bake(ctx, "smoke", req);
  const previews = await animationsOf(ctx, req);
  expect(previews.length).toBe(b.manifest.sequences.length);
  let pixels = 0;
  for (const [i, s] of b.manifest.sequences.entries()) {
    const p = previews[i] as (typeof previews)[number];
    const apng = decodeApng(fromBase64(p.apng as string));
    expect(apng.frames.length).toBe(b.result.frames);
    inside(s, p, b.frames[i] as Decoded[]);
    for (const [k, f] of apng.frames.entries()) {
      const baked = lattice(b.frames[i]?.[k] as Decoded, s.offset);
      expect(b.manifest.frames[k]?.durationSeconds).toBeCloseTo(f.delay, 9);
      for (let v = 0; v < f.image.height; v++)
        for (let u = 0; u < f.image.width; u++) {
          const x = (p.offset[0] as number) + u;
          const y = (p.offset[1] as number) + v;
          const at = (v * f.image.width + u) * 4;
          const expected = f.image.data[at + 3]
            ? [...f.image.data.subarray(at, at + 4)]
            : [...CLEAR];
          const actual = [...baked(x, y)];
          if (String(actual) !== String(expected))
            throw new Error(`smoke ${i}/${k} (${x}, ${y}) differs`);
          if (expected[3]) pixels++;
        }
    }
    expect(b.frames[i]?.at(-1)?.data.every((v) => v === 0)).toBe(true);
  }
  expect(pixels).toBeGreaterThan(1000);
  record("smoke", b, { exactVisiblePixels: pixels });
}

async function occlusion(ctx: GroupContext): Promise<void> {
  const layered = particlesOf(
    "integration/fixtures/particle_occlusion.ts#layered",
    "flat",
  );
  const contextKey = await contextOf(ctx, layered);
  const shown = await bake(
    ctx,
    "layered",
    request(layered, { contextKey, animate: { from: 0, to: 0 } }),
  );
  const s = shown.manifest.sequences[0] as BakedManifest["sequences"][number];
  const at = lattice(shown.frames[0]?.[0] as Decoded, s.offset);
  // over the box only the near particle: the far one is hidden and the green is not drawn
  expect([...at(0, 0)]).toEqual([255, 0, 0, 128]);
  // beside the box both, blended in linear light over nothing
  expect([...at(7, 0)]).toEqual([213, 0, 156, 191]);
  // after the particles die only the box is left, which a baked frame does not show
  const bare = await bake(
    ctx,
    "layered-bare",
    request(layered, { contextKey, animate: { from: 3, to: 3 } }),
  );
  expect([...(bare.frames[0]?.[0]?.data ?? [])]).toEqual([0, 0, 0, 0]);
  expect(bare.manifest.sequences[0]?.width).toBe(1);
}

/** The same effect emitting nothing: its preview is the context alone, frame by frame. */
const silent = (p: Particles) => ({
  ...p.bundle,
  emitters: p.bundle.emitters.map((e) => ({
    ...e,
    rate: { ...e.rate, keys: [[0, 0]] },
    bursts: [],
  })),
});

async function valve(ctx: GroupContext, name: string): Promise<void> {
  const p = particlesOf(`${REF}/valve.ts#${name}`, "closeup");
  const contextKey = await contextOf(ctx, p);
  await op(ctx.page, "setTime", { key: contextKey, time: 2 });
  const state = () => op(ctx.page, "describe", contextKey);
  const before = await state();
  const animate = { from: 0, to: 3.4, fps: FPS };
  const req = request(p, { contextKey, animate });
  const b = await bake(ctx, name, req);
  expect(await state()).toEqual(before);

  expect(b.manifest.context).toEqual({
    kind: "composition",
    id: "workspace/productions/particle_reference/valve.ts#valve_scene",
    animation: null,
    pose: null,
    timeline: { durationSeconds: 3.4, bounded: true },
  });
  expect(b.manifest.frames.map((f) => f.timeSeconds).slice(-2)).toEqual([
    40 / FPS,
    3.4,
  ]);
  expect([b.result.sequences, b.result.frames]).toEqual([4, 42]);

  const previews = await animationsOf(ctx, req);
  const context = await animationsOf(ctx, { ...req, bundle: silent(p) });
  const total: Comparison = {
    overContext: 0,
    contextOnly: 0,
    free: 0,
    partialAlpha: 0,
    largestError: 0,
  };
  for (const [i, s] of b.manifest.sequences.entries()) {
    const preview = previews[i] as (typeof previews)[number];
    const opaque = context[i] as (typeof context)[number];
    const shown = decodeApng(fromBase64(preview.apng as string)).frames;
    const bare = decodeApng(fromBase64(opaque.apng as string)).frames;
    inside(s, preview, b.frames[i] as Decoded[]);
    expect(shown.length).toBe(b.result.frames);
    for (const [k, f] of shown.entries())
      compareFrame(
        total,
        lattice(b.frames[i]?.[k] as Decoded, s.offset),
        lattice(bare[k]?.image as Decoded, opaque.offset),
        f.image,
        preview.offset,
      );
    // the terminal sample is past every lifetime: nothing, although the context is there
    expect(b.frames[i]?.at(-1)?.data.every((v) => v === 0)).toBe(true);
  }
  for (const n of [
    total.overContext,
    total.contextOnly,
    total.free,
    total.partialAlpha,
  ])
    expect(n).toBeGreaterThan(100);

  const again = await bake(ctx, `${name}-again`, req);
  for (const file of [
    "manifest.json",
    ...b.manifest.sequences.flatMap((s) => s.framePaths),
  ])
    expect(
      (await readFile(join(b.dir, file))).equals(
        await readFile(join(again.dir, file)),
      ),
    ).toBe(true);

  // a failure while the context is rendered leaves no package and the context as it was
  const partial = join(ctx.artifactDir, `baked-${name}-partial`);
  await op(ctx.page, "setBudgetsForTest", { image: 200 });
  try {
    const r = await op<ProduceParticlesResult>(ctx.page, "produceParticles", {
      ...req,
      outputDir: partial,
    });
    expect(r.ok === false && r.failure.message).toMatch(
      /No package was published/,
    );
  } finally {
    await op(ctx.page, "setBudgetsForTest", {});
  }
  expect(
    (await readdir(ctx.artifactDir)).includes(`baked-${name}-partial`),
  ).toBe(false);
  expect(await state()).toEqual(before);
  record(name, b, { comparison: total });
}

/**
 * A consumer draws the context from its own physical package. That sprite equals, pixel for pixel
 * on the common lattice, the opaque render that hid the particles.
 */
async function registration(ctx: GroupContext): Promise<void> {
  const p = particlesOf(`${REF}/valve.ts#steam`, "closeup");
  const scene = sceneOf(["integration/fixtures/particle_registration.ts"]);
  const key = (
    await realizeOk(ctx.page, {
      bundle: scene.bundle,
      ...(scene.wire ? { authoring: scene.wire } : {}),
      target: p.context?.target,
    } as RealizeRequest)
  ).summary.key;
  const dir = join(ctx.artifactDir, "baked-registration");
  await ok(ctx, "produce", {
    key,
    profile: "particle_matched",
    outputDir: dir,
  });
  const manifest = JSON.parse(
    await readFile(join(dir, "manifest.json"), "utf8"),
  ) as { sprites: ManifestSprite[] };
  const opaque = await animationsOf(
    ctx,
    request(p, {
      contextKey: key,
      bundle: silent(p),
      animate: { from: 0, to: 3.4, fps: FPS },
      orientations: ["identity"],
    }),
  );
  let compared = 0;
  for (const [direction, image] of opaque.entries()) {
    const frames = decodeApng(fromBase64(image.apng as string)).frames;
    for (const k of [0, 9, 27, frames.length - 1]) {
      const sprites = manifest.sprites.filter(
        (s) => s.frameIndex === k && s.directionIndex === direction,
      );
      expect(sprites.length).toBe(1);
      const sprite = sprites[0] as ManifestSprite;
      const physical = lattice(
        decodePng(
          new Uint8Array(await readFile(join(dir, sprite.colorPath as string))),
        ),
        sprite.offset,
      );
      const preview = lattice(
        frames[k]?.image as Decoded,
        image.offset as readonly number[],
      );
      const [x0, y0] = image.offset as readonly [number, number];
      for (let y = y0; y < y0 + image.height; y++)
        for (let x = x0; x < x0 + image.width; x++) {
          if (String([...physical(x, y)]) !== String([...preview(x, y)]))
            throw new Error(
              `(${x}, ${y}): sprite ${[...physical(x, y)]} != render ${[...preview(x, y)]}`,
            );
          if (preview(x, y)[3]) compared++;
        }
    }
  }
  expect(compared).toBeGreaterThan(1000);
  evidence.push({ effect: "physical registration", identicalPixels: compared });
}

/** Five moments of each reference (second view) over a dark backdrop, for review only. */
async function write(): Promise<void> {
  const cell = 2;
  const sizes = sheet.map((row) => ({
    width: Math.max(...row.frames.map((f) => f.width)),
    height: Math.max(...row.frames.map((f) => f.height)),
  }));
  const width = Math.max(...sizes.map((s) => (s.width + cell) * 5));
  const height = sizes.reduce((n, s) => n + s.height + cell, 0);
  const data = new Uint8ClampedArray(width * height * 4);
  const back = [46, 52, 60];
  for (let i = 0; i < data.length; i += 4) data.set([20, 22, 26, 255], i);
  let top = 0;
  sheet.forEach((row, r) => {
    const size = sizes[r] as { width: number; height: number };
    row.frames.forEach((f, n) => {
      for (let y = 0; y < f.height; y++)
        for (let x = 0; x < f.width; x++) {
          const from = (y * f.width + x) * 4;
          const a = (f.data[from + 3] as number) / 255;
          const to = ((top + y) * width + n * (size.width + cell) + x) * 4;
          for (let c = 0; c < 3; c++)
            data[to + c] = Math.round(
              (f.data[from + c] as number) * a + (back[c] as number) * (1 - a),
            );
        }
    });
    top += size.height + cell;
  });
  await rm(BAKED_REVIEW_DIR, { recursive: true, force: true });
  await mkdir(BAKED_REVIEW_DIR, { recursive: true });
  await writeFile(
    join(BAKED_REVIEW_DIR, "contact_sheet.png"),
    encodePngBytes(width, height, data, (raw) => deflateSync(raw)),
  );
  await writeFile(
    join(BAKED_REVIEW_DIR, "evidence.json"),
    `${JSON.stringify(
      {
        command: "bun run test:integration:blockbench particles",
        rows: sheet.map((r) => r.label),
        effects: evidence,
      },
      null,
      1,
    )}\n`,
  );
}

export async function bakedParticles(ctx: GroupContext): Promise<void> {
  sheet.length = 0;
  evidence.length = 0;
  await ctx.scenario("particles", "baked-standalone", () => standalone(ctx));
  await ctx.scenario("particles", "baked-occlusion", () => occlusion(ctx));
  for (const name of ["steam", "steamAttached"])
    await ctx.scenario("particles", `baked-${name}`, () => valve(ctx, name));
  await ctx.scenario("particles", "baked-registration", () =>
    registration(ctx),
  );
  // the tracked references are replaced only by a complete run
  if (sheet.length === 3 && evidence.length === 4) await write();
}
