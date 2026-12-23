// Managed produce/preview/evaluate/batch without an editor: real argument handling, real source evaluation
// and real destination checks around a recording stand-in for the owned host; plus the real owned
// host against executables that cannot become an editor.
import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Caller, HandoffError } from "../../../src/cli/channel";
import { type Io, run } from "../../../src/cli/main";
import type { HostedRun, HostPlan } from "../../../src/cli/managed";
import { isWithin } from "../../../src/host/editor";
import { TMP_ROOT } from "../../../src/host/host";
import { buildProductPlugin } from "../../../src/host/plugin-build";

const repoRoot = resolve(import.meta.dir, "../../..");
const made: string[] = [];
const scratch = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "managed-"));
  made.push(dir);
  return dir;
};
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

interface Call {
  op: string;
  args: Record<string, unknown>;
}
type Behavior = (call: Call, index: number) => unknown;

const produced = (outputDir: unknown) => ({
  key: "k",
  outputDir,
  manifestPath: join(String(outputDir), "manifest.json"),
  schemaVersion: 1,
  sourceId: "source",
  profileId: "profile",
  target: { kind: "asset", id: "a" },
  channels: ["color"],
  counts: {
    frames: 1,
    orientations: 1,
    directions: 1,
    sprites: 1,
    bytesWritten: 1,
  },
});
const sample = (time: number) => ({
  time,
  instances: [],
  ik: [],
  constraints: [],
});

const STANDARD = ["front", "left", "back", "right"];

/** The complete successful result the editor gives for a call. */
function complete({ op, args }: Call): Record<string, unknown> {
  if (op === "realize")
    return { ok: true, summary: {}, motion: {}, warnings: [], ik: [] };
  if (op === "produce")
    return {
      ok: true,
      production: produced(args.outputDir),
      warnings: [],
    };
  if (op === "evaluate") {
    const events = args.events as object | undefined;
    return {
      ok: true,
      key: args.key,
      motion: {},
      samples: (args.times as number[]).map(sample),
      ...(args.inspect ? { rigs: [] } : {}),
      ...(events ? { events: { ...events, occurrences: [] } } : {}),
    };
  }
  if (op === "preview") {
    const times = (args.times as number[] | undefined) ?? [undefined];
    const profiled = args.mode === "profile";
    // the stand-in profile declares one view; the standard sheet has four
    const names =
      (args.views as string[] | undefined) ?? (profiled ? ["front"] : STANDARD);
    const turned = (o: string) => (o === "identity" ? "" : `${o}-`);
    const orientations = profiled
      ? ((args.orientations as string[] | undefined) ?? ["identity"])
      : ["identity"];
    const image = (name: string, orientation: string) => ({
      name,
      orientation,
      width: 1,
      height: 1,
      offset: [0, 0],
    });
    const each = <T>(make: (name: string, orientation: string) => T): T[] =>
      orientations.flatMap((o) => names.map((n) => make(n, o)));
    const profile = profiled
      ? {
          profile: {
            views: names,
            orientations: orientations.map((name) => ({ name })),
          },
        }
      : {};
    if (args.animate)
      return {
        ok: true,
        preview: {
          ...profile,
          views: [],
          animations: each((n, o) => ({
            ...image(n, o),
            timing: {},
            apngFile: `${turned(o)}${n}`,
          })),
        },
      };
    const views = times.flatMap((time, timeIndex) =>
      each((n, o) => ({
        ...image(n, o),
        timeIndex,
        time: time ?? null,
        pngFile: `${turned(o)}${n}-${timeIndex}`,
        coveredPixels: 1,
      })),
    );
    return {
      ok: true,
      preview: {
        ...profile,
        views,
        ...((args.sheet ?? views.length > 1)
          ? { sheet: { pngFile: "sheet", width: 1, height: 1 } }
          : {}),
      },
    };
  }
  return { ok: true };
}

const refusal = (code: string, message: string) => ({
  ok: false,
  failure: { phase: "host", code, message },
});

/** A host that records what it was asked; every operation succeeds unless `behavior` answers. */
function standIn(behavior: Behavior = () => undefined, cleanup: string[] = []) {
  const calls: Call[] = [];
  const plans: HostPlan[] = [];
  /** Stand-in artifacts the preview reply names, as the plugin would have staged them. */
  const staged = (name: string): string => {
    const path = join(scratch(), name);
    writeFileSync(path, name);
    return path;
  };
  const reply = (value: unknown) => ({
    value,
    file: staged,
    dispose: async () => {},
  });
  const client: Caller = {
    async call(op, args) {
      const call = { op, args: args as Record<string, unknown> };
      calls.push(call);
      const answer = behavior(call, calls.length - 1);
      if (answer instanceof Error) throw answer;
      if (answer !== undefined) return reply(answer);
      return reply(complete(call));
    },
  };
  const hosted: HostedRun = async (plan, _signal, body) => {
    plans.push(plan);
    await body(client);
    return { cleanupFailures: cleanup };
  };
  return { calls, plans, hosted, ops: () => calls.map((c) => c.op) };
}

async function cli(
  cwd: string,
  args: string[],
  hosted: HostedRun = standIn().hosted,
  extra: Partial<Io> = {},
) {
  let out = "";
  const io: Io = {
    cwd,
    env: {},
    repoRoot,
    out: (t) => {
      out += t;
    },
    managed: { hosted },
    ...extra,
  };
  const code = await run(args, io);
  return { code, json: JSON.parse(out), out };
}

const job = (id: string, ...args: string[]) => ({ id, args });
const window240 = (out: string) => [
  "--use",
  "model.window.frame",
  "--param",
  "width_cm=240",
  "--out",
  out,
];
const batchFile = (dir: string, jobs: unknown): string => {
  writeFileSync(join(dir, "jobs.json"), JSON.stringify({ jobs }));
  return "jobs.json";
};
const three = (dir: string, second = window240("b")) =>
  batchFile(dir, [
    job("a", ...window240("a")),
    job("b", ...second),
    job("c", "--use", "model.container.drink_can", "--out", "c"),
  ]);

describe("one-shot", () => {
  test("produce resolves the source and runs realize, produce, release on one owned host", async () => {
    const dir = scratch();
    const host = standIn();
    const r = await cli(dir, ["produce", ...window240("pkg")], host.hosted, {
      env: { AI_SPRITE_BRIDGE_PORT: "1", AI_SPRITE_BRIDGE_TOKEN: "stale" },
    });
    // stale settings of the removed session workflow change nothing
    expect(r.code).toBe(0);
    expect(host.ops()).toEqual(["realize", "produce", "release"]);
    expect(host.plans.map((p) => p.grants)).toEqual([[dir]]);
    const [realize, produce, release] = host.calls as [Call, Call, Call];
    expect(produce.args.key).toBe(realize.args.key as string);
    expect(release.args.key).toBe(realize.args.key as string);
    expect(produce.args.outputDir).toBe(join(dir, "pkg"));
    expect(produce.args.profile).toEndWith("_production");
    expect(r.json.production.outputDir).toBe(join(dir, "pkg"));
    expect(r.json.target.kind).toBe("asset");
  });

  test("a profile preview takes the authored default profile and writes exclusively", async () => {
    const dir = scratch();
    const host = standIn();
    const args = [
      "preview",
      "--use",
      "model.container.drink_can",
      "--mode",
      "profile",
      "--ppu",
      "8",
      "--out",
      "can.png",
    ];
    const r = await cli(dir, args, host.hosted);
    expect(r.code).toBe(0);
    expect(host.plans[0]?.grants).toEqual([]);
    const preview = host.calls[1] as Call;
    expect(preview.args.profile).toEndWith("_production");
    expect(preview.args.pixelsPerUnit).toBeUndefined();
    expect(readFileSync(join(dir, "can.png"), "utf8")).toBe("front-0");

    writeFileSync(join(dir, "can.png"), "sentinel");
    const again = await cli(dir, args);
    expect(again.code).toBe(1);
    expect(again.json.error.code).toBe("preview.output-exists");
    expect(readFileSync(join(dir, "can.png"), "utf8")).toBe("sentinel");
    expect((await cli(dir, [...args, "--overwrite"])).code).toBe(0);
  });

  test("several times and views are published under their own names", async () => {
    const dir = scratch();
    const r = await cli(dir, [
      "preview",
      "--use",
      "model.window.frame",
      "--times",
      "0,1",
      "--views",
      "front,left",
      "--sheet",
      "--out",
      "s.png",
    ]);
    expect(r.code).toBe(0);
    expect(r.json.files.map((f: string) => f.slice(dir.length + 1))).toEqual([
      "s.png",
      "s.t0.front.png",
      "s.t0.left.png",
      "s.t1.front.png",
      "s.t1.left.png",
    ]);
    expect(readFileSync(join(dir, "s.t1.left.png"), "utf8")).toBe("left-1");
    expect(readFileSync(join(dir, "s.png"), "utf8")).toBe("sheet");
  });

  test("a source error needs no editor", async () => {
    const host = standIn();
    const r = await cli(
      scratch(),
      ["produce", "--use", "model.nope", "--out", "x"],
      host.hosted,
    );
    expect(r.code).toBe(1);
    expect(host.plans).toHaveLength(0);
  });

  test("usage and mode errors start nothing", async () => {
    const dir = scratch();
    const host = standIn();
    for (const args of [
      ["produce", "--use", "model.block", "--key", "k", "--out", "x"],
      ["preview", "--key", "k", "--use", "model.block", "--out", "x.png"],
      ["preview", "--key", "k", "--out", "x.png"],
      ["produce", "--key", "k", "--profile", "p", "--out", "x"],
      ["evaluate", "--key", "k", "--times", "0"],
      ["produce", "--use", "model.block", "--replace", "--out", "x"],
      ["batch", "--file", "j.json", "--key", "k"],
      ["realize", "--use", "model.block", "--key", "k"],
      ["release", "--key", "k"],
      ["evaluate", "--use", "model.block"],
      ["evaluate", "--times", "0"],
      ["evaluate", "--use", "model.block", "--times", "0,x"],
      ["evaluate", "--use", "model.block", "--times", "-1"],
      ["evaluate", "--use", "model.block", "--times", "0", "--events", "1"],
      ["evaluate", "--use", "model.block", "--times", "0", "--events", "2,1"],
      ["evaluate", "--use", "model.block", "--times", "0", "--joints", "a,"],
      ["evaluate", "--use", "model.block", "--times", "0", "--profile", "p"],
      ["produce", "--use", "model.block"],
      ["produce", "--out", "x"],
      ["produce", "--use", "a", "--spec", "b.ts", "--out", "x"],
      ["produce", "--use", "model.block", "--animate", "--out", "x"],
      ["produce", "--source", "s.ts", "--out", "x"],
      ["produce", "--source", "s.ts", "--composition", "c", "--out", "x"],
      ["preview", "--use", "model.block", "--fps", "8", "--out", "x.png"],
      [
        "preview",
        "--use",
        "model.block",
        "--animate",
        "--times",
        "0",
        "--out",
        "x.png",
      ],
    ]) {
      const r = await cli(dir, args, host.hosted);
      expect({ args, code: r.code }).toEqual({ args, code: 2 });
    }
    expect(host.plans).toHaveLength(0);
  });

  test("removed session commands and flags say what replaced them", async () => {
    for (const args of [
      ["realize", "--use", "model.block"],
      ["produce", "--key", "k", "--out", "x"],
    ]) {
      const r = await cli(scratch(), args);
      expect(r.json.error.message).toContain("removed");
      expect(r.json.error.message).toContain("source selection");
    }
  });
});

describe("evaluate", () => {
  const args = [
    "evaluate",
    "--use",
    "model.window.frame",
    "--times",
    "0,0.5,0",
    "--instances",
    "a,b",
    "--joints",
    "all",
    "--events",
    "0,1",
  ];

  test("forwards the request in order and prints or exclusively writes the result", async () => {
    const dir = scratch();
    const host = standIn();
    const printed = await cli(dir, args, host.hosted);
    expect(printed.code).toBe(0);
    expect(host.ops()).toEqual(["realize", "evaluate", "release"]);
    expect(host.plans[0]?.grants).toEqual([]);
    expect(host.calls[1]?.args).toMatchObject({
      times: [0, 0.5, 0],
      events: { from: 0, to: 1 },
      inspect: { instances: ["a", "b"], joints: "all" },
    });
    // the invocation's project identity is not part of the result
    expect(printed.json).toEqual({
      ok: true,
      evaluation: {
        ok: true,
        motion: {},
        samples: [0, 0.5, 0].map(sample),
        rigs: [],
        events: { from: 0, to: 1, occurrences: [] },
      },
    });
    const file = join(dir, "deep", "e.json");
    const saved = await cli(dir, [...args, "--out", "deep/e.json"]);
    expect(saved.json).toEqual({ ok: true, file });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(
      printed.json.evaluation,
    );
    const again = standIn();
    const refused = await cli(
      dir,
      [...args, "--out", "deep/e.json"],
      again.hosted,
    );
    expect(refused.json.error.code).toBe("evaluate.output-exists");
    expect(again.plans).toHaveLength(0);
  });

  test("a refused or unconfirmed evaluation publishes nothing", async () => {
    for (const answer of [
      refusal("motion.not-animated", "not animated"),
      new HandoffError("operation.host-lost", "gone", true),
    ]) {
      const dir = scratch();
      const host = standIn((c) => (c.op === "evaluate" ? answer : undefined));
      const r = await cli(dir, [...args, "--out", "e.json"], host.hosted);
      expect(r.code).toBe(1);
      expect(existsSync(join(dir, "e.json"))).toBe(false);
      expect(host.ops()).toEqual(["realize", "evaluate"]);
    }
  });

  test("cancellation before publication writes nothing", async () => {
    const dir = scratch();
    const cancel = new AbortController();
    const host = standIn((c) => {
      if (c.op === "evaluate") cancel.abort();
      return undefined;
    });
    const r = await cli(dir, [...args, "--out", "e.json"], host.hosted, {
      interrupt: () => cancel.signal,
    });
    expect(r.json.error.code).toBe("cancelled");
    expect(existsSync(join(dir, "e.json"))).toBe(false);
  });
});

describe("an incomplete or malformed outcome is never success", () => {
  type Complete = {
    samples: unknown[];
    preview: { views: { name: string }[] };
    [member: string]: unknown;
  };
  type Damage = (r: Complete) => unknown;
  /** The complete result of the call with `change` applied to it. */
  const damaged = (op: string, change: Damage) =>
    standIn((c) => (c.op === op ? change(complete(c) as Complete) : undefined));
  const without = (path: string) => (r: Complete) => {
    const names = path.split(".");
    const last = names.pop() as string;
    type Members = Record<string, unknown>;
    delete names.reduce<Members>((o, n) => o[n] as Members, r)[last];
    return r;
  };
  const common: [string, Damage][] = [
    ["a bare success", () => ({ ok: true })],
    ["not an object", () => "ok"],
    ["a non-boolean ok", (r) => ({ ...r, ok: "false" })],
    ["a failure without a reason", () => ({ ok: false })],
    ["an undescribed failure", () => ({ ok: false, failure: {} })],
  ];

  const commands: Record<
    string,
    { argv: string[]; damage: [string, Damage][] }
  > = {
    produce: {
      argv: ["produce", ...window240("out")],
      damage: [
        ...common,
        ["no manifest", without("production.manifestPath")],
        ["no counts", without("production.counts")],
        ["a partial count", without("production.counts.sprites")],
        ["no warnings", without("warnings")],
      ],
    },
    evaluate: {
      argv: [
        "evaluate",
        "--use",
        "model.window.frame",
        "--times",
        "0,0.5",
        "--joints",
        "all",
        "--events",
        "0,1",
        "--out",
        "out",
      ],
      damage: [
        ...common,
        ["no samples", without("samples")],
        ["too few samples", (r) => ({ ...r, samples: r.samples.slice(1) })],
        [
          "samples out of order",
          (r) => ({ ...r, samples: [...r.samples].reverse() }),
        ],
        ["a sample without instances", without("samples.1.instances")],
        ["no rigs", without("rigs")],
        ["no events", without("events")],
        ["no occurrences", without("events.occurrences")],
      ],
    },
    preview: {
      argv: [
        "preview",
        "--use",
        "model.window.frame",
        "--times",
        "0,1",
        "--views",
        "front,side",
        "--out",
        "out",
      ],
      damage: [
        ...common,
        ["no preview", without("preview")],
        ["no views", (r) => ({ ...r, preview: { views: [] } })],
        [
          "a missing time",
          (r) => {
            r.preview.views = r.preview.views.slice(0, 2);
            return r;
          },
        ],
        [
          "a missing view",
          (r) => {
            r.preview.views = r.preview.views.filter((v) => v.name === "front");
            return r;
          },
        ],
        ["a view without its image", without("preview.views.1.pngFile")],
        ["no contact sheet", without("preview.sheet")],
      ],
    },
  };

  for (const [command, { argv, damage }] of Object.entries(commands))
    test(`${command} fails and publishes nothing`, async () => {
      for (const [what, change] of [
        ["realize", common[0]],
        ...damage.map((d) => [command, d]),
      ] as [string, (typeof common)[number]][]) {
        const [name, apply] = change;
        const dir = scratch();
        const r = await cli(dir, argv, damaged(what, apply).hosted);
        expect({
          name,
          code: r.code,
          error: r.json.error?.code,
          files: readdirSync(dir),
        }).toEqual({
          name,
          code: 1,
          error: "operation.result-invalid",
          files: [],
        });
        expect(r.json.error.message).toContain(`'${what}'`);
        // a production that may have run leaves its destination in doubt
        if (what === "produce")
          expect(r.json.error).toMatchObject({ uncertain: true });
      }
    });

  test("an unconfirmed release keeps the published result and fails", async () => {
    const dir = scratch();
    const host = damaged("release", () => ({}));
    const r = await cli(dir, ["batch", "--file", three(dir)], host.hosted);
    expect(r.code).toBe(1);
    expect(r.json.jobs[0].status).toBe("done");
    expect(r.json.jobs[0].result.production).toBeDefined();
    expect(r.json.jobs[1].status).toBe("not_started");
    expect(r.json.error.code).toBe("operation.result-invalid");
  });

  type Views = { preview: { views: Record<string, unknown>[] } };
  const views =
    (change: (v: Views["preview"]["views"]) => unknown) => (r: Complete) => {
      change((r as unknown as Views).preview.views);
      return r;
    };

  test("every requested time, orientation and view is answered exactly once", async () => {
    const stills = [
      "preview",
      "--use",
      "model.window.frame",
      "--mode",
      "profile",
      "--times",
      "0,1",
      "--views",
      "front,side",
      "--orientations",
      "identity,turned",
      "--out",
      "out.png",
    ];
    const damage: [string, Damage][] = [
      ["one combination missing", views((v) => v.splice(5, 1))],
      ["a repeated record", views((v) => v.push({ ...v[0] }))],
      [
        "a repeat in place of another",
        views((v) => v.splice(1, 1, { ...v[0] })),
      ],
      ["an unrequested view", views((v) => v.push({ ...v[0], name: "back" }))],
      [
        "an unrequested orientation",
        views((v) => v.push({ ...v[0], orientation: "other" })),
      ],
      [
        "a wrong time index",
        views((v) => Object.assign(v[0] ?? {}, { timeIndex: 1 })),
      ],
      [
        "an index out of range",
        views((v) => Object.assign(v[0] ?? {}, { timeIndex: 2 })),
      ],
      [
        "a fractional index",
        views((v) => Object.assign(v[0] ?? {}, { timeIndex: 0.5 })),
      ],
      [
        "another time than asked",
        views((v) => Object.assign(v[0] ?? {}, { time: 1 })),
      ],
      ["no profile views", without("preview.profile.views")],
    ];
    for (const [name, change] of damage) {
      const dir = scratch();
      const r = await cli(dir, stills, damaged("preview", change).hosted);
      expect({
        name,
        code: r.code,
        error: r.json.error?.code,
        files: readdirSync(dir),
      }).toEqual({
        name,
        code: 1,
        error: "operation.result-invalid",
        files: [],
      });
    }
    const dir = scratch();
    const whole = await cli(dir, stills);
    expect(whole.code).toBe(0);
    expect(whole.json.files).toHaveLength(9);
  });

  test("a view missing from every time is found without --views", async () => {
    for (const mode of ["orientation", "profile"]) {
      const host = damaged("preview", (r) => {
        const preview = (r as unknown as Views).preview;
        // the profile declares 'front' too; the standard sheet always has four views
        if (mode === "profile")
          Object.assign(preview, {
            profile: {
              views: ["front", "left", "back", "right", "top"],
              orientations: [{ name: "identity" }],
            },
          });
        else preview.views.splice(3, 1);
        return r;
      });
      const dir = scratch();
      const r = await cli(
        dir,
        [
          "preview",
          "--use",
          "model.window.frame",
          "--mode",
          mode,
          "--out",
          "p.png",
        ],
        host.hosted,
      );
      expect([mode, r.json.error?.code]).toEqual([
        mode,
        "operation.result-invalid",
      ]);
      expect(readdirSync(dir)).toEqual([]);
    }
  });

  test("animations are complete and unrepeated per orientation and view", async () => {
    const args = [
      "preview",
      "--use",
      "model.window.frame",
      "--animate",
      "--views",
      "front,side",
      "--out",
      "a.apng",
    ];
    type Animated = { preview: { animations: unknown[] } };
    for (const change of [
      (a: unknown[]) => a.pop(),
      (a: unknown[]) => a.push(a[0]),
      (a: unknown[]) => a.splice(1, 1, a[0]),
    ]) {
      const host = damaged("preview", (r) => {
        change((r as unknown as Animated).preview.animations);
        return r;
      });
      const dir = scratch();
      const r = await cli(dir, args, host.hosted);
      expect(r.json.error?.code).toBe("operation.result-invalid");
      expect(readdirSync(dir)).toEqual([]);
    }
    expect((await cli(scratch(), args)).code).toBe(0);
  });

  test("an animated preview needs every requested animation", async () => {
    const dir = scratch();
    for (const preview of [
      {},
      { views: [], animations: [] },
      { views: [], animations: [{ name: "front", width: 1, height: 1 }] },
    ]) {
      const host = standIn((c) =>
        c.op === "preview" ? { ok: true, preview } : undefined,
      );
      const r = await cli(
        dir,
        [
          "preview",
          "--use",
          "model.window.frame",
          "--animate",
          "--out",
          "a.apng",
        ],
        host.hosted,
      );
      expect([r.code, r.json.error.code]).toEqual([
        1,
        "operation.result-invalid",
      ]);
    }
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("destinations are checked before anything starts", () => {
  test("occupied, missing, redirected and non-directory parents are refused untouched", async () => {
    const dir = scratch();
    mkdirSync(join(dir, "taken"));
    writeFileSync(join(dir, "taken", "sentinel"), "keep");
    mkdirSync(join(dir, "real"));
    symlinkSync(join(dir, "real"), join(dir, "link"), "junction");
    const host = standIn();
    for (const [out, code] of [
      ["taken", "output.exists"],
      ["none/pkg", "output.parent-missing"],
      ["link/pkg", "output.redirected"],
      ["taken/sentinel/pkg", "output.parent-not-directory"],
    ] as const) {
      const r = await cli(dir, ["produce", ...window240(out)], host.hosted);
      expect({ out, code: r.json.error.code, exit: r.code }).toEqual({
        out,
        code,
        exit: 1,
      });
    }
    expect(host.plans).toHaveLength(0);
    expect(readdirSync(join(dir, "taken"))).toEqual(["sentinel"]);
    expect(readdirSync(join(dir, "real"))).toEqual([]);
  });

  test("overlapping batch destinations are refused, ignoring case", async () => {
    const dir = scratch();
    const host = standIn();
    for (const second of ["OUT", "out/inner"]) {
      const file = batchFile(dir, [
        job("a", ...window240("out")),
        job("b", ...window240(second)),
      ]);
      const r = await cli(dir, ["batch", "--file", file], host.hosted);
      expect(r.code).toBe(1);
      expect(r.json.error.code).toBe("output.overlap");
    }
    expect(host.plans).toHaveLength(0);
  });

  test("path containment compares whole components", () => {
    expect(isWithin("C:\\a\\b\\c", "c:\\A\\B")).toBe(true);
    expect(isWithin("C:\\a\\bc", "C:\\a\\b")).toBe(false);
    expect(isWithin("C:\\a\\b", "C:\\a\\b")).toBe(false);
  });
});

describe("batch", () => {
  test("invalid files are usage errors before launch", async () => {
    const dir = scratch();
    const host = standIn();
    const ok = window240("a");
    for (const jobs of [
      [],
      [job("a", ...ok), job("a", ...window240("b"))],
      [job("", ...ok)],
      [{ id: "a", args: "produce" }],
      [{ id: "a", args: ok, shell: true }],
      [job("a", "produce", ...ok)],
      [job("a", "--key", "k", "--out", "a")],
      [job("a", "--file", "jobs.json", ...ok)],
      [job("a", "--use", "model.block")],
    ]) {
      const r = await cli(
        dir,
        ["batch", "--file", batchFile(dir, jobs)],
        host.hosted,
      );
      expect({ jobs, code: r.code }).toEqual({ jobs, code: 2 });
    }
    writeFileSync(join(dir, "broken.json"), "{");
    expect((await cli(dir, ["batch", "--file", "broken.json"])).code).toBe(2);
    expect((await cli(dir, ["batch", "--file", "absent.json"])).code).toBe(1);
    expect(host.plans).toHaveLength(0);
  });

  test("jobs run in order on one host with their own keys", async () => {
    const dir = scratch();
    const host = standIn();
    const r = await cli(dir, ["batch", "--file", three(dir)], host.hosted);
    expect(r.code).toBe(0);
    expect(r.json.schema_version).toBe(1);
    expect(r.json.jobs.map((j: { status: string }) => j.status)).toEqual([
      "done",
      "done",
      "done",
    ]);
    expect(host.plans).toHaveLength(1);
    expect(host.ops()).toEqual(
      Array(3).fill(["realize", "produce", "release"]).flat(),
    );
    expect(new Set(host.calls.map((c) => c.args.key)).size).toBe(3);
  });

  test("a later source error keeps earlier output and starts nothing further", async () => {
    const dir = scratch();
    const host = standIn();
    const file = three(dir, [
      "--use",
      "model.window.frame",
      "--param",
      "width_cm=999",
      "--out",
      "b",
    ]);
    const r = await cli(dir, ["batch", "--file", file], host.hosted);
    expect(r.code).toBe(1);
    expect(r.json.jobs.map((j: { status: string }) => j.status)).toEqual([
      "done",
      "failed",
      "not_started",
    ]);
    expect(r.json.jobs[1].error.message).toContain("width_cm");
    expect(host.ops()).toEqual(["realize", "produce", "release"]);
  });

  test("a refused realization ends the batch without further operations", async () => {
    const dir = scratch();
    const host = standIn((c) =>
      c.op === "realize"
        ? refusal("authoring.invalid", "refused here")
        : undefined,
    );
    const r = await cli(dir, ["batch", "--file", three(dir)], host.hosted);
    expect(r.json.error.code).toBe("realize.failed");
    expect(r.json.error.message).toContain("refused here");
    expect(host.ops()).toEqual(["realize"]);
  });

  test("a production refused before dispatch is certain", async () => {
    const dir = scratch();
    const host = standIn((c) =>
      c.op === "produce"
        ? new HandoffError("operation.request-failed", "disk", false)
        : undefined,
    );
    const r = await cli(dir, ["batch", "--file", three(dir)], host.hosted);
    expect(r.json.jobs[0].error.uncertain).toBeUndefined();
    expect(host.ops()).toEqual(["realize", "produce"]);
  });

  test("a lost production reply is reported as uncertain and nothing follows", async () => {
    const dir = scratch();
    const host = standIn((c) =>
      c.op === "produce"
        ? new HandoffError("operation.host-lost", "gone", true)
        : undefined,
    );
    const r = await cli(dir, ["batch", "--file", three(dir)], host.hosted);
    expect(r.code).toBe(1);
    expect(r.json.jobs[0]).toMatchObject({
      status: "failed",
      error: { uncertain: true, output: join(dir, "a") },
    });
    expect(host.ops()).toEqual(["realize", "produce"]);
  });

  test("failures after publication keep the result and fail the invocation", async () => {
    const dir = scratch();
    const release = standIn((c) =>
      c.op === "release"
        ? refusal("lifecycle.close-failed", "stuck")
        : undefined,
    );
    const r = await cli(dir, ["batch", "--file", three(dir)], release.hosted);
    expect(r.code).toBe(1);
    expect(r.json.jobs[0].status).toBe("done");
    expect(r.json.jobs[0].result.production).toBeDefined();
    expect(r.json.jobs[1].status).toBe("not_started");
    expect(r.json.error.code).toBe("release.failed");

    const teardown = standIn(undefined, ["profile retained"]);
    const one = await cli(
      dir,
      ["produce", ...window240("pkg")],
      teardown.hosted,
    );
    expect(one.code).toBe(1);
    expect(one.json.ok).toBe(false);
    expect(one.json.error.code).toBe("host.cleanup");
    expect(one.json.cleanup.failures).toEqual(["profile retained"]);
    expect(one.json.result.production).toBeDefined();
  });

  test("cancellation stops before the next mutation", async () => {
    const dir = scratch();
    const cancel = new AbortController();
    const host = standIn((c) => {
      if (c.op === "produce") cancel.abort();
      return undefined;
    });
    const r = await cli(dir, ["batch", "--file", three(dir)], host.hosted, {
      interrupt: () => cancel.signal,
    });
    expect(r.code).toBe(1);
    expect(r.json.error.code).toBe("cancelled");
    expect(r.json.jobs[0].status).toBe("done");
    expect(host.ops()).toEqual(["realize", "produce"]);
  });
});

describe("the real owned host fails safely", () => {
  const runProfiles = () =>
    existsSync(TMP_ROOT)
      ? readdirSync(TMP_ROOT).filter((n) => n.startsWith("run-"))
      : [];
  const produce = async (env: Record<string, string>) => {
    const dir = scratch();
    let out = "";
    const code = await run(["produce", ...window240("pkg")], {
      cwd: dir,
      env,
      repoRoot,
      out: (t) => {
        out += t;
      },
    });
    return { dir, code, json: JSON.parse(out) };
  };

  test("a missing executable fails without output or profile", async () => {
    const before = runProfiles();
    const r = await produce({ BLOCKBENCH_EXE: "Z:\\no\\Blockbench.exe" });
    expect(r.code).toBe(1);
    expect(r.json.error.code).toBe("host.start");
    expect(r.json.error.message).toContain("not found");
    expect(readdirSync(r.dir)).toEqual([]);
    expect(runProfiles()).toEqual(before);
  });

  test("an executable that exits at once is reported and leaves no profile", async () => {
    const before = runProfiles();
    const r = await produce({
      BLOCKBENCH_EXE: "C:\\Windows\\System32\\whoami.exe",
    });
    expect(r.code).toBe(1);
    expect(r.json.error.message).toContain("exited early");
    expect(r.json.jobs).toBeUndefined();
    expect(readdirSync(r.dir)).toEqual([]);
    expect(runProfiles()).toEqual(before);
  }, 60_000);
});

describe("invocation ownership", () => {
  test("overlapping plugin builds do not replace or remove each other's bundle", async () => {
    const [a, b] = [scratch(), scratch()];
    const [first, second] = await Promise.all([
      buildProductPlugin(a),
      buildProductPlugin(b),
    ]);
    expect(first).not.toBe(second);
    const bytes = readFileSync(second, "utf8");
    expect(readFileSync(first, "utf8")).toBe(bytes);
    rmSync(a, { recursive: true, force: true });
    expect(readFileSync(second, "utf8")).toBe(bytes);
  });

  test("the product runtime does not import the test runner", () => {
    const files = readdirSync(join(repoRoot, "src"), { recursive: true })
      .map(String)
      .filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(20);
    for (const f of files)
      expect(readFileSync(join(repoRoot, "src", f), "utf8")).not.toContain(
        "bun:test",
      );
  });
});
