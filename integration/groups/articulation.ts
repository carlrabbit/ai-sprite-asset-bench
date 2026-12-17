/**
 * articulation: articulated physical assets and reference motion on the real editor. Sources are
 * the tracked reference productions. Expectations are written out from the authored dimensions, not
 * read back from the implementation.
 */
import { expect } from "bun:test";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { bundleOf } from "../../src/author/bundle";
import {
  composition,
  distanceBetween,
  drift,
  instance,
  type SampleData,
  segmentDrift,
  stanceSlip,
  worstResidual,
} from "../../src/author/index";
import { generatedDefinitions } from "../../src/author/origin";
import { selectDefinitions } from "../../src/author/select";
import { loadRegistry } from "../../src/authoring/registry";
import { assembleScene } from "../../src/authoring/scene";
import { wireForTarget } from "../../src/authoring/wire";
import { DiskSource, diskImporter } from "../../src/cli/disk";
import type { PreviewResult } from "../../src/plugin/operations";
import { cameraBasis, project } from "../../src/preview/camera";
import { decodeApng } from "../../tests/support/apng";
import { decodePng, fromBase64, pixelAt } from "../../tests/support/png";
import { type GroupContext, op, realizeOk } from "../context";
import { ROOT } from "../host";
import { MOTION_REVIEW_DIR } from "../review";
import { sceneOf } from "../scene";
import { call, callOk, connectServer, startBridge, stopBridge } from "./mcp";
import {
  expectClosedPackage,
  produceOk,
  readPackage,
  recomposePixel,
} from "./production";

const P = "productions/motion_reference";
const PROFILE = "motion_review";
// the profile's declared scale and elevation, stated again as the test's own expectation
const PPU = 80;
const ELEVATION = 25;

type Target = {
  kind: "asset" | "composition";
  id: string;
  animation?: string;
};
type Scene = ReturnType<typeof sceneOf>;

async function realizeScene(ctx: GroupContext, s: Scene, target: Target) {
  const wire = s.wire && wireForTarget(s.wire, s.bundle, target);
  const r = await realizeOk(ctx.page, {
    bundle: s.bundle,
    target,
    ...(wire ? { authoring: wire } : {}),
    replace: true,
  });
  return r.summary.key;
}

type Sample = SampleData & {
  ik: { chain: string; instance: string; error: number; status: string }[];
};
async function sample(
  ctx: GroupContext,
  key: string,
  times: readonly number[],
): Promise<Sample[]> {
  const ev = await op<{ ok: boolean; samples: Sample[]; failure?: unknown }>(
    ctx.page,
    "evaluate",
    { key, times, inspect: { joints: "all" } },
  );
  if (!ev.ok) throw new Error(JSON.stringify(ev.failure));
  return ev.samples;
}

const grid = (duration: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => (duration * i) / n);

const only = (s: Sample) => s.instances[0] as Sample["instances"][number];
const anchor = (s: Sample, name: string, inst?: string) => {
  const i = inst ? s.instances.find((x) => x.name === inst) : only(s);
  const a = i?.anchors.find((x) => x.name === name);
  if (!a) throw new Error(`no anchor ${name}`);
  return a.position as readonly [number, number, number];
};
const joint = (s: Sample, name: string) => {
  const j = only(s).joints?.find((x) => x.name === name);
  if (!j) throw new Error(`no joint ${name}`);
  return j.position as readonly [number, number, number];
};
const near = (
  a: readonly number[],
  b: readonly number[],
  eps = 1e-3,
  label = "",
) => {
  const d = Math.hypot(...a.map((v, i) => v - (b[i] as number)));
  if (!(d <= eps))
    throw new Error(`${label}: [${a}] vs expected [${b}] (off ${d} m)`);
};
const unsatisfied = (samples: readonly Sample[]) =>
  samples.flatMap((s) =>
    s.ik
      .filter((o) => o.status !== "satisfied")
      .map((o) => `${s.time}:${o.chain}`),
  );

/** World bounds (m) of all cubes under one group of the realized project. */
const groupBounds = (ctx: GroupContext, name: string) =>
  ctx.page.evaluate((n) => {
    const g = globalThis as unknown as {
      Canvas: { scene: { updateMatrixWorld(f: boolean): void } };
      THREE: typeof import("three");
      Group: { all: { name: string; children: unknown[] }[] };
    };
    g.Canvas.scene.updateMatrixWorld(true);
    const lo = [1e9, 1e9, 1e9];
    const hi = [-1e9, -1e9, -1e9];
    type Node = {
      children?: unknown[];
      mesh?: import("three").Mesh;
    };
    const visit = (node: Node) => {
      for (const c of (node.children ?? []) as Node[]) visit(c);
      const mesh = node.children ? undefined : node.mesh;
      const geo = mesh?.geometry;
      if (!mesh || !geo) return;
      const pos = geo.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const v = new g.THREE.Vector3()
          .fromBufferAttribute(pos, i)
          .applyMatrix4(mesh.matrixWorld);
        for (const [k, x] of [v.x, v.y, v.z].entries()) {
          lo[k] = Math.min(lo[k] as number, x / 16);
          hi[k] = Math.max(hi[k] as number, x / 16);
        }
      }
    };
    const found = g.Group.all.filter((x) => x.name.endsWith(`/${n}`));
    if (found.length !== 1)
      throw new Error(
        `group ${n}: ${found.length} of ${g.Group.all.map((x) => x.name)}`,
      );
    visit(found[0] as Node);
    return { lo, hi };
  }, name);

const previewOk = async (ctx: GroupContext, req: Record<string, unknown>) => {
  const r = await op<PreviewResult>(ctx.page, "preview", req);
  if (!r.ok) throw new Error(JSON.stringify(r.failure));
  return r.preview;
};

/** The pixel of a view that shows an asset-space point (m). */
function pixelOf(
  view: { azimuth: number; offset: readonly [number, number] },
  point: readonly [number, number, number],
): [number, number] {
  const { x, y } = project(
    point,
    [0, 0, 0],
    cameraBasis(view.azimuth, ELEVATION),
    PPU,
  );
  return [Math.floor(x) - view.offset[0], Math.floor(y) - view.offset[1]];
}

const CLI_TOKEN = "t0ken-for-tests-only-0123456789abcdef";

interface Reference {
  readonly name: string;
  readonly source: string;
  readonly target: readonly string[];
  readonly clip: string;
  readonly views: readonly string[];
  /** Times of the contact sheet and the single view it shows. */
  readonly sheet: readonly number[];
  readonly sheetView: string;
}
const spread = (duration: number): number[] =>
  Array.from(
    { length: 8 },
    (_, i) => Math.round((duration * i * 1e4) / 7) / 1e4,
  );
const loopSpread = (duration: number): number[] =>
  Array.from(
    { length: 8 },
    (_, i) => Math.round((duration * i * 1e4) / 8) / 1e4,
  );
const asset = (
  name: string,
  source: string,
  key: string,
  clip: string,
  views: readonly string[],
  sheet: readonly number[],
): Reference => ({
  name,
  source,
  target: ["--asset", key, "--animation", clip],
  clip,
  views,
  sheet,
  sheetView: views[0] as string,
});

export const REFERENCES: readonly Reference[] = [
  asset(
    "humanoid-run",
    "productions/m0018/run",
    "worker",
    "humanoid_run",
    ["side", "oblique", "front"],
    loopSpread(0.72),
  ),
  {
    name: "gondola-incident",
    source: "productions/m0018/incident",
    target: ["--composition", "m0018_gondola_incident"],
    clip: "m0018_gondola_incident",
    views: ["side", "oblique"],
    sheet: spread(2.2),
    sheetView: "side",
  },
  asset(
    "humanoid-walk",
    "humanoid",
    "worker",
    "humanoid_walk",
    ["side", "oblique", "front"],
    loopSpread(1),
  ),
  asset(
    "visitor-walk",
    "humanoid",
    "visitor",
    "humanoid_walk",
    ["side", "oblique"],
    loopSpread(1),
  ),
  asset(
    "humanoid-reach",
    "humanoid",
    "worker",
    "humanoid_reach",
    ["side", "oblique"],
    spread(1.2),
  ),
  asset(
    "humanoid-breathe",
    "humanoid",
    "worker",
    "humanoid_breathe",
    ["side", "front"],
    loopSpread(3),
  ),
  asset(
    "quadruped-walk",
    "quadruped",
    "dog",
    "quadruped_walk",
    ["side", "oblique", "front"],
    loopSpread(1.1),
  ),
  asset(
    "cupboard-open90",
    "doors",
    "cabinet",
    "door_open90",
    ["oblique", "front"],
    spread(0.9),
  ),
  asset(
    "cupboard-close90",
    "doors",
    "cabinet",
    "door_close90",
    ["oblique"],
    spread(0.9),
  ),
  asset(
    "sliding-door-open",
    "doors",
    "slider",
    "slide_open",
    ["front", "oblique"],
    spread(0.9),
  ),
  asset(
    "sliding-door-close",
    "doors",
    "slider",
    "slide_close",
    ["front"],
    spread(0.9),
  ),
  {
    name: "cupboard-interaction",
    source: "interaction",
    target: ["--composition", "cupboard_interaction"],
    clip: "cupboard_interaction",
    views: ["oblique", "side"],
    sheet: [0, 0.45, 0.75, 1.15, 1.55, 1.75, 2.1, 2.4],
    sheetView: "oblique",
  },
];

/** One ordinary source command of the CLI against the running bridge. */
async function cli(
  port: number,
  args: readonly string[],
): Promise<Record<string, unknown>> {
  const p = Bun.spawn([process.execPath, "run", "scripts/asset.ts", ...args], {
    cwd: ROOT,
    env: {
      ...process.env,
      AI_SPRITE_BRIDGE_PORT: String(port),
      AI_SPRITE_BRIDGE_TOKEN: CLI_TOKEN,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  if ((await p.exited) !== 0)
    throw new Error(
      `asset ${args.join(" ")}: ${stdout.slice(0, 2000)}${stderr}`,
    );
  expect(stdout).not.toContain(CLI_TOKEN);
  return JSON.parse(stdout) as Record<string, unknown>;
}

async function produceReference(
  ctx: GroupContext,
  r: Reference,
): Promise<void> {
  const port = await startBridge(ctx, CLI_TOKEN);
  try {
    const source = `${r.source.includes("/") ? r.source : `${P}/${r.source}`}.ts`;
    const key = `ref-${r.name}`;
    const apngDir = join(MOTION_REVIEW_DIR, "apng");
    const sheetDir = join(MOTION_REVIEW_DIR, "sheets");
    const packageDir = join(MOTION_REVIEW_DIR, "packages", r.name);
    const profile = ["--profile", PROFILE];
    await cli(port, ["resolve", "--source", source, ...r.target.slice(0, 2)]);
    await cli(port, ["realize", "--source", source, ...r.target, "--key", key]);
    const evaluated = (await cli(port, [
      "evaluate",
      "--key",
      key,
      "--times",
      r.sheet.join(","),
    ])) as {
      evaluation: { samples: { ik: { error: number; status: string }[] }[] };
    };
    const ik = evaluated.evaluation.samples.flatMap((s) => s.ik);
    expect(ik.filter((o) => o.status !== "satisfied")).toEqual([]);
    const animated = (await cli(port, [
      "preview",
      "--key",
      key,
      "--out",
      join(apngDir, `${r.name}.apng`),
      "--animate",
      ...profile,
      "--views",
      r.views.join(","),
    ])) as {
      animations: {
        file: string;
        view: string;
        width: number;
        height: number;
        offset: number[];
        timing: {
          fps: number;
          loop: boolean;
          playSeconds: number;
          maxErrorSeconds: number;
          frames: { time: number }[];
        };
      }[];
    };
    for (const a of animated.animations) {
      const file = decodeApng(await readFile(a.file));
      expect(file.frames.length).toBe(a.timing.frames.length);
      expect([file.width, file.height]).toEqual([a.width, a.height]);
      expect(file.plays).toBe(a.timing.loop ? 0 : 1);
      expect(file.frames.reduce((n, f) => n + f.delay, 0)).toBeCloseTo(
        a.timing.playSeconds,
        6,
      );
      // something moves
      expect(
        new Set(
          file.frames.map((f) => Buffer.from(f.image.data).toString("base64")),
        ).size,
      ).toBeGreaterThan(1);
    }
    // an existing animation is never replaced implicitly
    const written = await readFile(animated.animations[0]?.file as string);
    await expect(
      cli(port, [
        "preview",
        "--key",
        key,
        "--out",
        join(apngDir, `${r.name}.apng`),
        "--animate",
        ...profile,
        "--views",
        r.views.join(","),
      ]),
    ).rejects.toThrow(/preview\.output-exists/);
    expect(
      (await readFile(animated.animations[0]?.file as string)).equals(written),
    ).toBe(true);
    const sheet = join(sheetDir, `${r.name}.png`);
    await cli(port, [
      "preview",
      "--key",
      key,
      "--out",
      sheet,
      ...profile,
      "--views",
      r.sheetView,
      "--times",
      r.sheet.join(","),
      "--sheet",
      "--no-views",
    ]);
    expect(
      decodePng(new Uint8Array(await readFile(sheet))).width,
    ).toBeGreaterThan(8);
    await mkdir(join(MOTION_REVIEW_DIR, "packages"), { recursive: true });
    await cli(port, ["produce", "--key", key, ...profile, "--out", packageDir]);
    const pkg = await readPackage(packageDir);
    await expectClosedPackage(pkg);
    await cli(port, ["release", "--key", key]);

    const rel = (f: string) =>
      f.slice(MOTION_REVIEW_DIR.length + 1).replaceAll("\\", "/");
    await writeFile(
      join(MOTION_REVIEW_DIR, "checks", `${r.name}.json`),
      `${JSON.stringify(
        {
          name: r.name,
          source: `${source}`,
          target: r.target.join(" "),
          clip: r.clip,
          profile: PROFILE,
          animations: animated.animations.map((a) => ({
            view: a.view,
            file: rel(a.file),
            width: a.width,
            height: a.height,
            offset: a.offset,
            frames: a.timing.frames.length,
            fps: a.timing.fps,
            loop: a.timing.loop,
            seconds: a.timing.playSeconds,
            timing_error_seconds: a.timing.maxErrorSeconds,
          })),
          contact_sheet: {
            file: rel(sheet),
            view: r.sheetView,
            times: r.sheet,
          },
          package: {
            frames: pkg.manifest.frames.length,
            directions: pkg.manifest.directions.length,
            layers: pkg.manifest.layers.length,
          },
          max_ik_residual_m: ik.length
            ? Math.max(...ik.map((o) => o.error))
            : null,
        },
        null,
        2,
      )}\n`,
    );
  } finally {
    await stopBridge(ctx);
  }
}

/** Two modules that both call their asset `crate`, and a scene instancing one of them twice. */
function sameKeySources(): Record<string, string> {
  const crate = (width: number, body: string, mark: string): string =>
    `import { defineModel, physicalAsset, string } from "ai-sprite-asset-bench/author";
const box = defineModel({ tone: string({ default: "${body}" }) }, (p) => ({
  pieces: [{ key: "slab", sizeCm: [${width}, 10, 4], material: p.tone }],
  regions: [{ id: "face", kind: "planar_region", role: "panel_surface",
    positionCm: [0, 0, 4], sizeCm: [${width}, 10], stepCm: 1 }],
  effects: [{ region: "face", use: "detailing.pattern",
    parameters: { kind: "fill", rect_cm: [1, 1, 6, 9], color: "${mark}" } }],
}));
export const item = physicalAsset({ key: "crate", model: box });
`;
  return {
    "a.ts": crate(20, "#804020", "#FF0000"),
    "b.ts": crate(30, "#204080", "#00FF00"),
    "scene.ts": `import { composition, instance, production } from "ai-sprite-asset-bench/author";
import { item as a } from "./a";
import { item as b } from "./b";
export const both = composition({ key: "both", duration: 1, instances: [
  instance("a1", a), instance("a2", a, { position: [0.5, 0, 0] }),
  instance("b1", b, { position: [1, 0, 0] }),
] });
export const crates = production({ key: "crates", elevation: ${ELEVATION},
  views: [{ name: "front", azimuth: 0 }], pixelsPerUnit: ${PPU}, fps: 10,
  depthRange: [-4, 4], lightingSpace: "world", ambient: 1, channels: ["color"] });
`,
  };
}

export async function articulation(ctx: GroupContext): Promise<void> {
  const out = join(MOTION_REVIEW_DIR, "checks");
  await rm(MOTION_REVIEW_DIR, {
    recursive: true,
    force: true,
    maxRetries: 3,
  });
  await mkdir(out, { recursive: true });
  const doors = sceneOf([`${P}/doors.ts`]);
  const humanoid = sceneOf([`${P}/humanoid.ts`]);
  const dogScene = sceneOf([`${P}/quadruped.ts`]);
  const interaction = sceneOf([`${P}/interaction.ts`]);

  await ctx.scenario(
    "articulation",
    "hinge and slide: native corners and anchors against analytic values",
    async () => {
      const key = await realizeScene(ctx, doors, {
        kind: "asset",
        id: "cabinet",
        animation: "door_open90",
      });
      const times = grid(0.9, 12);
      const s = await sample(ctx, key, times);
      for (const x of s) {
        near(joint(x, "hinge"), [-0.36, 0, 0.225], 1e-6, "hinge pivot fixed");
        near(joint(x, "root"), [0, 0, 0], 1e-6, "frame fixed");
        // the wrist contact keeps its distance from the hinge line
        const w = anchor(x, "wrist_contact");
        expect(Math.hypot(w[0] + 0.36, w[2] - 0.225)).toBeCloseTo(
          Math.hypot(0.66, 0.075),
          6,
        );
      }
      // rest: the leaf spans x -36..36, its front (with the handle) 23..28 cm
      await op(ctx.page, "setTime", { key, time: 0 });
      const shut = await groupBounds(ctx, "hinge");
      near(shut.lo, [-0.36, 0.04, 0.23], 1e-6, "closed min");
      near(shut.hi, [0.36, 0.86, 0.28], 1e-6, "closed max");
      near(anchor(s[0] as Sample, "handle"), [0.3, 0.8, 0.26], 1e-6, "handle");
      // quarter turn about the hinge: (x, z) relative to it becomes (-z, x)
      await op(ctx.page, "setTime", { key, time: 0.9 });
      const open = await groupBounds(ctx, "hinge");
      near(open.lo, [-0.415, 0.04, 0.225], 1e-6, "open min");
      near(open.hi, [-0.365, 0.86, 0.945], 1e-6, "open max");
      near(
        anchor(s.at(-1) as Sample, "handle"),
        [-0.395, 0.8, 0.885],
        1e-6,
        "open handle",
      );

      const slide = await realizeScene(ctx, doors, {
        kind: "asset",
        id: "slider",
        animation: "slide_open",
      });
      const t = await sample(ctx, slide, grid(0.9, 12));
      const from = anchor(t[0] as Sample, "pull");
      let last = 0;
      for (const x of t) {
        const p = anchor(x, "pull");
        near([p[1], p[2]], [from[1], from[2]], 1e-6, "slide axis");
        expect(p[0] - from[0]).toBeGreaterThanOrEqual(last - 1e-9);
        last = p[0] - from[0];
        near(joint(x, "root"), [0, 0, 0], 1e-6, "frame fixed");
      }
      expect(last).toBeCloseTo(0.88, 6);
    },
  );

  await ctx.scenario(
    "articulation",
    "walks, reach and breathing: contacts, lengths, phase and seam",
    async () => {
      const report: Record<string, unknown> = {};
      const walkKey = await realizeScene(ctx, humanoid, {
        kind: "asset",
        id: "worker",
        animation: "humanoid_walk",
      });
      const walk = await sample(ctx, walkKey, grid(1, 100));
      expect(unsatisfied(walk)).toEqual([]);
      const speed = 0.4 / 0.62;
      const legs = ["left", "right"].flatMap((side) => [
        [`${side}_thigh`, `${side}_shin`] as const,
        [`${side}_shin`, `${side}_foot`] as const,
      ]);
      const stretch = segmentDrift(walk, "worker", legs);
      expect(stretch).toBeLessThan(1e-6);
      let slip = 0;
      let lowest = 1;
      let clearance = 0;
      for (const [side, offset] of [
        ["left", 0],
        ["right", 0.5],
      ] as const) {
        const track = walk.map((s) => ({
          time: s.time,
          position: anchor(s, `${side}_sole`),
        }));
        const stance = track.filter(
          (k) => (k.time + offset) % 1 <= 0.62 && k.time < 1,
        );
        // contiguous pieces of the stance (the right foot's wraps around the seam)
        const pieces = stance.reduce<(typeof stance)[]>((acc, k) => {
          const run = acc.at(-1);
          if (run && k.time - (run.at(-1)?.time ?? 0) < 0.015) run.push(k);
          else acc.push([k]);
          return acc;
        }, []);
        for (const run of pieces) slip = Math.max(slip, stanceSlip(run, speed));
        for (const k of stance)
          expect(Math.abs(k.position[1])).toBeLessThan(2e-3);
        lowest = Math.min(lowest, ...track.map((k) => k.position[1]));
        clearance = Math.max(clearance, ...track.map((k) => k.position[1]));
        // soles stay level
        for (const s of walk) {
          const toe = anchor(s, `${side}_toe_tip`);
          expect(Math.abs(toe[1] - anchor(s, `${side}_sole`)[1])).toBeLessThan(
            2e-3,
          );
        }
      }
      expect(slip).toBeLessThan(6e-3);
      expect(lowest).toBeGreaterThan(-2e-3);
      expect(clearance).toBeGreaterThan(0.09);
      // right leg is the left leg half a cycle later
      for (let i = 0; i < 50; i += 5) {
        const l = anchor(walk[(i + 50) % 100] as Sample, "left_sole");
        const r = anchor(walk[i] as Sample, "right_sole");
        near([r[1], r[2]], [l[1], l[2]], 2e-3, `phase ${i}`);
      }
      for (const s of walk) near(joint(s, "root"), [0, 0, 0], 1e-9, "root");
      const seam = (all: Sample[]) =>
        Math.max(
          ...(only(all[0] as Sample).joints ?? []).map((j) =>
            distanceBetween(
              j.position,
              joint(all.at(-1) as Sample, j.name as string),
            ),
          ),
        );
      expect(seam(walk)).toBeLessThan(1e-6);
      report.humanoid_walk = {
        nominal_speed_m_s: speed,
        max_stance_slip_m: slip,
        max_segment_stretch_m: stretch,
        lowest_sole_m: lowest,
        max_clearance_m: clearance,
        max_ik_residual_m: Math.max(
          ...["left_leg", "right_leg"].map((chain) =>
            worstResidual(walk, { instance: "worker", chain }),
          ),
        ),
        seam_m: seam(walk),
      };

      const dogKey = await realizeScene(ctx, dogScene, {
        kind: "asset",
        id: "dog",
        animation: "quadruped_walk",
      });
      const dog = await sample(ctx, dogKey, grid(1.1, 110));
      expect(unsatisfied(dog)).toEqual([]);
      const dogSpeed = 0.26 / (0.65 * 1.1);
      let dogSlip = 0;
      let dogLow = 1;
      let dogHigh = 0;
      for (const [foot, offset] of [
        ["left_hind", 0],
        ["left_fore", -0.25],
        ["right_hind", -0.5],
        ["right_fore", -0.75],
      ] as const) {
        const track = dog.slice(0, -1).map((s) => ({
          time: s.time,
          position: anchor(s, `${foot}_sole`),
        }));
        let run: typeof track = [];
        for (const k of track) {
          const phase = (((k.time / 1.1 + offset) % 1) + 1) % 1;
          dogLow = Math.min(dogLow, k.position[1]);
          dogHigh = Math.max(dogHigh, k.position[1]);
          if (phase <= 0.65) {
            expect(Math.abs(k.position[1])).toBeLessThan(2e-3);
            if (run.length && k.time - (run.at(-1)?.time ?? 0) > 0.015)
              run = [];
            run.push(k);
            if (run.length > 1)
              dogSlip = Math.max(dogSlip, stanceSlip(run, dogSpeed));
          } else run = [];
        }
      }
      const dogLegs = ["left", "right"].flatMap((side) => [
        [`${side}_fore_upper`, `${side}_fore_lower`] as const,
        [`${side}_fore_lower`, `${side}_fore_paw`] as const,
        [`${side}_hind_thigh`, `${side}_hind_shin`] as const,
        [`${side}_hind_shin`, `${side}_hind_hock`] as const,
        [`${side}_hind_hock`, `${side}_hind_paw`] as const,
      ]);
      expect(dogSlip).toBeLessThan(6e-3);
      expect(dogLow).toBeGreaterThan(-2e-3);
      expect(dogHigh).toBeGreaterThan(0.055);
      expect(segmentDrift(dog, "dog", dogLegs)).toBeLessThan(1e-6);
      expect(seam(dog)).toBeLessThan(1e-6);
      // bend directions: hock behind the stifle, stifle ahead of the hip, elbow behind the paw
      for (const s of dog)
        for (const side of ["left", "right"]) {
          expect(joint(s, `${side}_hind_shin`)[2]).toBeGreaterThan(
            joint(s, `${side}_hind_hock`)[2],
          );
          const knee = joint(s, `${side}_hind_shin`);
          const hip = joint(s, `${side}_hind_thigh`);
          const hock = joint(s, `${side}_hind_hock`);
          const along = (knee[1] - hip[1]) / (hock[1] - hip[1]);
          expect(knee[2]).toBeGreaterThan(hip[2] + along * (hock[2] - hip[2]));
        }
      report.quadruped_walk = {
        nominal_speed_m_s: dogSpeed,
        max_stance_slip_m: dogSlip,
        lowest_sole_m: dogLow,
        max_clearance_m: dogHigh,
        seam_m: seam(dog),
      };

      const reachKey = await realizeScene(ctx, humanoid, {
        kind: "asset",
        id: "worker",
        animation: "humanoid_reach",
      });
      const reach = await sample(ctx, reachKey, [0, 0.2, 0.6, 0.85, 1, 1.2]);
      expect(unsatisfied(reach)).toEqual([]);
      const targets = [
        [-0.22, 0.88, 0.02],
        [-0.24, 0.98, 0.12],
        [-0.25, 1.14, 0.42],
        [-0.25, 1.14, 0.42],
        [-0.25, 1.14, 0.42],
        [-0.25, 1.14, 0.42],
      ];
      reach.forEach((s, i) => {
        near(anchor(s, "right_wrist"), targets[i] as number[], 1.5e-3, `${i}`);
        near(joint(s, "root"), [0, 0, 0], 1e-9, "root");
        near(anchor(s, "left_sole"), [0.1, 0, 0.04], 1e-6, "feet");
      });
      report.humanoid_reach = {
        endpoint_error_m: distanceBetween(
          anchor(reach.at(-1) as Sample, "right_wrist"),
          targets[5] as never,
        ),
      };

      const breatheKey = await realizeScene(ctx, humanoid, {
        kind: "asset",
        id: "worker",
        animation: "humanoid_breathe",
      });
      const breath = await sample(ctx, breatheKey, grid(3, 30));
      const chest = drift(breath.map((s) => anchor(s, "head_look")));
      expect(chest).toBeGreaterThan(2e-3);
      expect(chest).toBeLessThan(3e-2);
      expect(seam(breath)).toBeLessThan(1e-6);
      for (const s of breath) near(joint(s, "root"), [0, 0, 0], 1e-9, "root");
      report.humanoid_breathe = { head_travel_m: chest, seam_m: seam(breath) };
      await Bun.write(
        join(out, "motion.json"),
        `${JSON.stringify(report, null, 2)}\n`,
      );
    },
  );

  await ctx.scenario(
    "articulation",
    "cupboard interaction: follow window, planted feet, random access",
    async () => {
      const key = await realizeScene(ctx, interaction, {
        kind: "composition",
        id: "cupboard_interaction",
      });
      const times = [0, 0.45, 0.75, 0.95, 1.15, 1.35, 1.55, 1.75, 2.4];
      const s = await sample(ctx, key, times);
      expect(unsatisfied(s)).toEqual([]);
      const gap = (x: Sample) =>
        distanceBetween(
          anchor(x, "left_wrist", "actor"),
          anchor(x, "wrist_contact", "cabinet"),
        );
      // analytic closed and opened contact positions in the scene
      near(
        anchor(s[2] as Sample, "wrist_contact", "cabinet"),
        [-0.3, 0.8, 0.42],
      );
      const a = (35 * Math.PI) / 180;
      near(anchor(s[6] as Sample, "wrist_contact", "cabinet"), [
        0.36 - 0.66 * Math.cos(a) + 0.075 * Math.sin(a),
        0.8,
        0.495 - 0.66 * Math.sin(a) - 0.075 * Math.cos(a),
      ]);
      const inside = s.filter((x) => x.time >= 0.75 && x.time <= 1.55);
      expect(Math.max(...inside.map(gap))).toBeLessThan(1.5e-3);
      expect(gap(s[1] as Sample)).toBeGreaterThan(0.05);
      expect(gap(s[7] as Sample)).toBeGreaterThan(0.05);
      for (const side of ["left", "right"]) {
        const soles = s.map((x) => anchor(x, `${side}_sole`, "actor"));
        expect(drift(soles)).toBeLessThan(1.5e-3);
        expect(Math.abs(soles[0]?.[1] ?? 1)).toBeLessThan(1e-3);
      }
      const shuffled = await sample(ctx, key, [1.55, 0.45, 2.4, 0.75]);
      for (const x of shuffled) {
        const want = s.find((y) => y.time === x.time) as Sample;
        near(
          anchor(x, "left_wrist", "actor"),
          anchor(want, "left_wrist", "actor"),
          1e-9,
          "random access",
        );
      }
      await Bun.write(
        join(out, "interaction.json"),
        `${JSON.stringify({ max_follow_gap_m: Math.max(...inside.map(gap)), gap_before_m: gap(s[1] as Sample), gap_after_m: gap(s[7] as Sample) }, null, 2)}\n`,
      );
    },
  );

  await ctx.scenario(
    "articulation",
    "paint follows the moving leaf; partitions keep matching color and depth",
    async () => {
      const key = await realizeScene(ctx, doors, {
        kind: "asset",
        id: "cabinet",
        animation: "door_open35",
      });
      const preview = await previewOk(ctx, {
        key,
        mode: "profile",
        profile: PROFILE,
        views: ["front"],
        times: [0, 0.8],
      });
      /** A point of the leaf face (cm from the hinge) with the leaf opened by `deg`. */
      const onLeaf = (
        x: number,
        y: number,
        deg: number,
      ): [number, number, number] => {
        const a = (deg * Math.PI) / 180;
        const z = 3.5;
        return [
          (-36 + x * Math.cos(a) - z * Math.sin(a)) / 100,
          y / 100,
          (22.5 + x * Math.sin(a) + z * Math.cos(a)) / 100,
        ];
      };
      const ratio = (t: number, x: number, y: number) => {
        const view = preview.views[t] as (typeof preview.views)[number];
        const png = decodePng(fromBase64(view.png as string));
        const [px, py] = pixelOf(view, onLeaf(x, y, t === 0 ? 0 : 35));
        const [r, g, b, alpha] = pixelAt(png, px, py);
        expect(alpha).toBe(255);
        return { br: b / r, gr: g / r };
      };
      const of = (hex: string) => {
        const n = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16);
        return { br: n(5) / n(1), gr: n(3) / n(1) };
      };
      for (const t of [0, 1]) {
        // the worn patch spans x 6..22, y 12..22 cm of the cupboard (leaf 8..18 above y 4)
        const wear = ratio(t, 14, 17);
        const wood = ratio(t, 32, 17);
        expect(wear.br).toBeCloseTo(of("#D9B98F").br, 1);
        expect(wear.br).toBeGreaterThan(wood.br + 0.05);
        expect(wood.br).toBeCloseTo(of("#B68D65").br, 1);
      }

      const dir = join(out, "cabinet-open35");
      await produceOk(ctx, { key, profile: PROFILE, outputDir: dir });
      const pkg = await readPackage(dir);
      await expectClosedPackage(pkg);
      const m = pkg.manifest;
      const carcass = m.layers.find((l) => l.id.includes("carcass"))?.id;
      const leaf = m.layers.find((l) => l.id.includes("leaf"))?.id;
      expect(carcass && leaf).toBeTruthy();
      const series = async (layer: string, d: number) =>
        Promise.all(
          m.sprites
            .filter((x) => x.layerId === layer && x.directionIndex === d)
            .map(async (x) =>
              x.colorPath && x.depthPath
                ? `${x.offset}|${(await pkg.bytes(x.colorPath)).toString("base64")}|${(await pkg.bytes(x.depthPath)).toString("base64")}`
                : "empty",
            ),
        );
      for (let d = 0; d < m.directions.length; d++) {
        expect(new Set(await series(carcass as string, d)).size).toBe(1);
        expect(new Set(await series(leaf as string, d)).size).toBeGreaterThan(
          1,
        );
      }
    },
  );

  await ctx.scenario(
    "articulation",
    "two appearances share rig and clips without bleed; preview equals production",
    async () => {
      const library = join(ROOT, "library");
      const selected = selectDefinitions(
        ROOT,
        [join(ROOT, P, "humanoid.ts")],
        ROOT,
        "workspace/",
        library,
      );
      const asset = (key: string) => {
        const found = selected.physical.find((a) => a.key === key);
        if (!found) throw new Error(`no physical asset ${key}`);
        return found;
      };
      // built by this test, not by a source module: declared as generated
      const pair = generatedDefinitions(() =>
        composition({
          key: "pair",
          duration: 1,
          instances: [
            instance("a", asset("worker"), { position: [-0.6, 0, 0] }),
            instance("b", asset("visitor"), { position: [0.6, 0, 0] }),
          ],
        }),
      );
      const scene = assembleScene(
        loadRegistry(new DiskSource(library), diskImporter(library)),
        {
          bundles: [
            ...selected.bundles,
            bundleOf("workspace", [pair], { locate: selected.locate }),
          ],
          physical: selected.physical,
          locate: selected.locate,
        },
      );
      const key = await realizeScene(ctx, scene, {
        kind: "composition",
        id: "pair",
      });
      const preview = await previewOk(ctx, {
        key,
        mode: "profile",
        profile: PROFILE,
        views: ["front"],
      });
      const view = preview.views[0] as (typeof preview.views)[number];
      const png = decodePng(fromBase64(view.png as string));
      // the plain right side of each chest (the badge is on the left)
      const chest = (x: number) =>
        pixelOf(view, [x - 0.09, 1.3, 0.11] as const);
      const [wx, wy] = chest(-0.6);
      const [vx, vy] = chest(0.6);
      const green = pixelAt(png, wx, wy);
      const navy = pixelAt(png, vx, vy);
      expect(green[1]).toBeGreaterThan(green[2] + 5);
      expect(navy[2]).toBeGreaterThan(navy[1] + 5);
      // the badge is on each figure's own left chest, in its own color
      const badge = (x: number) =>
        pixelAt(png, ...pixelOf(view, [x + 0.085, 1.355, 0.11]));
      expect(badge(-0.6)[0]).toBeGreaterThan(badge(-0.6)[2] + 20);
      expect(badge(0.6)[2]).toBeGreaterThan(badge(0.6)[0]);

      const dir = join(out, "pair");
      await produceOk(ctx, { key, profile: PROFILE, outputDir: dir });
      const pkg = await readPackage(dir);
      await expectClosedPackage(pkg);
      const front = pkg.manifest.directions.findIndex(
        (d) => d.name === "front",
      );
      let compared = 0;
      for (let y = 0; y < png.height; y += 3)
        for (let x = 0; x < png.width; x += 3) {
          const p = pixelAt(png, x, y);
          const q = await recomposePixel(
            pkg,
            0,
            front,
            x + view.offset[0],
            y + view.offset[1],
          );
          expect(q === null).toBe(p[3] === 0);
          if (q) {
            expect(q.rgb).toEqual(p.slice(0, 3));
            compared++;
          }
        }
      expect(compared).toBeGreaterThan(100);
    },
  );

  await ctx.scenario(
    "articulation",
    "equal local keys of two sources keep their own geometry and appearance",
    async () => {
      const dir = join(out, "same-key");
      await mkdir(dir, { recursive: true });
      for (const [name, text] of Object.entries(sameKeySources()))
        await writeFile(join(dir, name), text);
      const library = join(ROOT, "library");
      const selected = selectDefinitions(
        dir,
        ["scene.ts"],
        dir,
        "workspace/",
        library,
      );
      const scene = assembleScene(
        loadRegistry(new DiskSource(library), diskImporter(library)),
        {
          bundles: selected.bundles,
          physical: selected.physical,
          locate: selected.locate,
        },
      );
      const key = await realizeScene(ctx, scene, {
        kind: "composition",
        id: "both",
      });
      const preview = await previewOk(ctx, {
        key,
        mode: "profile",
        profile: "crates",
        views: ["front"],
      });
      const view = preview.views[0] as (typeof preview.views)[number];
      const png = decodePng(fromBase64(view.png as string));
      // a point of the front face, x and y in cm from the instance origin
      const at = (instanceX: number, x: number, y: number) =>
        pixelAt(
          png,
          ...pixelOf({ ...view, azimuth: 0 }, [
            instanceX + x / 100,
            y / 100,
            0.04,
          ]),
        );
      for (const x of [0, 0.5]) {
        // both instances of the first source: brown box, red mark
        const [r, g, b] = at(x, 15, 5);
        expect(r > g && g > b).toBe(true);
        const mark = at(x, 3.5, 5);
        expect(mark[0]).toBeGreaterThan(mark[1] + mark[2] + 60);
      }
      // the namesake: wider blue box, green mark
      const [r, g, b] = at(1, 25, 5);
      expect(b > g && g > r).toBe(true);
      const mark = at(1, 3.5, 5);
      expect(mark[1]).toBeGreaterThan(mark[0] + mark[2] + 60);
      expect(at(0, 25, 5)[3]).toBe(0);
    },
  );

  await ctx.scenario(
    "articulation",
    "animated preview: registered frames equal timed renders; editor state kept",
    async () => {
      const key = await realizeScene(ctx, humanoid, {
        kind: "asset",
        id: "worker",
        animation: "humanoid_walk",
      });
      await op(ctx.page, "setTime", { key, time: 0.3 });
      const pose = () =>
        ctx.page.evaluate(() =>
          (
            globalThis as unknown as {
              Group: {
                all: { name: string; mesh: { matrixWorld: unknown } }[];
              };
            }
          ).Group.all.map(
            (g) =>
              `${g.name}:${JSON.stringify((g.mesh.matrixWorld as { elements: number[] }).elements.map((v) => Math.round(v * 1e6)))}`,
          ),
        );
      const before = await pose();
      for (const loop of [true, false]) {
        const anim = await previewOk(ctx, {
          key,
          mode: "profile",
          profile: PROFILE,
          views: ["side"],
          animate: loop ? {} : { from: 0.25, to: 0.75, fps: 10, loop: false },
        });
        const a = anim.animations?.[0];
        if (!a) throw new Error("no animation");
        const file = decodeApng(fromBase64(a.apng));
        expect(file.plays).toBe(loop ? 0 : 1);
        expect(file.frames.length).toBe(loop ? 16 : 6);
        expect(file.frames[0]?.delay).toBeCloseTo(loop ? 1 / 16 : 0.1, 9);
        const times = a.timing.frames.map((f) => f.time);
        expect(times.at(-1)).toBeCloseTo(loop ? 15 / 16 : 0.75, 9);
        const stills = await previewOk(ctx, {
          key,
          mode: "profile",
          profile: PROFILE,
          views: ["side"],
          times,
        });
        stills.views.forEach((v, i) => {
          const still = decodePng(fromBase64(v.png as string));
          const frame = file.frames[i]?.image;
          if (!frame) throw new Error("missing frame");
          const dx = v.offset[0] - a.offset[0];
          const dy = v.offset[1] - a.offset[1];
          const expected = new Uint8Array(file.width * file.height * 4);
          for (let y = 0; y < still.height; y++)
            expected.set(
              still.data.subarray(
                y * still.width * 4,
                (y + 1) * still.width * 4,
              ),
              ((y + dy) * file.width + dx) * 4,
            );
          expect(Buffer.from(frame.data).equals(Buffer.from(expected))).toBe(
            true,
          );
        });
      }
      const refused = await op<PreviewResult>(ctx.page, "preview", {
        key,
        mode: "profile",
        profile: PROFILE,
        animate: { from: 0, to: 5 },
      });
      expect(refused.ok).toBe(false);
      expect(await pose()).toEqual(before);
    },
  );
  for (const r of REFERENCES)
    await ctx.scenario(
      "articulation",
      `reference production through the CLI: ${r.name}`,
      () => produceReference(ctx, r),
    );

  await ctx.scenario(
    "articulation",
    "MCP: source selection, inspection, animated preview to files",
    async () => {
      const port = await startBridge(ctx, CLI_TOKEN);
      const c = await connectServer({
        AI_SPRITE_BRIDGE_PORT: String(port),
        AI_SPRITE_BRIDGE_TOKEN: CLI_TOKEN,
      });
      try {
        const src = { workspace: ROOT, sources: [`${P}/interaction.ts`] };
        const target = { kind: "composition", id: "cupboard_interaction" };
        await callOk(c, "validate", src);
        // the same unknown clip is refused by both routes
        const wrong = await call(c, "realize", {
          workspace: ROOT,
          sources: [`${P}/humanoid.ts`],
          target: { kind: "asset", id: "worker", animation: "no_such_clip" },
        });
        expect(wrong.isError).toBe(true);
        const code: string = wrong.structuredContent?.failure.code;
        await expect(
          cli(port, [
            "realize",
            "--source",
            `${P}/humanoid.ts`,
            "--asset",
            "worker",
            "--animation",
            "no_such_clip",
            "--key",
            "wrong",
          ]),
        ).rejects.toThrow(/no_such_clip/);
        expect(code.length).toBeGreaterThan(0);
        const r = await callOk(c, "realize", { ...src, target });
        const key: string = r.structuredContent?.summary.key;
        const ev = await callOk(c, "evaluate", {
          key,
          times: [1.15],
          inspect: { instances: ["actor"], joints: ["left_hand"] },
        });
        expect(ev.structuredContent?.rigs?.length).toBe(1);
        const dir = join(MOTION_REVIEW_DIR, "mcp");
        const p = await callOk(c, "preview", {
          key,
          mode: "profile",
          profile: PROFILE,
          views: ["side"],
          animate: { from: 0.5, to: 1.5, fps: 8 },
          outputDir: dir,
        });
        const images = p.content.filter((x) => x.type === "image");
        // APNG is a valid PNG; image/png is the type MCP clients accept
        expect(images.map((x) => x.mimeType)).toEqual(["image/png"]);
        const bytes = Buffer.from(images[0]?.data as string, "base64");
        expect(decodeApng(bytes).frames.length).toBe(9);
        const files = p.structuredContent?.files as string[];
        expect((await readFile(files[0] as string)).equals(bytes)).toBe(true);
        expect(JSON.stringify(p.structuredContent)).not.toContain(CLI_TOKEN);
        await callOk(c, "release", { key });
      } finally {
        await c.close();
        await stopBridge(ctx);
      }
    },
  );
}
