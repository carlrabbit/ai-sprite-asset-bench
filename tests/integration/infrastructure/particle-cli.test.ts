// Particle targets of the managed commands without an editor: real argument handling, real source
// resolution and real destination checks around a recording stand-in for the owned host.
import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Caller, HandoffError } from "../../../src/cli/channel";
import { type Io, run } from "../../../src/cli/main";
import type { HostedRun, HostPlan } from "../../../src/cli/managed";
import { particleFrameCount } from "../../../src/particles/timing";

const repoRoot = resolve(import.meta.dir, "../../..");
const made: string[] = [];
const scratch = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "particle-cli-"));
  made.push(dir);
  return dir;
};
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

const SAMPLE = [
  "--source",
  "integration/fixtures/particle_sample.ts",
  "--profile",
  "flat",
];
const PAIR = [...SAMPLE, "--effect", "pair"];
const VALVE = [
  "--source",
  "productions/particle_reference/valve.ts",
  "--effect",
  "steam",
  "--profile",
  "closeup",
];

type Args = Record<string, unknown>;
interface Call {
  op: string;
  args: Args;
}
interface Named {
  name: string;
}

/** The complete successful result the editor gives for a call. */
function complete({ op, args }: Call): unknown {
  if (op === "realize")
    return { ok: true, summary: {}, motion: {}, warnings: [], ik: [] };
  if (op === "release") return { ok: true };
  if (op === "produce")
    return {
      ok: true,
      warnings: [],
      production: {
        key: "k",
        outputDir: args.outputDir,
        manifestPath: "m",
        schemaVersion: 2,
        sourceId: "s",
        profileId: "p",
        target: {},
        channels: ["color"],
        counts: {
          frames: 1,
          orientations: 1,
          directions: 1,
          sprites: 1,
          bytesWritten: 1,
        },
      },
    };
  if (op === "produceParticles" && args.animate) {
    const { animate, bundle } = args as {
      animate: { from: number; to: number; fps?: number; loop?: boolean };
      bundle: {
        profile: { fps: number; views: Named[]; orientations: Named[] };
      };
    };
    return {
      ok: true,
      production: {
        outputDir: args.outputDir,
        manifestPath: "m",
        schemaVersion: 1,
        kind: "baked_particle_effect",
        target: "t",
        sequences:
          bundle.profile.views.length * bundle.profile.orientations.length,
        frames: particleFrameCount(
          animate.from,
          animate.to,
          animate.fps ?? bundle.profile.fps,
          animate.loop ?? false,
        ),
        playSeconds: 1,
        bytesWritten: 9,
      },
    };
  }
  if (op === "produceParticles")
    return {
      ok: true,
      production: {
        outputDir: args.outputDir,
        manifestPath: "m",
        schemaVersion: 1,
        target: "t",
        resources: 2,
        effectData: true,
        bytesWritten: 9,
      },
    };
  if (op === "evaluateParticles")
    return {
      ok: true,
      evaluation: {
        target: "t",
        occurrenceId: "default",
        horizon: 2,
        frames: [],
        samples: (args.times as number[]).map((time) => ({
          time,
          particles: [],
        })),
      },
    };
  const { profile } = args.bundle as {
    profile: { views: Named[]; orientations: Named[] };
  };
  const names = (k: "views" | "orientations") =>
    (args[k] as string[] | undefined) ?? profile[k].map((x) => x.name);
  const images = names("orientations").flatMap((orientation) =>
    names("views").map((view) => ({
      view,
      orientation,
      width: 1,
      height: 1,
      offset: [0, 0],
      ...(args.animate
        ? {
            apngFile: `${orientation}-${view}`,
            frames: 2,
            playSeconds: 1,
          }
        : { pngFile: `${orientation}-${view}` }),
    })),
  );
  return {
    ok: true,
    preview: {
      samples: [],
      views: args.animate ? [] : images,
      animations: args.animate ? images : [],
    },
  };
}

function standIn(behavior: (call: Call) => unknown = () => undefined) {
  const calls: Call[] = [];
  const plans: HostPlan[] = [];
  const staged = (name: string): string => {
    const path = join(scratch(), name);
    writeFileSync(path, name);
    return path;
  };
  const client: Caller = {
    async call(op, args) {
      const call = { op, args: args as Args };
      calls.push(call);
      const answer = behavior(call);
      if (answer instanceof Error) throw answer;
      return {
        value: answer ?? complete(call),
        file: staged,
        dispose: async () => {},
      };
    },
  };
  const hosted: HostedRun = async (plan, _signal, body) => {
    plans.push(plan);
    await body(client);
    return { cleanupFailures: [] };
  };
  return { calls, plans, hosted, ops: () => calls.map((c) => c.op) };
}

/** Sources are named from the checkout; destinations are absolute, in scratch folders. */
async function cli(
  args: string[],
  hosted: HostedRun = standIn().hosted,
  extra: Partial<Io> = {},
) {
  let out = "";
  const code = await run(args, {
    cwd: repoRoot,
    env: {},
    repoRoot,
    out: (t) => {
      out += t;
    },
    managed: { hosted },
    ...extra,
  });
  return { code, json: JSON.parse(out) };
}

describe("pure particle commands", () => {
  test("resolve and inspect give logical data without a host", async () => {
    const r = await cli(["resolve", ...VALVE]);
    expect(r.code).toBe(0);
    expect(r.json.target.kind).toBe("particle_effect");
    expect(r.json.context.kind).toBe("composition");
    expect(r.json.instances[0].attachment).toEqual({
      instance: "valve",
      anchor: "nozzle",
    });
    const full = await cli(["inspect", ...PAIR]);
    expect(full.json.visuals).toHaveLength(2);
    expect(full.json.visuals[0].size).toBeDefined();
    expect(JSON.stringify(full.json)).not.toContain("contextKey");
  });

  test("describe and discover know the particle kinds; fits do not apply", async () => {
    const described = await cli(["describe", "particle_visual.voxel"]);
    expect(described.json.record.parameters.length).toBeGreaterThan(0);
    const found = await cli(["discover", "--kind", "particle_effect"]);
    expect(found.json.count).toBeGreaterThan(0);
    const fits = await cli([
      "compatible",
      "particle_visual.voxel",
      "--fits",
      "1,1,1",
    ]);
    expect(fits.json.error.code).toBe("compatible.not-physical");
  });

  test("unknown and mismatched selections", async () => {
    const cases: [string[], string][] = [
      [[...SAMPLE, "--effect", "absent"], "source.unknown-export"],
      [[...SAMPLE, "--effect", "gray"], "particle.bad-target"],
      [
        [...SAMPLE.slice(0, 2), "--effect", "pair", "--profile", "absent"],
        "particle.unknown-profile",
      ],
    ];
    for (const [args, code] of cases) {
      const r = await cli(["resolve", ...args]);
      expect([r.code, r.json.error.code]).toEqual([1, code]);
    }
  });
});

describe("managed particle commands", () => {
  const out = () => join(scratch(), "out.png");

  test("invalid combinations are refused before anything starts", async () => {
    const preview = (...more: string[]) => [
      "preview",
      ...PAIR,
      "--out",
      out(),
      ...more,
    ];
    const visual = [...SAMPLE, "--particle", "gray"];
    const cases = [
      preview("--times", "1"),
      preview("--sheet"),
      preview("--no-views"),
      preview("--asset", "x"),
      preview("--ppu", "8"),
      preview("--mode", "orientation"),
      preview("--animation", "walk"),
      preview("--particle", "gray"),
      preview("--time", "1", "--animate"),
      preview("--from", "0"),
      preview("--time", "-1"),
      preview("--animate", "--fps", "0"),
      preview("--animate", "--from", "2", "--to", "1"),
      preview("--views", "absent"),
      preview("--source", "integration/fixtures/particle_occlusion.ts"),
      ["preview", ...visual, "--out", out(), "--time", "0"],
      ["evaluate", ...visual, "--times", "0"],
      ["evaluate", ...PAIR, "--times", "0", "--joints", "all"],
      ["evaluate", ...PAIR, "--times", "-1"],
      [
        "evaluate",
        "--use",
        "model.window.frame",
        "--times",
        "0",
        "--profile=p",
      ],
      ["produce", ...PAIR],
    ];
    for (const args of cases) {
      const host = standIn();
      const r = await cli(args, host.hosted);
      expect({ args, code: r.code }).toEqual({ args, code: 2 });
      expect(host.plans).toEqual([]);
    }
  });

  test("an effect without a context realizes and releases nothing", async () => {
    const dir = scratch();
    const host = standIn();
    const r = await cli(
      ["evaluate", ...PAIR, "--times", "0.75,0,0.75"],
      host.hosted,
    );
    expect(r.code).toBe(0);
    expect(host.ops()).toEqual(["evaluateParticles"]);
    expect(host.calls[0]?.args.times).toEqual([0.75, 0, 0.75]);
    expect(host.calls[0]?.args.contextKey).toBeUndefined();
    expect(
      r.json.evaluation.samples.map((s: { time: number }) => s.time),
    ).toEqual([0.75, 0, 0.75]);

    const file = join(dir, "new", "e.json");
    const args = ["evaluate", ...PAIR, "--times", "0", "--out", file];
    expect((await cli(args)).json).toEqual({ ok: true, file });
    const again = await cli(args);
    expect(again.json.error.code).toBe("evaluate.output-exists");

    const still = join(dir, "still.png");
    const shown = await cli([
      "preview",
      ...SAMPLE,
      "--particle",
      "gray",
      "--out",
      still,
    ]);
    expect(shown.json.files.map((f: { file: string }) => f.file)).toEqual([
      still,
    ]);
    expect(existsSync(still)).toBe(true);
  });

  test("a context is realized once and the animation defaults to the horizon", async () => {
    const dir = scratch();
    const host = standIn();
    const args = [
      "preview",
      ...VALVE,
      "--animate",
      "--out",
      join(dir, "v.apng"),
    ];
    const r = await cli(args, host.hosted);
    expect(r.code).toBe(0);
    expect(host.ops()).toEqual(["realize", "previewParticles", "release"]);
    const [realize, preview, release] = host.calls as [Call, Call, Call];
    expect((realize.args.target as { kind: string }).kind).toBe("composition");
    expect(preview.args.contextKey).toBe(realize.args.key as string);
    expect(release.args.key).toBe(realize.args.key as string);
    expect(preview.args.animate).toMatchObject({ from: 0 });
    expect((preview.args.animate as { to: number }).to).toBeCloseTo(3.4);
    // two orientations: every file names its orientation and view
    expect(readdirSync(dir).sort()).toEqual(
      ["identity.front", "identity.oblique", "tilted.front", "tilted.oblique"]
        .map((n) => `v.${n}.apng`)
        .sort(),
    );
    const again = await cli(args);
    expect(again.json.error.code).toBe("preview.output-exists");
  });

  test("an endless effect needs a finite end", async () => {
    const dir = scratch();
    writeFileSync(
      join(dir, "endless.ts"),
      `import { particleEffect, particleEmitter, particleProfile, particleVisual } from "ai-sprite-asset-bench/author";
const v = particleVisual({ key: "v", sizeCm: 10, color: "#FFFFFF" });
export const flat = particleProfile({ key: "flat", elevation: 0, pixelsPerUnit: 100, fps: 12, ambient: 1, lightingSpace: "world", lights: [], views: [{ name: "front", azimuth: 0 }], orientations: [{ name: "identity", rotation: [0, 0, 0] }] });
export const forever = particleEffect({ key: "forever", seed: 1, emitters: [{ name: "a", emitter: particleEmitter({ key: "e", visuals: [{ visual: v, weight: 1 }], duration: 1, repeat: { count: "infinite", period: 1 }, rate: 2, lifetime: 1 }) }] });
`,
    );
    const args = [
      "preview",
      "--source",
      join(dir, "endless.ts"),
      "--workspace",
      dir,
      "--effect",
      "forever",
      "--animate",
      "--out",
      join(dir, "f.apng"),
    ];
    const host = standIn();
    const refused = await cli(args, host.hosted);
    expect([refused.code, refused.json.error.code]).toEqual([2, "usage"]);
    expect(host.plans).toEqual([]);
    expect((await cli([...args, "--to", "2"])).code).toBe(0);
  });

  test("malformed, refused and unconfirmed results are never success", async () => {
    const dir = scratch();
    const run_ = async (args: string[], answer: (c: Call) => unknown) => {
      const host = standIn(answer);
      return { r: await cli(args, host.hosted), host };
    };
    const missingView = await run_(
      ["preview", ...VALVE, "--out", join(dir, "a.png")],
      (c) => {
        if (c.op !== "previewParticles") return undefined;
        const full = complete(c) as { preview: { views: unknown[] } };
        full.preview.views.pop();
        return full;
      },
    );
    expect(missingView.r.json.error.code).toBe("operation.result-invalid");
    expect(missingView.host.ops()).toEqual(["realize", "previewParticles"]);
    expect(readdirSync(dir)).toEqual([]);

    const produce = ["produce", ...PAIR, "--out", join(dir, "pkg")];
    const elsewhere = await run_(produce, (c) =>
      complete({ ...c, args: { ...c.args, outputDir: "elsewhere" } }),
    );
    expect(elsewhere.r.json.error.code).toBe("operation.result-invalid");

    const lost = await run_(
      produce,
      () => new HandoffError("operation.host-lost", "gone", true),
    );
    expect(lost.r.json.error).toMatchObject({
      code: "operation.host-lost",
      uncertain: true,
      output: join(dir, "pkg"),
    });

    const refused = await run_(produce, () => ({
      ok: false,
      failure: {
        phase: "particles",
        code: "particle.image-too-large",
        message: "too large",
      },
    }));
    expect(refused.r.json.error.code).toBe("produce.failed");
    expect(refused.r.json.error.result.failure.code).toBe(
      "particle.image-too-large",
    );
  });

  test("--animate bakes: one resolved interval, realized context, checked result", async () => {
    const dir = scratch();
    const produce = (name: string, ...more: string[]) => [
      "produce",
      ...VALVE,
      "--animate",
      "--out",
      join(dir, name),
      ...more,
    ];
    const host = standIn();
    const r = await cli(produce("a"), host.hosted);
    expect(r.code).toBe(0);
    expect(host.ops()).toEqual(["realize", "produceParticles", "release"]);
    const baked = host.calls[1]?.args.animate as { from: number; to: number };
    expect(baked.from).toBe(0);
    expect(baked.to).toBeCloseTo(3.4);
    expect(Object.keys(baked).sort()).toEqual(["from", "to"]);
    expect(r.json.production.kind).toBe("baked_particle_effect");
    expect(r.json.production.sequences).toBe(4);

    const explicit = standIn();
    await cli(
      produce("b", "--from", "1", "--to", "2", "--fps", "8", "--loop", "true"),
      explicit.hosted,
    );
    expect(explicit.calls[1]?.args.animate).toEqual({
      from: 1,
      to: 2,
      fps: 8,
      loop: true,
    });

    // without --animate the resource package is asked for, and only that answers it
    const plain = standIn();
    await cli(["produce", ...VALVE, "--out", join(dir, "c")], plain.hosted);
    expect(plain.calls[1]?.args.animate).toBeUndefined();

    const resources = (c: Call) =>
      complete({ ...c, args: { ...c.args, animate: undefined } });
    // baked, but the frames of another interval
    const baking = (c: Call) =>
      complete({ ...c, args: { ...c.args, animate: { from: 0, to: 1 } } });
    for (const [args, answer] of [
      [produce("d"), resources],
      [["produce", ...VALVE, "--out", join(dir, "e")], baking],
      [produce("f"), baking],
    ] as const) {
      const wrong = standIn((c) =>
        c.op === "produceParticles" ? answer(c) : undefined,
      );
      const result = await cli([...args], wrong.hosted);
      expect(result.json.error.code).toBe("operation.result-invalid");
    }
  });

  test("invalid baked requests are refused before anything starts", async () => {
    const out = () => join(scratch(), "pkg");
    const produce = (...more: string[]) => [
      "produce",
      ...PAIR,
      "--out",
      out(),
      ...more,
    ];
    const cases = [
      produce("--from", "0"),
      produce("--loop", "true"),
      produce("--time", "1"),
      produce("--views", "front"),
      produce("--animate", "--fps", "0"),
      produce("--animate", "--fps", "70000"),
      produce("--animate", "--from", "-1"),
      produce("--animate", "--from", "2", "--to", "1"),
      // after the effect's end, which is the default --to
      produce("--animate", "--from", "100"),
      produce("--animate", "--from", "1", "--to", "1", "--loop", "true"),
      produce("--animate", "--loop", "maybe"),
      ["produce", ...SAMPLE, "--particle", "gray", "--out", out(), "--animate"],
      ["produce", "--use", "model.window.frame", "--out", out(), "--animate"],
      ["produce", "--use", "model.window.frame", "--out", out(), "--fps", "8"],
    ];
    for (const args of cases) {
      const host = standIn();
      const r = await cli(args, host.hosted);
      expect({ args, code: r.code }).toEqual({ args, code: 2 });
      expect(host.plans).toEqual([]);
    }
  });

  test("cancellation after realizing stops before the particle operation", async () => {
    const stop = new AbortController();
    const host = standIn((c) => {
      if (c.op === "realize") stop.abort();
      return undefined;
    });
    const r = await cli(
      ["produce", ...VALVE, "--out", join(scratch(), "pkg")],
      host.hosted,
      { interrupt: () => stop.signal },
    );
    expect(r.json.error.code).toBe("cancelled");
    expect(host.ops()).toEqual(["realize"]);
  });

  test("a batch mixes physical and particle jobs on one host", async () => {
    const dir = scratch();
    const jobs = (second: string) => {
      writeFileSync(
        join(dir, "jobs.json"),
        JSON.stringify({
          jobs: [
            {
              id: "window",
              args: ["--use", "model.window.frame", "--out", join(dir, "w")],
            },
            {
              id: "visual",
              args: [...SAMPLE, "--particle", "gray", "--out", second],
            },
            {
              id: "effect",
              args: [...VALVE, "--out", join(dir, "e")],
            },
            {
              id: "baked",
              args: [...PAIR, "--animate", "--out", `${second}-baked`],
            },
          ],
        }),
      );
      return ["batch", "--file", join(dir, "jobs.json")];
    };
    const host = standIn();
    const r = await cli(jobs(join(dir, "v")), host.hosted);
    expect(r.code).toBe(0);
    expect(host.plans).toHaveLength(1);
    expect(host.ops()).toEqual([
      "realize",
      "produce",
      "release",
      "produceParticles",
      "realize",
      "produceParticles",
      "release",
      "produceParticles",
    ]);
    expect(host.calls.at(-1)?.args.animate).toBeDefined();
    expect(r.json.jobs.at(-1).result.production.kind).toBe(
      "baked_particle_effect",
    );
    const clash = standIn();
    const overlapping = await cli(jobs(join(dir, "W", "inside")), clash.hosted);
    expect(overlapping.json.error.code).toBe("output.overlap");
    expect(clash.plans).toEqual([]);
    expect(readFileSync(join(dir, "jobs.json"), "utf8")).toContain("gray");
  });
});
