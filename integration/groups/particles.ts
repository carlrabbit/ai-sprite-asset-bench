/**
 * particles: the native particle operations in the real editor. Standalone resources and effects
 * create no project; opaque context occlusion and anchor frames are checked against analytic
 * values read back from the written bytes; then each reference effect is previewed and produced,
 * and its APNG, a contact sheet and a numerical summary are written for review.
 */
import { expect } from "bun:test";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import type { ParticleManifest } from "../../src/particles/package";
import type { RealizeRequest } from "../../src/plugin/operations";
import type {
  EvaluateParticlesResult,
  ParticleImage,
  PreviewParticlesResult,
  ProduceParticlesResult,
  ResourceProduction,
} from "../../src/plugin/particles";
import { encodePngBytes } from "../../src/preview/production";
import { composeSheet, type SheetView } from "../../src/preview/sheet";
import { decodeApng } from "../../tests/support/apng";
import { decodePng, fromBase64, pixelAt } from "../../tests/support/png";
import { type GroupContext, op, realizeOk } from "../context";
import { PARTICLE_REVIEW_DIR } from "../review";
import { particlesOf } from "../scene";
import { bakedParticles } from "./particles-baked";

type Particles = ReturnType<typeof particlesOf>;

const SAMPLE = "integration/fixtures/particle_sample.ts";
const OCCLUSION = "integration/fixtures/particle_occlusion.ts";
const REF = "productions/particle_reference";

const request = (p: Particles, extra: Record<string, unknown> = {}) => ({
  bundle: p.bundle,
  target: p.bundle.target,
  ...extra,
});

type Ok<T> = Extract<T, { ok: true }>;
async function okOp<T extends { ok: boolean }>(
  ctx: GroupContext,
  name: string,
  req: unknown,
): Promise<Ok<T>> {
  const r = await op<T>(ctx.page, name, req);
  if (!r.ok)
    throw new Error(
      `${name} failed: ${JSON.stringify((r as never as { failure: unknown }).failure)}`,
    );
  return r as Ok<T>;
}
const preview = (ctx: GroupContext, req: unknown) =>
  okOp<PreviewParticlesResult>(ctx, "previewParticles", req).then(
    (r) => r.preview,
  );
const evaluate = (ctx: GroupContext, req: unknown) =>
  okOp<EvaluateParticlesResult>(ctx, "evaluateParticles", req).then(
    (r) => r.evaluation,
  );
const produce = (ctx: GroupContext, req: unknown) =>
  okOp<ProduceParticlesResult>(ctx, "produceParticles", req).then(
    (r) => r.production as ResourceProduction,
  );
const refused = async (ctx: GroupContext, name: string, req: unknown) => {
  const r = await op<{
    ok: boolean;
    failure?: { code: string; message: string };
  }>(ctx.page, name, req);
  expect(r.ok).toBe(false);
  return r.failure as { code: string; message: string };
};

/** Realize the physical context of an effect through the existing pipeline. */
async function realizeContext(
  ctx: GroupContext,
  p: Particles,
): Promise<string> {
  if (!p.context || !p.scene) throw new Error("the effect has no context");
  const r = await realizeOk(ctx.page, {
    bundle: p.scene.bundle,
    ...(p.scene.wire ? { authoring: p.scene.wire } : {}),
    target: p.context.target,
  } as RealizeRequest);
  return r.summary.key;
}

const openProjects = (ctx: GroupContext) =>
  ctx.page.evaluate(() => ModelProject.all.length);
const png = (text: string) => decodePng(fromBase64(text));
const at = (image: ParticleImage, x: number, y: number) =>
  [x - image.offset[0], y - image.offset[1]] as const;
const near = (actual: readonly number[], expected: readonly number[]) => {
  expected.forEach((v, i) => {
    if (Math.abs((actual[i] as number) - v) > 1)
      throw new Error(`pixel ${actual.join(",")} != ${expected.join(",")}`);
  });
};

async function standalone(ctx: GroupContext): Promise<void> {
  const pair = particlesOf(`${SAMPLE}#pair`, "flat");
  expect(pair.context).toBeNull();
  const owned = await op<string[]>(ctx.page, "ownedKeys");

  const counts = await evaluate(ctx, request(pair, { times: [0.25, 0.75, 2] }));
  expect(counts.samples.map((s) => s.particles.length)).toEqual([4, 6, 0]);

  const still = await preview(ctx, request(pair, { time: 0.25 }));
  expect(still.samples).toEqual([{ time: 0.25, particles: 4 }]);
  const empty = await preview(ctx, request(pair, { time: 2 }));
  expect([empty.views[0]?.width, empty.views[0]?.height]).toEqual([1, 1]);
  const moving = await preview(
    ctx,
    request(pair, { animate: { from: 0, to: 2, fps: 12 } }),
  );
  const apng = decodeApng(fromBase64(moving.animations[0]?.apng as string));
  expect(apng.frames.length).toBe(25);
  expect(apng.plays).toBe(1);
  expect(apng.frames.at(-1)?.image.data.every((v) => v === 0)).toBe(true);

  const dir = join(ctx.artifactDir, "particles-pair");
  const made = await produce(ctx, request(pair, { outputDir: dir }));
  expect(made.resources).toBe(2);
  const manifest = JSON.parse(
    await readFile(join(dir, "manifest.json"), "utf8"),
  ) as ParticleManifest;
  expect((await readdir(join(dir, "color"))).length).toBe(2);
  expect(manifest.effectDataPath).toBe("effect.json");
  const effect = await readFile(join(dir, "effect.json"), "utf8");
  expect(effect + JSON.stringify(manifest)).not.toContain("depth");
  const sizes = manifest.resources
    .map((r) => [r.width, r.height, ...r.offset])
    .sort((a, b) => (b[0] as number) - (a[0] as number));
  expect(sizes).toEqual([
    [10, 10, -5, -5],
    [6, 6, -3, -3],
  ]);
  for (const r of manifest.resources) {
    const image = decodePng(
      new Uint8Array(await readFile(join(dir, r.colorPath))),
    );
    near(pixelAt(image, r.width >> 1, r.height >> 1), [255, 255, 255, 166]);
  }

  // a single static visual: its own package without effect data
  const smoke = particlesOf(`${REF}/smoke.ts#smoke`, "review");
  const visual = {
    ...pair.bundle,
    target: {
      kind: "particle_visual" as const,
      variantId: smoke.bundle.visuals[0]?.variantId as string,
    },
    visuals: smoke.bundle.visuals,
    emitters: [],
    effects: [],
  };
  const solo = join(ctx.artifactDir, "particles-visual");
  const one = await produce(ctx, {
    bundle: visual,
    target: visual.target,
    outputDir: solo,
  });
  expect([one.resources, one.effectData]).toEqual([1, false]);
  const shown = await preview(ctx, { bundle: visual, target: visual.target });
  expect(shown.views.length).toBe(1);

  // refusals: nothing replaced, nothing partial, nothing realized
  const occupied = await refused(
    ctx,
    "produceParticles",
    request(pair, { outputDir: dir }),
  );
  expect(occupied.code).toBe("production.output-exists");
  const stray = await refused(
    ctx,
    "previewParticles",
    request(pair, { contextKey: "nothing" }),
  );
  expect(stray.code).toBe("particle.unexpected-context");
  const partial = join(ctx.artifactDir, "particles-partial");
  // room for the 6 x 6 image but not for the 10 x 10 one
  await op(ctx.page, "setBudgetsForTest", { image: 200 });
  try {
    const f = await refused(
      ctx,
      "produceParticles",
      request(pair, { outputDir: partial }),
    );
    expect(f.code).toBe("particle.image-too-large");
  } finally {
    await op(ctx.page, "setBudgetsForTest", {});
  }
  expect((await readdir(ctx.artifactDir)).includes("particles-partial")).toBe(
    false,
  );

  expect(await op<string[]>(ctx.page, "ownedKeys")).toEqual(owned);
  expect(await openProjects(ctx)).toBe(0);
}

async function occlusion(ctx: GroupContext): Promise<void> {
  const layered = particlesOf(`${OCCLUSION}#layered`, "flat");
  const missing = await refused(ctx, "previewParticles", request(layered));
  expect(missing.code).toBe("particle.context-required");
  const contextKey = await realizeContext(ctx, layered);

  const shown = await preview(ctx, request(layered, { contextKey, time: 0 }));
  const view = shown.views[0] as NonNullable<(typeof shown.views)[number]>;
  const image = png(view.png as string);
  // over the box only the near particle remains; beside it both
  near(pixelAt(image, ...at(view, 0, 0)), [188, 188, 0, 255]);
  near(pixelAt(image, ...at(view, 7, 0)), [213, 0, 156, 191]);
  // without particles the native bytes are unchanged
  const bare = await preview(ctx, request(layered, { contextKey, time: 3 }));
  const behind = bare.views[0] as NonNullable<(typeof bare.views)[number]>;
  expect([behind.width, behind.height]).toEqual([10, 10]);
  expect(pixelAt(png(behind.png as string), ...at(behind, 0, 0))).toEqual([
    0, 255, 0, 255,
  ]);
}

const PIVOT = [0, 0.72, 0] as const;
const nozzle = (yaw: number) => [
  PIVOT[0] + Math.sin((yaw * Math.PI) / 180) * 0.26,
  PIVOT[1],
  PIVOT[2] + Math.cos((yaw * Math.PI) / 180) * 0.26,
];

async function anchor(ctx: GroupContext): Promise<void> {
  const held = particlesOf(`${REF}/valve.ts#steamAttached`, "closeup");
  const free = particlesOf(`${REF}/valve.ts#steam`, "closeup");
  const contextKey = await realizeContext(ctx, held);
  await op(ctx.page, "setTime", { key: contextKey, time: 2 });
  const state = () => op(ctx.page, "describe", contextKey);
  const before = await state();

  const attached = await evaluate(
    ctx,
    request(held, { contextKey, times: [1.5, 0.75] }),
  );
  const frame = (t: number) =>
    attached.frames.find((f) => f.time === t)?.position as number[];
  for (const [t, yaw] of [
    [0.75, 55],
    [1.5, 0],
  ] as const)
    nozzle(yaw).forEach((v, i) => {
      expect(frame(t)[i]).toBeCloseTo(v, 4);
    });

  // independent particles ask for the frame at their birth, not at the query time
  const independent = await evaluate(
    ctx,
    request(free, { contextKey, times: [1.5] }),
  );
  expect(independent.frames.length).toBeGreaterThan(1);
  for (const f of independent.frames) {
    const born = independent.samples[0]?.particles.some(
      (p) => Math.abs(p.birth - f.time) < 1e-9,
    );
    expect(born).toBe(true);
  }
  // past the clip the last pose holds
  await evaluate(ctx, request(held, { contextKey, times: [3.2] }));
  expect(await state()).toEqual(before);

  // a failure while the context is sampled puts its previous time back as well
  await op(ctx.page, "setBudgetsForTest", { image: 200 });
  try {
    await refused(ctx, "previewParticles", request(free, { contextKey }));
  } finally {
    await op(ctx.page, "setBudgetsForTest", {});
  }
  expect(await state()).toEqual(before);

  const wrong = await refused(
    ctx,
    "evaluateParticles",
    request(free, { contextKey: "no-such-project", times: [1] }),
  );
  expect(wrong.code).toBe("particle.unknown-context");
  const lost = structuredClone(free.bundle) as unknown as {
    effects: { emitters: { attachment: { anchor: string } }[] }[];
  };
  const first = lost.effects[0]?.emitters[0];
  if (first) first.attachment.anchor = "absent";
  const unknown = await refused(ctx, "produceParticles", {
    bundle: lost,
    target: free.bundle.target,
    contextKey,
    outputDir: join(ctx.artifactDir, "particles-lost"),
  });
  expect(unknown.code).toBe("particle.unknown-anchor");

  const fire = particlesOf(`${REF}/campfire.ts#campfire`, "review");
  const other = await realizeContext(ctx, fire);
  const mismatch = await refused(
    ctx,
    "previewParticles",
    request(free, { contextKey: other }),
  );
  expect(mismatch.code).toBe("particle.context-mismatch");
  expect(await state()).toEqual(before);
}

interface Reference {
  readonly name: string;
  readonly source: string;
  readonly profile: string;
  readonly to: number;
  /** A moment of interest for the contact sheet. */
  readonly still: number;
}

const REFERENCES: readonly Reference[] = [
  {
    name: "smoke",
    source: "smoke.ts#smoke",
    profile: "review",
    to: 5.4,
    still: 2.5,
  },
  {
    name: "campfire",
    source: "campfire.ts#campfire",
    profile: "review",
    to: 3.2,
    still: 1.6,
  },
  {
    name: "splash",
    source: "splash.ts#splash",
    profile: "review",
    to: 1,
    still: 0.25,
  },
  {
    name: "steam_valve",
    source: "valve.ts#steam",
    profile: "closeup",
    to: 3.4,
    still: 1.9,
  },
];

const sheetViews: SheetView[] = [];
const evidence: Record<string, unknown>[] = [];

/** The frame over a dark backdrop, for the contact sheet only (sprites keep their alpha). */
function flatten(text: string) {
  const image = png(text);
  const data = new Uint8ClampedArray(image.data.length);
  const back = [46, 52, 60];
  for (let i = 0; i < data.length; i += 4) {
    const a = (image.data[i + 3] as number) / 255;
    for (let c = 0; c < 3; c++)
      data[i + c] = Math.round(
        (image.data[i + c] as number) * a + (back[c] as number) * (1 - a),
      );
    data[i + 3] = 255;
  }
  return { width: image.width, height: image.height, data };
}

async function reference(ctx: GroupContext, r: Reference): Promise<void> {
  const p = particlesOf(`${REF}/${r.source}`, r.profile);
  const contextKey = p.context ? await realizeContext(ctx, p) : undefined;
  const extra = contextKey === undefined ? {} : { contextKey };
  const common = request(p, { ...extra, occurrenceId: "review" });

  const moving = await preview(ctx, {
    ...common,
    animate: { from: 0, to: r.to, fps: 12 },
    views: ["oblique"],
    orientations: ["identity"],
  });
  const animation = moving.animations[0] as NonNullable<
    (typeof moving.animations)[number]
  >;
  const bytes = fromBase64(animation.apng as string);
  const decoded = decodeApng(bytes);
  expect(decoded.frames.length).toBe(animation.frames);
  await writeFile(join(PARTICLE_REVIEW_DIR, `${r.name}.apng`), bytes);

  const still = await preview(ctx, {
    ...common,
    time: r.still,
    orientations: ["identity"],
  });
  for (const v of still.views)
    sheetViews.push({
      label: `${r.name} ${v.view} ${r.still}s`,
      image: flatten(v.png as string),
      offset: v.offset,
    });

  const dir = join(ctx.artifactDir, `particles-${r.name}`);
  const made = await produce(ctx, { ...common, outputDir: dir });
  const sampled = await evaluate(ctx, {
    ...common,
    times: [0, r.still, r.to],
  });
  const counts = moving.samples.map((s) => s.particles);
  expect(Math.max(...counts)).toBeGreaterThan(4);
  evidence.push({
    effect: r.name,
    source: `${REF}/${r.source}`,
    seed: p.bundle.effects[0]?.seed,
    horizonSeconds: sampled.horizon,
    apng: {
      file: `${r.name}.apng`,
      view: "oblique",
      from: 0,
      to: r.to,
      fps: 12,
      frames: animation.frames,
      width: animation.width,
      height: animation.height,
      offset: animation.offset,
      bytes: bytes.length,
    },
    particlesPerFrame: counts,
    stillSeconds: r.still,
    sampleAtStill: sampled.samples[1]?.particles.slice(0, 5).map((x) => ({
      emitter: x.emitter,
      birth: x.birth,
      age: x.age,
      center: x.center,
      size: x.size,
      color: x.colorSrgb,
      opacity: x.opacity,
    })),
    package: { resources: made.resources, bytes: made.bytesWritten },
    elapsedMs: {
      animation: moving.elapsedMs,
      still: still.elapsedMs,
      production: made.elapsedMs,
    },
  });
}

async function sheet(): Promise<void> {
  // one row per effect: front and oblique
  const rows = REFERENCES.map((_, i) => sheetViews.slice(i * 2, i * 2 + 2));
  const images = rows.map(
    (views) => composeSheet(views, { sheetScale: 2, columns: 2 }).image,
  );
  const width = Math.max(...images.map((i) => i.width));
  const height = images.reduce((n, i) => n + i.height, 0);
  const data = new Uint8ClampedArray(width * height * 4);
  let y = 0;
  for (const image of images) {
    for (let row = 0; row < image.height; row++)
      data.set(
        image.data.subarray(row * image.width * 4, (row + 1) * image.width * 4),
        (y + row) * width * 4,
      );
    y += image.height;
  }
  await writeFile(
    join(PARTICLE_REVIEW_DIR, "contact_sheet.png"),
    encodePngBytes(width, height, data, (raw) => deflateSync(raw)),
  );
  await writeFile(
    join(PARTICLE_REVIEW_DIR, "evidence.json"),
    `${JSON.stringify(
      {
        command: "bun run test:integration:blockbench particles",
        files: [
          ...REFERENCES.map((r) => `${r.name}.apng`),
          "contact_sheet.png",
        ],
        effects: evidence,
      },
      null,
      1,
    )}\n`,
  );
}

export async function particles(ctx: GroupContext): Promise<void> {
  await ctx.scenario("particles", "standalone", () => standalone(ctx));
  await ctx.scenario("particles", "occlusion", () => occlusion(ctx));
  await ctx.scenario("particles", "anchor", () => anchor(ctx));
  // only this group's own review output is replaced
  await rm(PARTICLE_REVIEW_DIR, { recursive: true, force: true });
  await mkdir(PARTICLE_REVIEW_DIR, { recursive: true });
  sheetViews.length = 0;
  evidence.length = 0;
  for (const r of REFERENCES)
    await ctx.scenario("particles", r.name, () => reference(ctx, r));
  if (evidence.length === REFERENCES.length) await sheet();
  await bakedParticles(ctx);
}
