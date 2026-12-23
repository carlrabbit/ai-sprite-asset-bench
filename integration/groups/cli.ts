/**
 * cli: the command line's route into the real editor. The file handoff (the CLI's own channel and
 * operation functions) is compared with the direct operations on the suite's editor and its control
 * calls are observed; separate CLI processes then run produce, preview, evaluate and batch, each
 * against an editor of its own.
 */
import { expect } from "bun:test";
import { readdirSync } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { type Caller, HandoffError, localChannel } from "../../src/cli/channel";
import {
  previewOperation,
  produceOperation,
  realizeOperation,
} from "../../src/cli/operations";
import { TMP_ROOT } from "../../src/host/host";
import { createEvaluator } from "../../src/particles/evaluate";
import type {
  EvaluateResult,
  PreviewResult,
  RealizeRequest,
} from "../../src/plugin/operations";
import type { PreviewParticlesResult } from "../../src/plugin/particles";
import { exampleModules } from "../../tests/fixtures/realization/example";
import { decodeApng } from "../../tests/support/apng";
import { decodePng, fromBase64, must, pixelAt } from "../../tests/support/png";
import { type GroupContext, op, realizeOk } from "../context";
import { particlesOf } from "../scene";
import { asset, openSession, sourceBundle } from "../session";
import { seedWorkspace } from "../workspace";

const ASSET = { kind: "asset", id: "workspace/preview.ts#shape" } as const;
const BAD = `import { fill, geometry } from "ai-sprite-asset-bench/author";
export const g = geometry({
  key: "g",
  size: [1, 1, 1],
  cellCm: 10,
  operations: [fill("bad.ts#missing")],
});
`;

/** Every file below a directory, as sorted relative paths. */
const tree = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    .sort();

async function expectSameTree(a: string, b: string): Promise<number> {
  const files = await tree(a);
  expect(await tree(b)).toEqual(files);
  for (const f of files)
    expect({
      f,
      same: (await readFile(join(a, f))).equals(await readFile(join(b, f))),
    }).toEqual({ f, same: true });
  return files.length;
}

const REF = "productions/particle_reference";
const SMOKE = [
  "--source",
  `${REF}/smoke.ts`,
  "--effect",
  "smoke",
  "--profile",
  "review",
];
const VALVE = ["--source", `${REF}/valve.ts`, "--profile", "closeup"];
const SAMPLE = [
  "--source",
  "integration/fixtures/particle_sample.ts",
  "--profile",
  "flat",
];

function expectSameData(actual: unknown, expected: unknown, at = "$"): void {
  if (typeof expected === "number") {
    const off = Math.abs((actual as number) - expected);
    if (!(off <= 1e-12 * Math.max(1, Math.abs(expected))))
      throw new Error(`${at}: ${actual} != ${expected}`);
  } else if (typeof expected === "object" && expected !== null) {
    const keys = Object.keys(expected);
    expect(Object.keys(actual as object), at).toEqual(keys);
    for (const k of keys)
      expectSameData(
        (actual as Record<string, unknown>)[k],
        (expected as Record<string, unknown>)[k],
        `${at}.${k}`,
      );
  } else expect(actual, at).toEqual(expected);
}

/** Particle targets through separate CLI processes, on the tracked sources. */
async function particleProcesses(
  ctx: GroupContext,
  out: string,
): Promise<void> {
  const ok = async (...argv: string[]) => {
    const r = await asset(argv);
    if (r.code !== 0)
      throw new Error(`asset ${argv.join(" ")}: ${JSON.stringify(r.json)}`);
    return r.json;
  };

  await ctx.scenario("cli", "particles: host-free selection", async () => {
    const resolved = await ok("resolve", ...SMOKE);
    expect(resolved.target.kind).toBe("particle_effect");
    expect((await ok("describe", "particle_visual.voxel")).record.kind).toBe(
      "particle_visual",
    );
    expect(
      (await ok("discover", "--kind", "particle_emitter")).count,
    ).toBeGreaterThan(0);
    const unknown = await asset(["resolve", ...SAMPLE, "--effect", "absent"]);
    expect([unknown.code, unknown.json.error.code]).toEqual([
      1,
      "source.unknown-export",
    ]);
  });

  await ctx.scenario(
    "cli",
    "particles: evaluate equals the pure evaluator",
    async () => {
      const times = [0, 0.5, 2.5, 1, 0.5, 0];
      const { evaluation } = await ok(
        "evaluate",
        ...SMOKE,
        "--times",
        times.join(","),
      );
      const { bundle } = particlesOf(`${REF}/smoke.ts#smoke`, "review");
      const pure = createEvaluator(bundle, bundle.target.variantId);
      // the editor's engine and Bun may round trigonometry differently in the last place:
      // identities and structure must be exact, numbers equal to 1e-12
      expectSameData(
        evaluation.samples,
        JSON.parse(
          JSON.stringify(
            times.map((time) => ({
              time,
              particles: pure.at(time, "default"),
            })),
          ),
        ),
      );
      expect(evaluation.samples[2].particles.length).toBeGreaterThan(4);
      expect(evaluation.samples[4]).toEqual(evaluation.samples[1]);

      // attachment frames of the native context: the nozzle of the turning valve
      const held = (
        await ok(
          "evaluate",
          ...VALVE,
          "--effect",
          "steamAttached",
          "--times",
          "1.5,0.75",
        )
      ).evaluation;
      for (const [t, yaw] of [
        [0.75, 55],
        [1.5, 0],
      ] as const) {
        const frame = held.frames.find((f: { time: number }) => f.time === t);
        const a = (yaw * Math.PI) / 180;
        [Math.sin(a) * 0.26, 0.72, Math.cos(a) * 0.26].forEach((v, i) => {
          expect(frame.position[i]).toBeCloseTo(v, 4);
        });
      }
    },
  );

  await ctx.scenario(
    "cli",
    "particles: previews equal the direct native ones",
    async () => {
      const effect = particlesOf(`${REF}/valve.ts#steam`, "closeup");
      if (!effect.context || !effect.scene) throw new Error("no context");
      const realized = await realizeOk(ctx.page, {
        bundle: effect.scene.bundle,
        ...(effect.scene.wire ? { authoring: effect.scene.wire } : {}),
        target: effect.context.target,
      } as RealizeRequest);
      const request = {
        bundle: effect.bundle,
        target: effect.bundle.target,
        contextKey: realized.summary.key,
      };
      const native = async (more: object) => {
        const r = await op<PreviewParticlesResult>(
          ctx.page,
          "previewParticles",
          {
            ...request,
            ...more,
          },
        );
        if (!r.ok) throw new Error(JSON.stringify(r.failure));
        return r.preview;
      };

      const apng = join(out, "steam", "steam.apng");
      const animated = await ok(
        "preview",
        ...VALVE,
        "--effect",
        "steam",
        "--animate",
        "--from",
        "0",
        "--to",
        "3.4",
        "--fps",
        "12",
        "--views",
        "oblique",
        "--orientations",
        "identity",
        "--out",
        apng,
      );
      const direct = (
        await native({
          animate: { from: 0, to: 3.4, fps: 12 },
          views: ["oblique"],
          orientations: ["identity"],
        })
      ).animations[0];
      const [made] = animated.animations;
      const bytes = await readFile(made.file);
      expect(made.file).toBe(apng.replace(".apng", ".identity.oblique.apng"));
      expect(bytes.equals(fromBase64(direct?.apng as string))).toBe(true);
      const decoded = decodeApng(bytes);
      expect(decoded.frames.length).toBe(direct?.frames as number);
      expect([made.width, made.height, ...made.offset]).toEqual([
        direct?.width,
        direct?.height,
        ...(direct?.offset ?? []),
      ]);

      const stills = await ok(
        "preview",
        ...VALVE,
        "--effect",
        "steam",
        "--time",
        "1.9",
        "--out",
        join(out, "stills", "s.png"),
      );
      const all = (await native({ time: 1.9 })).views;
      expect(
        stills.files.map(
          (f: { orientation: string; view: string }) =>
            `${f.orientation}.${f.view}`,
        ),
      ).toEqual(all.map((v) => `${v.orientation}.${v.view}`));
      expect(all.length).toBe(4);
      for (const [i, f] of stills.files.entries())
        expect(
          (await readFile(f.file)).equals(fromBase64(all[i]?.png as string)),
        ).toBe(true);
    },
  );

  await ctx.scenario(
    "cli",
    "particles: mixed batch on one editor",
    async () => {
      const dir = join(out, "mixed");
      await mkdir(dir, { recursive: true });
      const jobs = join(dir, "jobs.json");
      const visual = [...SAMPLE, "--particle", "gray"];
      await writeFile(
        jobs,
        JSON.stringify({
          jobs: [
            {
              id: "window",
              args: [
                "--use",
                "model.window.frame",
                "--param",
                "width_cm=240",
                "--out",
                join(dir, "window"),
              ],
            },
            { id: "visual", args: [...visual, "--out", join(dir, "visual")] },
            {
              id: "pair",
              args: [...SAMPLE, "--effect", "pair", "--out", join(dir, "pair")],
            },
            {
              id: "steam",
              args: [
                ...VALVE,
                "--effect",
                "steam",
                "--out",
                join(dir, "steam"),
              ],
            },
          ],
        }),
      );
      // every editor of a run has a profile of its own: watch how many appear
      const profiles = new Set<string>();
      const known = new Set(await readdir(TMP_ROOT));
      const watch = setInterval(() => {
        for (const n of readdirSync(TMP_ROOT))
          if (n.startsWith("run-") && !known.has(n)) profiles.add(n);
      }, 100);
      let report: Awaited<ReturnType<typeof asset>>;
      try {
        report = await asset(["batch", "--file", jobs]);
      } finally {
        clearInterval(watch);
      }
      expect(report.json.ok).toBe(true);
      expect(profiles.size).toBe(1);

      // the physical package is the one a single produce writes
      await expectSameTree(join(out, "window"), join(dir, "window"));
      const read = async (name: string, file = "manifest.json") =>
        JSON.parse(await readFile(join(dir, name, file), "utf8"));
      expect((await read("window")).schemaVersion).toBe(3);
      for (const name of ["visual", "pair", "steam"]) {
        const manifest = await read(name);
        expect(manifest.schemaVersion).toBe(1);
        expect(JSON.stringify(manifest)).not.toMatch(/depth|bounds|cli:/);
        for (const r of manifest.resources)
          expect(r.colorPath).toStartWith("color/");
      }
      expect(await tree(join(dir, "visual"))).toEqual(
        ["color/0000-0000-0000.png", "manifest.json"].map((f) =>
          join(...f.split("/")),
        ),
      );
      const pair = await read("pair");
      expect(
        pair.resources.map((r: { width: number }) => r.width).sort(),
      ).toEqual([10, 6]);
      for (const r of pair.resources) {
        const image = decodePng(await readFile(join(dir, "pair", r.colorPath)));
        expect(pixelAt(image, r.width >> 1, r.height >> 1)[3]).toBe(166);
      }
      const data = await read("steam", "effect.json");
      expect(JSON.stringify(data)).toContain('"anchor":"nozzle"');
      expect(JSON.stringify(data)).not.toMatch(/depth|cli:/);
      const counts = (
        await ok(
          "evaluate",
          ...SAMPLE,
          "--effect",
          "pair",
          "--times",
          "0.25,0.75,2",
        )
      ).evaluation;
      expect(
        counts.samples.map((s: { particles: unknown[] }) => s.particles.length),
      ).toEqual([4, 6, 0]);

      const manifest = await readFile(join(dir, "pair", "manifest.json"));
      const refused = await asset([
        "produce",
        ...SAMPLE,
        "--effect",
        "pair",
        "--out",
        join(dir, "pair"),
      ]);
      expect([refused.code, refused.json.error.code]).toEqual([
        1,
        "output.exists",
      ]);
      expect(
        (await readFile(join(dir, "pair", "manifest.json"))).equals(manifest),
      ).toBe(true);
    },
  );
}

export async function cli(ctx: GroupContext): Promise<void> {
  // spaces and non-ASCII on the way of every file the plugin touches
  const root = join(ctx.artifactDir, "cli work späce 資産");
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  const workspace = join(root, "sources");
  await seedWorkspace(workspace, "preview.ts", "preview");
  await writeFile(join(workspace, "bad.ts"), BAD);
  const source = () => sourceBundle(workspace, ["preview.ts"]);

  await ctx.scenario(
    "cli",
    "file handoff equals the direct operations; control calls carry no asset data",
    async () => {
      const calls: { sent: number; returned: number }[] = [];
      const exchange = join(ctx.exchangeDir, "observed späce 資産");
      await mkdir(exchange, { recursive: true });
      const observed = localChannel(
        {
          evaluate: async (fn, arg) => {
            const result = await ctx.page.evaluate(fn as never, arg);
            calls.push({
              sent: JSON.stringify(arg).length,
              returned: JSON.stringify(result).length,
            });
            return result as never;
          },
        },
        exchange,
      );
      const sizes: Record<string, number> = {};
      const measured: Caller = {
        async call(operation, args, options) {
          const reply = await observed.call(operation, args, options);
          sizes[`${operation} request`] = JSON.stringify(args).length;
          sizes[`${operation} result`] = JSON.stringify(reply.value).length;
          return reply;
        },
      };
      // a large declaration travels in the request file: the same points, many times over
      const bundle = JSON.parse(JSON.stringify(source()));
      const geometry = bundle.declarations.find(
        (d: { kind: string }) => d.kind === "geometry",
      );
      const points = geometry.operations;
      geometry.operations = Array.from(
        { length: 40_000 },
        (_, i) => points[i % points.length],
      );
      await realizeOperation(measured, { bundle, target: ASSET, key: "k" });

      const request = {
        mode: "orientation",
        pixelsPerUnit: 8,
        sheet: true,
      } as const;
      const direct = (
        await op<Extract<PreviewResult, { ok: true }>>(ctx.page, "preview", {
          key: "k",
          ...request,
        })
      ).preview;
      const out = join(root, "preview out", "sheet.png");
      const written = await previewOperation(
        measured,
        "k",
        { animated: false, args: request },
        { cwd: root, out, overwrite: false },
      );
      expect(written.files).toHaveLength(5);
      expect(
        (await readFile(out)).equals(fromBase64(must(must(direct.sheet).png))),
      ).toBe(true);
      for (const v of direct.views) {
        const file = out.replace(/\.png$/, `.${v.name}.png`);
        expect((await readFile(file)).equals(fromBase64(v.png as string))).toBe(
          true,
        );
      }

      const packageDir = join(root, "handoff package");
      await produceOperation(measured, "k", "flat", packageDir);
      const directDir = join(root, "direct package");
      expect(
        (
          await op<{ ok: boolean }>(ctx.page, "produce", {
            key: "k",
            profile: "flat",
            outputDir: directDir,
          })
        ).ok,
      ).toBe(true);
      expect(await expectSameTree(packageDir, directDir)).toBeGreaterThan(1);
      await op(ctx.page, "release", "k");

      // large numerical results: many nonmonotonic repeated times of an animated composition
      const docs = join(root, "motion sources");
      await mkdir(docs, { recursive: true });
      for (const [name, code] of Object.entries(exampleModules()))
        await writeFile(join(docs, name), code);
      await openSession(ctx).run(
        "realize",
        "--workspace",
        docs,
        "--source",
        join(docs, "scene.ts"),
        "--composition",
        "green_reach",
        "--key",
        "motion",
      );
      // every time twice, out of order; native sampling costs tens of milliseconds each
      const times = Array.from({ length: 400 }, (_, i) =>
        Number((((i * 7) % 200) * (0.8 / 199)).toFixed(6)),
      );
      const evaluate = {
        key: "motion",
        times,
        events: { from: 0, to: 0.8 },
        inspect: { joints: "all" },
      } as const;
      const reply = await measured.call("evaluate", evaluate);
      const viaFiles = reply.value as Extract<EvaluateResult, { ok: true }>;
      const native = await op<EvaluateResult>(ctx.page, "evaluate", evaluate);
      expect(viaFiles).toEqual(JSON.parse(JSON.stringify(native)));
      expect(viaFiles.samples.map((s: { time: number }) => s.time)).toEqual(
        times,
      );
      await reply.dispose();
      await (await measured.call("release", { key: "motion" })).dispose();

      // what CDP carried does not grow with requests, images or samples
      const longest = (k: "sent" | "returned") =>
        Math.max(...calls.map((c) => c[k]));
      expect(longest("sent")).toBeLessThan(exchange.length * 2 + 200);
      expect(longest("returned")).toBeLessThan(100);
      expect(sizes["evaluate result"]).toBeGreaterThan(1_000_000);
      expect(sizes["realize request"]).toBeGreaterThan(2_000_000);
      console.log(
        `cli: ${calls.length} control calls, largest argument ${longest("sent")} and return ${longest("returned")} characters; data ${JSON.stringify(sizes)}`,
      );
      // consumed call directories are removed
      expect(await readdir(exchange)).toEqual([]);
    },
  );

  await ctx.scenario(
    "cli",
    "refusals: ungranted directory or parent, bad request, source diagnostics, reuse of a directory",
    async () => {
      const session = openSession(ctx);
      const outside = join(dirname(ctx.artifactDir), "cli-ungranted");
      await mkdir(outside, { recursive: true });
      try {
        const refused = await localChannel(ctx.page, outside)
          .call("release", { key: "none" })
          .then(
            () => undefined,
            (e: HandoffError) => e,
          );
        expect(refused).toBeInstanceOf(HandoffError);
        expect(refused?.code).toBe("operation.incomplete");
        expect(refused?.message).toContain("permission");
        const [directory] = await readdir(outside);
        expect(await readdir(join(outside, directory as string))).toEqual([
          "request.json",
        ]);

        await session.ok("realize", {
          bundle: source(),
          target: ASSET,
          key: "k",
        });
        const denied = await session.call("produce", {
          key: "k",
          profile: "flat",
          outputDir: join(outside, "pkg"),
        });
        expect(denied.failure.code).toBe("production.permission-denied");
        expect(await readdir(outside)).toEqual([directory as string]);
      } finally {
        await rm(outside, { recursive: true, force: true });
      }

      await expect(
        session.call("evaluate", { key: "k" }),
      ).rejects.toMatchObject({
        code: "operation.bad-arguments",
        dispatched: false,
      });
      for (const bad of [
        { includeViews: false, sheet: false },
        { includeViews: false, views: ["front"] },
      ])
        expect(
          (
            await session.call("preview", {
              key: "k",
              mode: "profile",
              profile: "flat",
              ...bad,
            })
          ).failure.code,
        ).toBe("preview.no-output");

      // a source error keeps its declaration diagnostics through the result file
      const bad = await session.call("realize", {
        bundle: sourceBundle(workspace, ["bad.ts"]),
        target: { kind: "asset", id: "workspace/preview.ts#shape" },
        key: "bad",
      });
      expect(bad.ok).toBe(false);
      expect(bad.failure.diagnostics[0]).toMatchObject({
        declaration: "workspace/bad.ts#g",
        code: "ref.unknown",
      });

      // one directory serves one dispatch
      const once = join(ctx.exchangeDir, "once");
      await mkdir(once, { recursive: true });
      await writeFile(
        join(once, "request.json"),
        JSON.stringify({ id: "1", operation: "release", args: { key: "k" } }),
      );
      const dispatch = () =>
        ctx.page.evaluate(
          (d) =>
            (
              globalThis as unknown as {
                AiSpriteAssetBench: {
                  runLocalOperation(o: string, d: string): Promise<unknown>;
                };
              }
            ).AiSpriteAssetBench.runLocalOperation("release", d),
          once,
        );
      expect(await dispatch()).toEqual({ completed: true, id: "1" });
      const first = await readFile(join(once, "result.json"), "utf8");
      expect(await dispatch()).toMatchObject({ completed: false });
      expect(await readFile(join(once, "result.json"), "utf8")).toBe(first);
    },
  );

  await ctx.scenario(
    "cli",
    "concurrent calls are serialized and kept apart",
    async () => {
      const session = openSession(ctx);
      const bundle = source();
      await Promise.all([
        session.ok("realize", { bundle, target: ASSET, key: "first" }),
        session.ok("realize", {
          bundle,
          target: {
            kind: "composition",
            id: "workspace/preview.ts#rotated_pair",
          },
          key: "second",
        }),
      ]);
      expect((await op<string[]>(ctx.page, "ownedKeys")).sort()).toEqual([
        "first",
        "second",
      ]);
    },
  );

  // ---- separate processes, each with its own editor ----------------------------------------------
  const out = join(TMP_ROOT, "cli-group späce");
  const runProfiles = async () =>
    (await readdir(TMP_ROOT)).filter((n) => n.startsWith("run-"));
  const ok = async (...argv: string[]) => {
    const r = await asset(argv);
    if (r.code !== 0)
      throw new Error(`asset ${argv.join(" ")}: ${JSON.stringify(r.json)}`);
    return r;
  };
  const window240 = (to: string) => [
    "--use",
    "model.window.frame",
    "--param",
    "width_cm=240",
    "--out",
    to,
  ];
  const WALK = [
    "--source",
    "productions/motion_reference/humanoid.ts",
    "--asset",
    "worker",
    "--animation",
    "humanoid_walk",
  ];

  // Each process starts and stops an editor, so these are separate supervised scenarios.
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const before = await runProfiles();

  await ctx.scenario("cli", "process: single and batch produce", async () => {
    await ok("produce", ...window240(join(out, "window")));
    await mkdir(join(out, "batch"), { recursive: true });
    const jobs = join(out, "jobs.json");
    await writeFile(
      jobs,
      JSON.stringify({
        jobs: [
          { id: "window", args: window240(join(out, "batch", "window")) },
          {
            id: "bad",
            args: [
              "--use",
              "model.window.frame",
              "--param",
              "width_cm=999",
              "--out",
              join(out, "batch", "bad"),
            ],
          },
          { id: "never", args: window240(join(out, "batch", "never")) },
        ],
      }),
    );
    const batch = await asset(["batch", "--file", jobs]);
    expect(batch.code).toBe(1);
    expect(batch.json.jobs.map((j: { status: string }) => j.status)).toEqual([
      "done",
      "failed",
      "not_started",
    ]);
    expect(await readdir(join(out, "batch"))).toEqual(["window"]);
    expect(
      await expectSameTree(join(out, "window"), join(out, "batch", "window")),
    ).toBeGreaterThan(1);
  });

  await ctx.scenario("cli", "process: still and animated preview", async () => {
    const can = join(out, "can.png");
    const args = [
      "preview",
      "--use",
      "model.container.drink_can",
      "--mode",
      "profile",
      "--out",
      can,
    ];
    const first = await ok(...args);
    expect(first.json.files.length).toBeGreaterThan(1);
    expect(decodePng(await readFile(can)).width).toBeGreaterThan(8);
    const bytes = await readFile(can);
    const again = await asset(args);
    expect(again.code).toBe(1);
    expect(again.json.error.code).toBe("preview.output-exists");
    expect((await readFile(can)).equals(bytes)).toBe(true);
  });

  await ctx.scenario(
    "cli",
    "process: evaluate to stdout and file",
    async () => {
      const args = [
        "evaluate",
        ...WALK,
        "--times",
        "0,0.5,0",
        "--joints",
        "all",
      ];
      const printed = await ok(...args);
      const { samples, rigs, key } = printed.json.evaluation;
      expect(key).toBeUndefined();
      expect(samples.map((s: { time: number }) => s.time)).toEqual([0, 0.5, 0]);
      expect(samples[2]).toEqual(samples[0]);
      expect(samples[1]).not.toEqual(samples[0]);
      expect(rigs).toHaveLength(1);
      const file = join(out, "walk", "walk.json");
      const saved = await ok(...args, "--out", file);
      expect(saved.json).toEqual({ ok: true, file });
      expect(JSON.parse(await readFile(file, "utf8"))).toEqual(
        printed.json.evaluation,
      );
      const size = (await stat(file)).size;
      const refused = await asset([...args, "--out", file]);
      expect(refused.code).toBe(1);
      expect(refused.json.error.code).toBe("evaluate.output-exists");
      expect((await stat(file)).size).toBe(size);

      const still = await asset([
        "evaluate",
        "--use",
        "model.window.frame",
        "--times",
        "0",
      ]);
      expect(still.code).toBe(1);
      expect(still.json.error.code).toBe("evaluate.failed");
    },
  );

  await particleProcesses(ctx, out);

  // no run left a profile, and with it its handoff directory, behind
  expect(await runProfiles()).toEqual(before);
}
