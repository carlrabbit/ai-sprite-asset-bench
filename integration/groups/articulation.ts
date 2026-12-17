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

type NativeFrame = { position: readonly number[]; rotation: readonly number[] };
type NativeSample = {
  time: number;
  instances: {
    name: string;
    root: NativeFrame;
    anchors: (NativeFrame & { name: string })[];
    joints?: (NativeFrame & { name: string })[];
  }[];
  ik: { status: string; error: number }[];
};
const rotatePoint = (v: readonly number[], q: readonly number[]) => {
  const [x, y, z] = v as [number, number, number];
  const [a, b, c, w] = q as [number, number, number, number];
  const tx = 2 * (b * z - c * y);
  const ty = 2 * (c * x - a * z);
  const tz = 2 * (a * y - b * x);
  return [
    x + w * tx + b * tz - c * ty,
    y + w * ty + c * tx - a * tz,
    z + w * tz + a * ty - b * tx,
  ] as [number, number, number];
};
const worldPoint = (frame: NativeFrame, local: readonly number[]) => {
  const r = rotatePoint(local, frame.rotation);
  return [
    r[0] + (frame.position[0] as number),
    r[1] + (frame.position[1] as number),
    r[2] + (frame.position[2] as number),
  ] as [number, number, number];
};
const localPoint = (frame: NativeFrame, world: readonly number[]) => {
  const relative = world.map((v, i) => v - (frame.position[i] as number));
  const q = frame.rotation;
  return rotatePoint(relative, [
    -(q[0] as number),
    -(q[1] as number),
    -(q[2] as number),
    q[3] as number,
  ]);
};
const boundsOf = (points: readonly (readonly number[])[]) => ({
  min: [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i] as number))),
  max: [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i] as number))),
});
const corners = (lo: readonly number[], hi: readonly number[]) =>
  [0, 1].flatMap((x) =>
    [0, 1].flatMap((y) =>
      [0, 1].map((z) => [
        (x ? hi[0] : lo[0]) as number,
        (y ? hi[1] : lo[1]) as number,
        (z ? hi[2] : lo[2]) as number,
      ]),
    ),
  );
const distance = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((v, i) => v - (b[i] as number)));
const piecePoint = (
  piece: { frame: { r: readonly number[]; t: readonly number[] } },
  p: readonly number[],
) => {
  const { r, t } = piece.frame;
  return [
    (r[0] as number) * (p[0] as number) +
      (r[1] as number) * (p[1] as number) +
      (r[2] as number) * (p[2] as number) +
      (t[0] as number),
    (r[3] as number) * (p[0] as number) +
      (r[4] as number) * (p[1] as number) +
      (r[5] as number) * (p[2] as number) +
      (t[1] as number),
    (r[6] as number) * (p[0] as number) +
      (r[7] as number) * (p[1] as number) +
      (r[8] as number) * (p[2] as number) +
      (t[2] as number),
  ].map((v) => v / 100);
};
const obbAabbGap = (
  center: readonly number[],
  axes: readonly (readonly number[])[],
  half: readonly number[],
  lo: readonly number[],
  hi: readonly number[],
) => {
  const bCenter = lo.map((v, i) => (v + (hi[i] as number)) / 2);
  const bHalf = lo.map((v, i) => ((hi[i] as number) - v) / 2);
  const obbHalfAabb = [0, 1, 2].map((axis) =>
    axes.reduce(
      (sum, a, i) => sum + (half[i] as number) * Math.abs(a[axis] as number),
      0,
    ),
  );
  const axisGaps = [0, 1, 2].map((i) =>
    Math.max(
      (lo[i] as number) - ((center[i] as number) + (obbHalfAabb[i] as number)),
      (center[i] as number) - (obbHalfAabb[i] as number) - (hi[i] as number),
      0,
    ),
  );
  if (axisGaps.some((g) => g > 0)) return Math.hypot(...axisGaps);
  const delta = center.map((v, i) => v - (bCenter[i] as number));
  const candidates: number[][] = [
    ...axes.map((a) => [...a]),
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    ...axes.flatMap((a) => [
      [0, a[2] as number, -(a[1] as number)],
      [-(a[2] as number), 0, a[0] as number],
      [a[1] as number, -(a[0] as number), 0],
    ]),
  ];
  let maxGap = -Infinity;
  for (const raw of candidates) {
    const n = Math.hypot(...raw);
    if (n < 1e-9) continue;
    const axis = raw.map((v) => v / n);
    const radiusA = axes.reduce(
      (sum, a, i) =>
        sum +
        (half[i] as number) *
          Math.abs(axis.reduce((d, v, k) => d + v * (a[k] as number), 0)),
      0,
    );
    const radiusB = bHalf.reduce(
      (sum, v, i) => sum + v * Math.abs(axis[i] as number),
      0,
    );
    maxGap = Math.max(
      maxGap,
      Math.abs(delta.reduce((sum, v, i) => sum + v * (axis[i] as number), 0)) -
        radiusA -
        radiusB,
    );
  }
  return maxGap;
};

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
    const incidentSourceScene =
      r.name === "gondola-incident" ? sceneOf([source]) : null;
    const incidentClip = incidentSourceScene?.bundle.declarations.find(
      (d) => d.kind === "animation" && d.id.endsWith("#bottle_fall"),
    );
    const sourceBoundary = (name: "release" | "impact") => {
      const time =
        incidentClip?.kind === "animation"
          ? incidentClip.events?.find((event) => event.name === name)?.time
          : undefined;
      if (time === undefined)
        throw new Error(
          `authoritative bottle_fall source omitted ${name} event`,
        );
      return time;
    };
    const incidentReleaseTime =
      r.name === "gondola-incident" ? sourceBoundary("release") : undefined;
    const incidentImpactTime =
      r.name === "gondola-incident" ? sourceBoundary("impact") : undefined;
    const key = `ref-${r.name}`;
    const apngDir = join(MOTION_REVIEW_DIR, "apng");
    const sheetDir = join(MOTION_REVIEW_DIR, "sheets");
    const packageDir = join(MOTION_REVIEW_DIR, "packages", r.name);
    const profile = ["--profile", PROFILE];
    await cli(port, ["resolve", "--source", source, ...r.target.slice(0, 2)]);
    await cli(port, ["realize", "--source", source, ...r.target, "--key", key]);
    const nativeTimes =
      r.name === "humanoid-run"
        ? Array.from({ length: 201 }, (_, i) => (0.72 * i) / 200)
        : r.name === "gondola-incident"
          ? [
              ...Array.from({ length: 133 }, (_, i) => (2.2 * i) / 132),
              0.45,
              0.53,
              incidentReleaseTime as number,
              (incidentReleaseTime as number) - 0.0001,
              (incidentReleaseTime as number) + 0.0001,
              incidentImpactTime as number,
              (incidentImpactTime as number) - 0.0001,
              (incidentImpactTime as number) + 0.0001,
            ]
          : undefined;
    const evaluated = (await cli(port, [
      "evaluate",
      "--key",
      key,
      "--times",
      (nativeTimes ?? r.sheet).join(","),
      "--joints",
      "all",
    ])) as {
      evaluation: { samples: NativeSample[] };
    };
    const native = evaluated.evaluation.samples;
    const ik = native.flatMap((s) => s.ik);
    expect(ik.filter((o) => o.status !== "satisfied")).toEqual([]);
    let nativeMetrics: Record<string, number> | null = null;
    let nativeMeasurementMethod: Record<string, string> | null = null;
    if (r.name === "humanoid-run") {
      const actor = (s: NativeSample) =>
        s.instances[0] as NativeSample["instances"][number];
      const point = (s: NativeSample, name: string) => {
        const found = actor(s).joints?.find((j) => j.name === name);
        if (!found) throw new Error(`native run sample omitted joint ${name}`);
        return found.position;
      };
      let segmentVariation = 0;
      for (const [a, b, expected] of [
        ["left_thigh", "left_shin", Math.hypot(0.41, 0.05)],
        ["left_shin", "left_foot", Math.hypot(0.38, 0.05)],
        ["right_thigh", "right_shin", Math.hypot(0.41, 0.05)],
        ["right_shin", "right_foot", Math.hypot(0.38, 0.05)],
      ] as const) {
        for (const s of native)
          segmentVariation = Math.max(
            segmentVariation,
            Math.abs(distance(point(s, a), point(s, b)) - expected),
          );
      }
      expect(segmentVariation).toBeLessThan(0.001);
      const seamA = actor(native[0] as NativeSample);
      const seamB = actor(native[native.length - 1] as NativeSample);
      let seamPositionGap = 0;
      let seamRotationGap = 0;
      for (const item of seamA.joints ?? []) {
        const name = item.name;
        const a = seamA.joints?.find((j) => j.name === name);
        const b = seamB.joints?.find((j) => j.name === name);
        expect(a && b).toBeTruthy();
        seamPositionGap = Math.max(
          seamPositionGap,
          distance((a as NativeFrame).position, (b as NativeFrame).position),
        );
        const dot = Math.abs(
          (a as NativeFrame).rotation.reduce(
            (sum, v, i) => sum + v * ((b as NativeFrame).rotation[i] as number),
            0,
          ),
        );
        seamRotationGap = Math.max(
          seamRotationGap,
          2 * Math.acos(Math.min(1, dot)),
        );
      }
      expect(seamA.joints?.length).toBeGreaterThan(0);
      expect(seamPositionGap).toBeLessThan(0.001);
      expect(seamRotationGap).toBeLessThan(0.01);
      const sole = (s: NativeSample, name: string) => {
        const found = actor(s).anchors.find((a) => a.name === name);
        if (!found) throw new Error(`native run sample omitted ${name}`);
        return found.position;
      };
      for (const [phase, sides] of [
        [0.44, ["left_sole", "right_sole"]],
        [0.94, ["left_sole", "right_sole"]],
      ] as const) {
        const s = native.reduce(
          (best, item) =>
            Math.abs(item.time - phase * 0.72) <
            Math.abs(best.time - phase * 0.72)
              ? item
              : best,
          native[0] as NativeSample,
        );
        for (const name of sides)
          expect(sole(s, name)[1]).toBeGreaterThan(0.01);
      }
      const maxIk = ik.length ? Math.max(...ik.map((o) => o.error)) : 0;
      expect(maxIk).toBeLessThan(0.002);
      const flightClearance = Math.min(
        ...[0.44, 0.94].flatMap((phase) => {
          const s = native.reduce(
            (best, item) =>
              Math.abs(item.time - phase * 0.72) <
              Math.abs(best.time - phase * 0.72)
                ? item
                : best,
            native[0] as NativeSample,
          );
          return [
            sole(s, "left_sole")[1] as number,
            sole(s, "right_sole")[1] as number,
          ];
        }),
      );
      const nominalSpeed = (2 * 0.28) / (0.38 * 0.72);
      let minimumStanceSole = Infinity;
      let maximumStanceSole = -Infinity;
      const compensatedContacts: Record<"left" | "right", number[]> = {
        left: [],
        right: [],
      };
      const rollingContactOffsets: Record<"left" | "right", number[]> = {
        left: [],
        right: [],
      };
      for (const s of native) {
        const actorSample = actor(s);
        for (const side of ["left", "right"] as const) {
          const phase =
            (((s.time / 0.72 + (side === "left" ? 0 : 0.5)) % 1) + 1) % 1;
          const foot = actorSample.joints?.find(
            (j) => j.name === `${side}_foot`,
          );
          const toe = actorSample.joints?.find((j) => j.name === `${side}_toe`);
          if (!foot || !toe)
            throw new Error(`native run sample omitted ${side} shoe joints`);
          const points = [
            ...corners([-0.05, -0.09, -0.06], [0.05, 0.03, 0.13]).map((p) =>
              worldPoint(foot, p),
            ),
            ...corners([-0.05, -0.04, 0.01], [0.05, 0.03, 0.09]).map((p) =>
              worldPoint(toe, p),
            ),
          ];
          const min = Math.min(...points.map((p) => p[1] as number));
          if (min < -0.003)
            throw new Error(
              `native ${side} shoe penetrates ground by ${-min} m at ${s.time}s`,
            );
          if (phase < 0.38) {
            minimumStanceSole = Math.min(minimumStanceSole, min);
            maximumStanceSole = Math.max(maximumStanceSole, min);
            if (phase >= 0.05 && phase <= 0.33) {
              const ankle = actorSample.anchors.find(
                (a) => a.name === `${side}_ankle`,
              );
              if (!ankle)
                throw new Error(`native run sample omitted ${side}_ankle`);
              compensatedContacts[side].push(
                (ankle.position[2] as number) + nominalSpeed * s.time,
              );
            }
            const ankle = actorSample.anchors.find(
              (a) => a.name === `${side}_ankle`,
            );
            if (!ankle)
              throw new Error(`native run sample omitted ${side}_ankle`);
            const supportPoints = points.filter(
              (p) => Math.abs((p[1] as number) - min) <= 1e-6,
            );
            if (supportPoints.length > 0) {
              const contactCenterZ =
                supportPoints.reduce((sum, p) => sum + (p[2] as number), 0) /
                supportPoints.length;
              rollingContactOffsets[side].push(
                contactCenterZ - (ankle.position[2] as number),
              );
            }
          }
        }
      }
      expect(minimumStanceSole).toBeGreaterThanOrEqual(-0.003);
      expect(maximumStanceSole).toBeLessThanOrEqual(0.003);
      const ankleSlip = Math.max(
        ...Object.values(compensatedContacts).map(
          (samples) => Math.max(...samples) - Math.min(...samples),
        ),
      );
      expect(ankleSlip).toBeLessThan(0.005);
      const rollRanges = Object.values(rollingContactOffsets).map(
        (samples) => Math.max(...samples) - Math.min(...samples),
      );
      const maxRollingContactRange = Math.max(...rollRanges);
      expect(maxRollingContactRange).toBeGreaterThan(0.01);
      nativeMetrics = {
        max_ik_residual_m: maxIk,
        max_limb_length_variation_m: segmentVariation,
        loop_joint_count: seamA.joints?.length ?? 0,
        max_loop_joint_position_discontinuity_m: seamPositionGap,
        max_loop_joint_rotation_discontinuity_rad: seamRotationGap,
        minimum_flight_sole_height_m: flightClearance,
        minimum_stance_sole_m: minimumStanceSole,
        maximum_stance_sole_m: maximumStanceSole,
        stance_ankle_slip_m: ankleSlip,
        left_rolling_contact_offset_range_m: rollRanges[0] as number,
        right_rolling_contact_offset_range_m: rollRanges[1] as number,
        maximum_rolling_contact_offset_range_m: maxRollingContactRange,
        nominal_speed_m_s: nominalSpeed,
      };
      nativeMeasurementMethod = {
        loop_positions:
          "Maximum Euclidean gap between native joint origins at t=0 and t=0.72s over every evaluated joint.",
        loop_rotations:
          "Maximum quaternion angular distance 2*acos(abs(dot(q0,qD))); abs(dot) treats q and -q as the same orientation.",
        stance_ankle_slip:
          "For each foot separately, measure the range of ankle-anchor Z plus nominalSpeed*time during stance phase 0.05 through 0.33; this excludes edge transitions and does not constrain shoe roll.",
        rolling_contact:
          "Transform the unchanged foot/toe shoe-box corners through evaluated native joint frames; average lowest support vertices and report the within-stance range of contact-center Z relative to the ankle. Ground support remains bounded by the recorded stance sole minimum/maximum; heel-to-toe offset change is intentional roll, not ankle slip.",
      };
    }
    if (r.name === "gondola-incident") {
      const authored = incidentSourceScene as ReturnType<typeof sceneOf>;
      const gondolaAsset = authored.assets.find(
        (a) => a.name === "m0018_tipping_gondola",
      );
      const bottleAsset = authored.assets.find(
        (a) => a.name === "m0018_falling_bottle",
      );
      if (!gondolaAsset || !bottleAsset)
        throw new Error(
          "could not resolve actual incident geometry for separation checks",
        );
      const fixtureBoxes = gondolaAsset.flat.pieces.map((p) => ({
        key: `${p.component}/${p.key}`,
        lo: p.box.min.map((v) => v / 100),
        hi: p.box.max.map((v) => v / 100),
      }));
      const bottleCells = bottleAsset.flat.pieces.flatMap((p) => {
        const geo = p.voxels;
        if (!geo) return [];
        const step = geo.cellCm;
        const cells: {
          piece: typeof p;
          center: [number, number, number];
          step: number;
        }[] = [];
        for (let x = geo.bounds.min[0]; x < geo.bounds.max[0]; x += step)
          for (let y = geo.bounds.min[1]; y < geo.bounds.max[1]; y += step)
            for (let z = geo.bounds.min[2]; z < geo.bounds.max[2]; z += step) {
              const center = [x + step / 2, y + step / 2, z + step / 2] as [
                number,
                number,
                number,
              ];
              if (geo.contains(center)) cells.push({ piece: p, center, step });
            }
        return cells;
      });
      expect(bottleCells.length).toBeGreaterThan(0);
      const minY = (
        frame: NativeFrame,
        lo: readonly number[],
        hi: readonly number[],
      ) => Math.min(...corners(lo, hi).map((p) => worldPoint(frame, p)[1]));
      const dist = (a: readonly number[], b: readonly number[]) =>
        distance(a, b);
      let pivotDrift = 0;
      let gondolaClearance = Infinity;
      let bottleClearance = Infinity;
      let shelfContactError = 0;
      let railOverlapSamples = 0;
      let minimumSatSeparation = Infinity;
      let postReleaseIntersections = 0;
      let intendedReleaseContacts = 0;
      const postReleaseHits: string[] = [];
      for (const s of native) {
        const fixture = s.instances.find((i) => i.name === "gondola");
        const product = s.instances.find((i) => i.name === "bottle");
        if (!fixture || !product)
          throw new Error("native incident sample is missing an instance");
        pivotDrift = Math.max(
          pivotDrift,
          dist(worldPoint(fixture.root, [0, 0, 0.9]), [0, 0, 0.9]),
        );
        gondolaClearance = Math.min(
          gondolaClearance,
          minY(fixture.root, [0, 0, 0], [1, 1.6, 0.9]),
        );
        bottleClearance = Math.min(
          bottleClearance,
          minY(product.root, [0, 0, 0], [0.08, 0.26, 0.08]),
        );
        expect(pivotDrift).toBeLessThan(0.002);
        expect(gondolaClearance).toBeGreaterThanOrEqual(-0.002);
        expect(bottleClearance).toBeGreaterThanOrEqual(-0.002);
        if (s.time <= 0.45 + 1e-8) {
          const bottleInShelf = boundsOf(
            corners([0, 0, 0], [0.08, 0.26, 0.08]).map((p) =>
              localPoint(fixture.root, worldPoint(product.root, p)),
            ),
          );
          shelfContactError = Math.max(
            shelfContactError,
            Math.abs((bottleInShelf.min[1] as number) - 0.98),
          );
          expect(shelfContactError).toBeLessThan(0.002);
        }
        if (s.time <= (incidentReleaseTime as number) + 1e-8) {
          const box = boundsOf(
            corners([0, 0, 0], [0.08, 0.26, 0.08]).map((p) =>
              localPoint(fixture.root, worldPoint(product.root, p)),
            ),
          );
          const overlap =
            (box.min[0] as number) < 0.96 &&
            (box.max[0] as number) > 0.04 &&
            (box.min[1] as number) < 1.01 &&
            (box.max[1] as number) > 0.98 &&
            (box.min[2] as number) < 0.86 &&
            (box.max[2] as number) > 0.84;
          if (overlap) railOverlapSamples++;
        }
        if (
          s.time < (incidentReleaseTime as number) - 1e-8 ||
          (Math.round(s.time * 60) % 2 !== 0 &&
            (s.time < 0.68 || s.time > 0.82))
        )
          continue;
        let sampleIntersections = 0;
        for (const cell of bottleCells) {
          const centerAsset = piecePoint(cell.piece, cell.center);
          const centerScene = localPoint(
            fixture.root,
            worldPoint(product.root, centerAsset),
          );
          const axes = [0, 1, 2].map((axis) => {
            const offset = [...cell.center];
            offset[axis] = (offset[axis] as number) + cell.step;
            const endpoint = localPoint(
              fixture.root,
              worldPoint(product.root, piecePoint(cell.piece, offset)),
            );
            const vector = endpoint.map(
              (v, i) => v - (centerScene[i] as number),
            );
            const length = Math.hypot(...vector);
            return vector.map((v) => v / length);
          });
          const half = [cell.step / 200, cell.step / 200, cell.step / 200];
          for (const box of fixtureBoxes) {
            const gap = obbAabbGap(centerScene, axes, half, box.lo, box.hi);
            if (gap < -1e-9) {
              sampleIntersections++;
              if (
                s.time > (incidentReleaseTime as number) + 1e-8 &&
                postReleaseHits.length < 8
              )
                postReleaseHits.push(
                  JSON.stringify({
                    time: s.time,
                    gondola_piece: box.key,
                    bottle_cell: cell.center,
                    gap_m: gap,
                  }),
                );
            } else if (s.time > (incidentReleaseTime as number) + 1e-8)
              minimumSatSeparation = Math.min(minimumSatSeparation, gap);
          }
        }
        if (s.time <= (incidentReleaseTime as number) + 1e-8)
          intendedReleaseContacts += sampleIntersections;
        else postReleaseIntersections += sampleIntersections;
        if (
          s.time > (incidentReleaseTime as number) + 1e-8 &&
          sampleIntersections > 0
        )
          throw new Error(
            `post-release occupied geometry intersections: ${postReleaseHits.join("; ")}`,
          );
      }
      expect(railOverlapSamples).toBe(0);
      let maxBoundaryPositionGap = 0;
      let maxBoundaryRotationGap = 0;
      for (const boundary of [
        incidentReleaseTime as number,
        incidentImpactTime as number,
      ]) {
        const before = native.find(
          (s) => Math.abs(s.time - (boundary - 0.0001)) < 1e-8,
        ) as NativeSample;
        const after = native.find(
          (s) => Math.abs(s.time - (boundary + 0.0001)) < 1e-8,
        ) as NativeSample;
        const a = before.instances.find((i) => i.name === "bottle")
          ?.root as NativeFrame;
        const b = after.instances.find((i) => i.name === "bottle")
          ?.root as NativeFrame;
        maxBoundaryPositionGap = Math.max(
          maxBoundaryPositionGap,
          distance(a.position, b.position),
        );
        const dot = Math.abs(
          a.rotation.reduce(
            (sum, v, i) => sum + v * (b.rotation[i] as number),
            0,
          ),
        );
        maxBoundaryRotationGap = Math.max(
          maxBoundaryRotationGap,
          2 * Math.acos(Math.min(1, dot)),
        );
      }
      expect(maxBoundaryPositionGap).toBeLessThan(0.005);
      expect(maxBoundaryRotationGap).toBeLessThan(0.002);
      const last = native.find(
        (s) => Math.abs(s.time - 2.2) < 1e-8,
      ) as NativeSample;
      const finalG = last.instances.find(
        (i) => i.name === "gondola",
      ) as NativeSample["instances"][number];
      const finalB = last.instances.find(
        (i) => i.name === "bottle",
      ) as NativeSample["instances"][number];
      const finalGBox = boundsOf(
        corners([0, 0, 0], [1, 1.6, 0.9]).map((p) =>
          worldPoint(finalG.root, p),
        ),
      );
      const finalBBox = boundsOf(
        corners([0, 0, 0], [0.08, 0.26, 0.08]).map((p) =>
          worldPoint(finalB.root, p),
        ),
      );
      const finalSeparation =
        (finalBBox.min[2] as number) - (finalGBox.max[2] as number);
      expect(finalSeparation).toBeGreaterThan(0.2);
      expect(postReleaseIntersections).toBe(0);
      nativeMetrics = {
        pivot_drift_m: pivotDrift,
        gondola_min_clearance_m: gondolaClearance,
        bottle_min_clearance_m: bottleClearance,
        shelf_contact_error_m: shelfContactError,
        rail_overlap_samples: railOverlapSamples,
        final_separation_m: finalSeparation,
        intended_pre_release_occupied_cell_contacts: intendedReleaseContacts,
        post_release_occupied_cell_intersections: postReleaseIntersections,
        minimum_sat_separation_m: minimumSatSeparation,
        release_boundary_s: incidentReleaseTime as number,
        impact_boundary_s: incidentImpactTime as number,
        max_boundary_position_discontinuity_m: maxBoundaryPositionGap,
        max_boundary_rotation_discontinuity_rad: maxBoundaryRotationGap,
      };
      nativeMeasurementMethod = {
        occupied_geometry:
          "Bottle occupied voxel cells (cell size from resolved VoxelGeo) transformed by the evaluated bottle root, tested against each of the gondola's 39 resolved occupied boxes after inverse evaluated gondola-root transform using oriented-box/AABB SAT. Every other 60 Hz native sample is tested, plus every sample in 0.68–0.82 s, release, and terminal time.",
        separation:
          "minimumSatSeparation is the smallest positive SAT separating-axis clearance or broad-phase AABB gap across sampled post-release occupied-cell/fixture-box pairs; it is a conservative lower-bound measure, not whole-asset AABB overlap.",
        intended_contact:
          "Shelf support is measured separately as bottle occupied-bound bottom versus the 0.98 m shelf through 0.45 s. Direct cell/box intersections at release and any post-release sample are counted separately; post-release count must be zero.",
      };
    }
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
          native_metrics: nativeMetrics,
          native_measurement_method: nativeMeasurementMethod,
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
