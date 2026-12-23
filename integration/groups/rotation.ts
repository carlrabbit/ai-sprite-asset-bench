/**
 * rotation: general rigid orientation in the real editor. The same door and two-board sign are
 * realized rotated by static authoring and by an animation, and whole-target orientation samples are
 * produced and previewed. Every expected number comes from the scalar trigonometry below, never
 * from the code under test.
 */
import { expect } from "bun:test";
import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, join } from "node:path";
import { deflateSync } from "node:zlib";
import type { PreviewResult, ProduceResult } from "../../src/plugin/operations";
import {
  depthFromBytes,
  encodePngBytes,
  type Manifest,
} from "../../src/preview/production";
import { composeSheet, type SheetView } from "../../src/preview/sheet";
import { decodeApng } from "../../tests/support/apng";
import {
  type Decoded,
  decodePng,
  fromBase64,
  pixelAt,
} from "../../tests/support/png";
import { type GroupContext, op } from "../context";
import { ROTATION_REVIEW_DIR } from "../review";
import { asset, openSession } from "../session";
import { expectClosedPackage, readPackage } from "./production";

const SOURCE = "integration/fixtures/rotation_reference.ts";
const PPU = 100;
const ELEVATION = 20;
const DEPTH = { min: -4, max: 4 };
const VIEWS = [
  { name: "front", azimuth: 0 },
  { name: "oblique", azimuth: 45 },
] as const;

// ---- oracle: scalar trigonometry only ---------------------------------------------------------------

type P = [number, number, number];
const RAD = Math.PI / 180;
/** Rotate about fixed X, then Y, then Z (degrees). */
function turn([x, y, z]: P, [a, b, c]: P): P {
  const y1 = y * Math.cos(a * RAD) - z * Math.sin(a * RAD);
  const z1 = y * Math.sin(a * RAD) + z * Math.cos(a * RAD);
  const x2 = x * Math.cos(b * RAD) + z1 * Math.sin(b * RAD);
  const z2 = -x * Math.sin(b * RAD) + z1 * Math.cos(b * RAD);
  return [
    x2 * Math.cos(c * RAD) - y1 * Math.sin(c * RAD),
    x2 * Math.sin(c * RAD) + y1 * Math.cos(c * RAD),
    z2,
  ];
}
const plus = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const meters = (p: P): P => [p[0] / 100, p[1] / 100, p[2] / 100];
const dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

interface Placement {
  readonly angles: P;
  /** cm */
  readonly at: P;
}
interface State {
  readonly door: Placement;
  readonly sign: Placement;
}
const FINAL: State = {
  door: { angles: [0, 35, 0], at: [-80, 0, 0] },
  sign: { angles: [-30, 0, 20], at: [50, 70, 20] },
};
const REST: State = {
  door: { angles: [0, 0, 0], at: [-80, 0, 0] },
  sign: { angles: [0, 0, 0], at: [50, 60, 20] },
};
/** A component-local point (cm) in the scene, in meters. */
const place = (p: Placement, local: P): P =>
  meters(plus(turn(local, p.angles), p.at));

/** Component boxes in their owner's frame: [min, max] (cm). */
const BOXES: Record<string, { owner: keyof State; min: P; max: P }> = {
  door: { owner: "door", min: [0, 0, 0], max: [60, 100, 4] },
  left: { owner: "sign", min: [0, 0, 0], max: [30, 30, 4] },
  // turned half way round about its own origin at (60, 30, 0)
  right: { owner: "sign", min: [30, 0, 0], max: [60, 30, 4] },
};
const corners = (state: State, name: string): P[] => {
  const b = BOXES[name] as (typeof BOXES)[string];
  const out: P[] = [];
  for (const x of [b.min[0], b.max[0]])
    for (const y of [b.min[1], b.max[1]])
      for (const z of [b.min[2], b.max[2]])
        out.push(place(state[b.owner], [x, y, z]));
  return out;
};

const BASE_DOOR = [0xb6, 0x8e, 0x59];
const BASE_SIGN = [0x7c, 0x9b, 0x87];
const BLUE = [0x36, 0x4b, 0x6a];
const YELLOW = [0xe1, 0xc6, 0x5b];
const CREAM = [0xe5, 0xd9, 0xb8];
const RED = [0xb6, 0x49, 0x38];
/** Points on the front faces (owner frame, cm) with the color authored there. */
const SAMPLES: readonly {
  owner: keyof State;
  at: P;
  rgb: number[];
  what: string;
}[] = [
  { owner: "door", at: [15, 15, 4], rgb: BLUE, what: "door stripe" },
  { owner: "door", at: [5, 15, 4], rgb: BASE_DOOR, what: "door base" },
  { owner: "door", at: [15, 75, 4], rgb: YELLOW, what: "door overlay" },
  { owner: "sign", at: [25, 15, 4], rgb: CREAM, what: "sign, left of seam" },
  { owner: "sign", at: [35, 15, 4], rgb: CREAM, what: "sign, right of seam" },
  { owner: "sign", at: [45, 25, 4], rgb: RED, what: "sign overlay" },
  { owner: "sign", at: [35, 5, 4], rgb: BASE_SIGN, what: "sign base" },
];

interface Camera {
  readonly right: P;
  readonly up: P;
  readonly toward: P;
}
function camera(azimuth: number): Camera {
  const [a, e] = [azimuth * RAD, ELEVATION * RAD];
  return {
    right: [Math.cos(a), 0, -Math.sin(a)],
    up: [-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a)],
    toward: [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)],
  };
}
/** Pixel position of a scene point relative to the projected origin (y down). */
const screen = (c: Camera, p: P): [number, number] => [
  dot(p, c.right) * PPU,
  -dot(p, c.up) * PPU,
];
/** Depth of the plane (point, normal) along the view ray through the center of pixel (i, j). */
function rayDepth(c: Camera, i: number, j: number, point: P, n: P): number {
  const [u, v] = [(i + 0.5) / PPU, -(j + 0.5) / PPU];
  const q: P = [
    u * c.right[0] + v * c.up[0],
    u * c.right[1] + v * c.up[1],
    u * c.right[2] + v * c.up[2],
  ];
  return (
    dot(n, [point[0] - q[0], point[1] - q[1], point[2] - q[2]]) /
    dot(n, c.toward)
  );
}

// ---- host access ------------------------------------------------------------------------------------

async function realizeSources(
  ctx: GroupContext,
  targets: Readonly<Record<string, readonly string[]>>,
): Promise<void> {
  const session = openSession(ctx);
  for (const [key, target] of Object.entries(targets))
    await session.run("realize", "--source", SOURCE, ...target, "--key", key);
}

/** `bun run asset -- ...` as its own process, which must succeed. */
async function managed(...argv: string[]) {
  const r = await asset(argv);
  if (r.code !== 0)
    throw new Error(`asset ${argv.join(" ")}: ${JSON.stringify(r.json)}`);
  return r.json;
}

/** Every file of a package directory, by relative name. */
async function contents(dir: string): Promise<Map<string, Buffer>> {
  const found = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = new Map<string, Buffer>();
  for (const e of found.filter((f) => f.isFile())) {
    const path = join(e.parentPath, e.name);
    files.set(path.slice(dir.length + 1), await readFile(path));
  }
  return files;
}
async function expectSamePackage(a: string, b: string): Promise<void> {
  const [left, right] = [await contents(a), await contents(b)];
  expect([...left.keys()].sort()).toEqual([...right.keys()].sort());
  expect(left.size).toBeGreaterThan(1);
  for (const [name, bytes] of left)
    expect({ name, same: bytes.equals(right.get(name) as Buffer) }).toEqual({
      name,
      same: true,
    });
}

interface NativeCube {
  readonly name: string;
  readonly vertices: P[];
}
/** World vertex positions (meters) of every native cube of one generated project. */
async function nativeCubes(
  ctx: GroupContext,
  key: string,
): Promise<NativeCube[]> {
  const listed = await op<{ projects: { key: string; uuid: string }[] }>(
    ctx.page,
    "listProjects",
  );
  const uuid = listed.projects.find((p) => p.key === key)?.uuid;
  if (!uuid) throw new Error(`no project for '${key}'`);
  return ctx.page.evaluate((id) => {
    // biome-ignore lint/suspicious/noExplicitAny: editor globals are untyped here
    const g = globalThis as unknown as Record<string, any>;
    // biome-ignore lint/suspicious/noExplicitAny: editor globals are untyped here
    g.ModelProject.all.find((p: any) => p.uuid === id).select();
    g.Canvas.scene.updateMatrixWorld(true);
    // biome-ignore lint/suspicious/noExplicitAny: editor globals are untyped here
    return g.Cube.all.map((cube: any) => {
      cube.mesh.updateWorldMatrix(true, false);
      const pos = cube.mesh.geometry.attributes.position;
      const vertices: number[][] = [];
      for (let i = 0; i < pos.count; i++) {
        const e = cube.mesh.matrixWorld.elements;
        const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
        vertices.push(
          [0, 1, 2].map(
            (r) => (e[r] * x + e[4 + r] * y + e[8 + r] * z + e[12 + r]) / 16,
          ),
        );
      }
      return { name: cube.name as string, vertices };
    });
  }, uuid) as Promise<NativeCube[]>;
}

/** Every component's native corners against the oracle; returns the largest deviation (m). */
function compareGeometry(cubes: readonly NativeCube[], state: State): number {
  expect(cubes).toHaveLength(3);
  let worst = 0;
  for (const name of Object.keys(BOXES)) {
    const own = cubes.filter((c) => c.name.includes(name));
    expect(own, `one native cuboid for ${name}`).toHaveLength(1);
    const vertices = (own[0] as NativeCube).vertices;
    expect(vertices.length).toBe(24);
    const want = corners(state, name);
    // every native vertex is a corner and every corner is used: same box, extents and volume
    const used = new Set<number>();
    for (const v of vertices) {
      const d = want.map((w) =>
        Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]),
      );
      const best = d.indexOf(Math.min(...d));
      used.add(best);
      worst = Math.max(worst, d[best] as number);
    }
    expect(used.size, `${name} corners`).toBe(8);
  }
  expect(worst).toBeLessThan(1e-5);
  return worst;
}

interface Sprite {
  readonly offset: readonly [number, number];
  readonly width: number;
  readonly height: number;
  readonly color: Decoded;
  readonly depth: Decoded;
}
async function sprite(
  pkg: Awaited<ReturnType<typeof readPackage>>,
  partition: string,
  frame: number,
  orientation: number,
  direction: number,
): Promise<Sprite> {
  const s = pkg.manifest.sprites.find(
    (x) =>
      x.layerId.endsWith(`/${partition}`) &&
      x.frameIndex === frame &&
      x.orientationIndex === orientation &&
      x.directionIndex === direction,
  );
  if (!s?.colorPath || !s.depthPath)
    throw new Error(
      `no sprite ${partition} f${frame} o${orientation} d${direction}`,
    );
  return {
    offset: s.offset,
    width: s.width,
    height: s.height,
    color: await pkg.png(s.colorPath),
    depth: await pkg.png(s.depthPath),
  };
}

/**
 * Checks every sample point visible from one camera against authored color and analytic depth,
 * with the state optionally rotated as a whole. Returns how many points were checked.
 */
async function checkSamples(
  pkg: Awaited<ReturnType<typeof readPackage>>,
  state: State,
  frame: number,
  orientation: number,
  whole: P,
  direction: number,
): Promise<number> {
  const view = VIEWS[direction] as (typeof VIEWS)[number];
  const cam = camera(view.azimuth);
  const quantum = (DEPTH.max - DEPTH.min) / 65535;
  let checked = 0;
  for (const s of SAMPLES) {
    const point = turn(place(state[s.owner], s.at), whole);
    const normal = turn(turn([0, 0, 1], state[s.owner].angles), whole);
    // faces seen edge-on or from behind have no unambiguous pixel
    if (dot(normal, cam.toward) < 0.35) continue;
    const at = await sprite(pkg, s.owner, frame, orientation, direction);
    const [i, j] = screen(cam, point).map(Math.floor) as [number, number];
    const [x, y] = [i - at.offset[0], j - at.offset[1]];
    const rgba = pixelAt(at.color, x, y);
    const label = `${s.what} f${frame} o${orientation} ${view.name}`;
    expect(rgba[3], label).toBe(255);
    for (let k = 0; k < 3; k++)
      expect(
        Math.abs((rgba[k] as number) - (s.rgb[k] as number)),
        `${label}: ${rgba.join(",")} expected ${s.rgb.join(",")}`,
      ).toBeLessThanOrEqual(1);
    const d = pixelAt(at.depth, x, y);
    const got =
      DEPTH.min + depthFromBytes(d[0] as number, d[1] as number) * quantum;
    expect(
      Math.abs(got - rayDepth(cam, i, j, point, normal)),
      `${label} depth`,
    ).toBeLessThan(2 * quantum + 1e-5);
    checked++;
  }
  return checked;
}

/** Largest channel and depth-step difference of two equally registered sprites. */
function difference(a: Sprite, b: Sprite): { color: number; depth: number } {
  expect([b.width, b.height, ...b.offset]).toEqual([
    a.width,
    a.height,
    ...a.offset,
  ]);
  let color = 0;
  let depth = 0;
  for (let i = 0; i < a.width * a.height; i++) {
    for (let k = 0; k < 4; k++)
      color = Math.max(
        color,
        Math.abs(
          (a.color.data[i * 4 + k] as number) -
            (b.color.data[i * 4 + k] as number),
        ),
      );
    const q = (s: Sprite) =>
      depthFromBytes(
        s.depth.data[i * 4] as number,
        s.depth.data[i * 4 + 1] as number,
      );
    depth = Math.max(depth, Math.abs(q(a) - q(b)));
  }
  return { color, depth };
}

async function produce(
  ctx: GroupContext,
  key: string,
  profile: string,
  dir: string,
) {
  await rm(dir, { recursive: true, force: true });
  const r = await op<ProduceResult>(ctx.page, "produce", {
    key,
    profile,
    outputDir: dir,
  });
  if (!r.ok)
    throw new Error(
      `produce ${key}/${profile}: ${r.failure.code}: ${r.failure.message}`,
    );
  const pkg = await readPackage(dir);
  await expectClosedPackage(pkg);
  return { pkg, counts: r.production.counts };
}

async function preview(ctx: GroupContext, request: Record<string, unknown>) {
  const r = await op<PreviewResult>(ctx.page, "preview", request);
  if (!r.ok)
    throw new Error(`preview: ${r.failure.code}: ${r.failure.message}`);
  return r.preview;
}
const png = (base64: string): Decoded => decodePng(fromBase64(base64));

const setTime = async (ctx: GroupContext, key: string, time: number) => {
  const r = await op<{ ok: boolean }>(ctx.page, "setTime", { key, time });
  expect(r.ok).toBe(true);
};
const playhead = async (ctx: GroupContext, key: string) => {
  const listed = await op<{
    projects: { key: string; motion: { time: number | null } | null }[];
  }>(ctx.page, "listProjects");
  return listed.projects.find((p) => p.key === key)?.motion?.time;
};

function expectAnchors(
  manifest: Manifest,
  frame: number,
  orientation: number,
  state: State,
  whole: P,
  shift: P = [0, 0, 0],
): number {
  const want: Record<string, P> = {
    door_mark: place(state.door, [60, 50, 4]),
    sign_mark: place(state.sign, [30, 15, 4]),
  };
  const sample = manifest.instances[0]?.samples.find(
    (s) => s.frameIndex === frame && s.orientationIndex === orientation,
  );
  if (!sample) throw new Error(`no sample f${frame} o${orientation}`);
  expect(sample.anchors.map((a) => a.name).sort()).toEqual(
    Object.keys(want).sort(),
  );
  let worst = 0;
  for (const a of sample.anchors) {
    const p = turn(plus(want[a.name] as P, shift), whole);
    for (let k = 0; k < 3; k++)
      worst = Math.max(
        worst,
        Math.abs((a.position[k] as number) - (p[k] as number)),
      );
    for (const [d, view] of VIEWS.entries()) {
      const px = screen(camera(view.azimuth), p);
      const got = a.projected[d] as readonly [number, number];
      expect(Math.hypot(got[0] - px[0], got[1] - px[1])).toBeLessThan(1e-3);
    }
  }
  expect(worst).toBeLessThan(1e-5);
  return worst;
}

// ---- scenarios ----------------------------------------------------------------------------------------

export async function rotation(ctx: GroupContext): Promise<void> {
  const out = join(ctx.artifactDir, "rotation");
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await mkdir(ROTATION_REVIEW_DIR, { recursive: true });
  const evidence: Record<string, unknown> = {
    source: SOURCE,
    units: "meters unless named otherwise; depth steps are 16 bit quanta",
  };
  const sheet: SheetView[] = [];
  const cells = (label: string, data: Awaited<ReturnType<typeof preview>>) => {
    for (const v of data.views)
      sheet.push({
        label: `${label} ${v.name}`.toUpperCase(),
        image: png(v.png as string),
        offset: v.offset,
      });
  };

  await ctx.scenario(
    "rotation",
    "static rotation and evaluated motion give the same geometry, anchors and sprites",
    async () => {
      await realizeSources(ctx, {
        still: ["--asset", "still"],
        moving: ["--asset", "moving", "--animation", "move"],
      });
      const geometry = {
        static: compareGeometry(await nativeCubes(ctx, "still"), FINAL),
      } as Record<string, number>;
      for (const [label, time, state] of [
        ["t1", 1, FINAL],
        ["t0", 0, REST],
        ["t1_again", 1, FINAL],
      ] as const) {
        await setTime(ctx, "moving", time);
        geometry[label] = compareGeometry(
          await nativeCubes(ctx, "moving"),
          state,
        );
      }
      evidence.geometry_max_error = geometry;

      const still = await produce(ctx, "still", "flat", join(out, "still"));
      const moving = await produce(ctx, "moving", "flat", join(out, "moving"));
      expect(still.counts).toMatchObject({ frames: 1, sprites: 4 });
      expect(moving.counts).toMatchObject({ frames: 3, sprites: 12 });
      const anchors = {
        static: expectAnchors(still.pkg.manifest, 0, 0, FINAL, [0, 0, 0]),
        animated_t0: expectAnchors(moving.pkg.manifest, 0, 0, REST, [0, 0, 0]),
        animated_t1: expectAnchors(moving.pkg.manifest, 2, 0, FINAL, [0, 0, 0]),
      };
      evidence.anchor_max_error = anchors;

      let checked = 0;
      let color = 0;
      let depth = 0;
      for (const direction of [0, 1]) {
        checked += await checkSamples(
          still.pkg,
          FINAL,
          0,
          0,
          [0, 0, 0],
          direction,
        );
        for (const [frame, state] of [
          [0, REST],
          [2, FINAL],
        ] as const)
          checked += await checkSamples(
            moving.pkg,
            state,
            frame,
            0,
            [0, 0, 0],
            direction,
          );
        for (const partition of ["door", "sign"]) {
          const d = difference(
            await sprite(still.pkg, partition, 0, 0, direction),
            await sprite(moving.pkg, partition, 2, 0, direction),
          );
          color = Math.max(color, d.color);
          depth = Math.max(depth, d.depth);
        }
      }
      expect(checked).toBeGreaterThanOrEqual(36);
      expect(color).toBeLessThanOrEqual(1);
      expect(depth).toBeLessThanOrEqual(1);
      evidence.sample_points_checked = checked;
      evidence.static_vs_evaluated = {
        max_channel_difference: color,
        max_depth_step_difference: depth,
      };

      // a fixed world light sees the rotated normals
      const lit = await preview(ctx, {
        key: "still",
        profile: "lit",
        views: ["front"],
      });
      const view = lit.views[0] as (typeof lit.views)[number];
      const image = png(view.png as string);
      const toLinear = (v: number) =>
        v / 255 <= 0.04045
          ? v / 255 / 12.92
          : ((v / 255 + 0.055) / 1.055) ** 2.4;
      const toSrgb = (v: number) =>
        255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
      const light: P = [Math.SQRT1_2, 0, Math.SQRT1_2];
      const shaded: Record<string, unknown>[] = [];
      for (const s of [SAMPLES[1], SAMPLES[6]] as typeof SAMPLES) {
        const normal = turn([0, 0, 1], FINAL[s.owner].angles);
        const factor = 0.25 + 0.5 * Math.max(0, dot(normal, light));
        const [i, j] = screen(camera(0), place(FINAL[s.owner], s.at)).map(
          Math.floor,
        ) as [number, number];
        const got = pixelAt(image, i - view.offset[0], j - view.offset[1]);
        const want = s.rgb.map((c) =>
          Math.round(toSrgb(Math.min(1, toLinear(c) * factor))),
        );
        for (let k = 0; k < 3; k++)
          expect(
            Math.abs((got[k] as number) - (want[k] as number)),
            `${s.what} lit: ${got.join(",")} expected ${want.join(",")}`,
          ).toBeLessThanOrEqual(1);
        shaded.push({ what: s.what, factor, got: got.slice(0, 3), want });
      }
      evidence.directional_light = shaded;

      cells("static", await preview(ctx, { key: "still", profile: "flat" }));
      for (const time of [0, 0.5, 1])
        cells(
          `animated t=${time}`,
          await preview(ctx, { key: "moving", profile: "flat", time }),
        );
      const animated = await preview(ctx, {
        key: "moving",
        profile: "flat",
        views: ["front"],
        animate: { from: 0, to: 1, fps: 10, loop: false },
      });
      const apng = fromBase64(animated.animations?.[0]?.apng as string);
      const decoded = decodeApng(apng);
      expect(decoded.frames.length).toBe(11);
      await writeFile(join(ROTATION_REVIEW_DIR, "rotation.apng"), apng);
    },
  );

  await ctx.scenario(
    "rotation",
    "orientation samples in production and preview, and atomic refusal",
    async () => {
      await realizeSources(ctx, {
        moving: ["--asset", "moving", "--animation", "move"],
        door: ["--asset", "door_only"],
        shifted: ["--composition", "shifted"],
      });
      const WHOLE: P = [20, 35, -15];
      await setTime(ctx, "moving", 0.5);
      const turned = await produce(ctx, "moving", "turns", join(out, "turns"));
      expect(turned.counts).toMatchObject({
        frames: 3,
        orientations: 2,
        directions: 2,
        layers: 2,
        sprites: 24,
        emptySprites: 0,
        colorFiles: 24,
        depthFiles: 24,
      });
      expect(await playhead(ctx, "moving")).toBe(0.5);
      const manifest = turned.pkg.manifest;
      expect(manifest.orientations.map((o) => [o.index, o.name])).toEqual([
        [0, "identity"],
        [1, "turned"],
      ]);
      expect(manifest.instances[0]?.samples).toHaveLength(6);
      const anchorError = Math.max(
        expectAnchors(manifest, 2, 0, FINAL, [0, 0, 0]),
        expectAnchors(manifest, 2, 1, FINAL, WHOLE),
        expectAnchors(manifest, 0, 1, REST, WHOLE),
      );
      let checked = 0;
      for (const direction of [0, 1]) {
        checked += await checkSamples(
          turned.pkg,
          FINAL,
          2,
          1,
          WHOLE,
          direction,
        );
        checked += await checkSamples(turned.pkg, REST, 0, 1, WHOLE, direction);
      }
      expect(checked).toBeGreaterThanOrEqual(12);

      // a composition instance translation is inside the rotated whole
      const moved = await produce(ctx, "shifted", "turns", join(out, "shift"));
      const shiftedError = expectAnchors(
        moved.pkg.manifest,
        0,
        1,
        FINAL,
        WHOLE,
        [1, 0, 0],
      );

      const one = await preview(ctx, {
        key: "moving",
        profile: "turns",
        orientations: ["turned"],
        views: ["front"],
        time: 1,
      });
      expect(
        one.views.map((v) => [v.orientationIndex, v.orientation, v.name]),
      ).toEqual([[1, "turned", "front"]]);
      const pair = await preview(ctx, {
        key: "moving",
        profile: "turns",
        views: ["front"],
        animate: { from: 0, to: 1, fps: 2, loop: false },
      });
      expect(
        pair.animations?.map((a) => [a.orientation, a.name, a.timing.fps]),
      ).toEqual([
        ["identity", "front", 2],
        ["turned", "front", 2],
      ]);

      // the command line selects the same samples and names files apart
      const written = (await openSession(ctx).run(
        "preview",
        "--key",
        "moving",
        "--profile",
        "turns",
        "--mode",
        "profile",
        "--orientations",
        "identity,turned",
        "--views",
        "front",
        "--out",
        join(out, "cli", "sheet.png"),
      )) as { files: string[] };
      expect(written.files.map((f) => basename(f)).sort()).toEqual([
        "sheet.identity.front.png",
        "sheet.png",
        "sheet.turned.front.png",
      ]);

      // preview and production render the same pixels of a one-partition target
      const door = await produce(ctx, "door", "turns", join(out, "door"));
      const seen = await preview(ctx, { key: "door", profile: "turns" });
      expect(seen.views).toHaveLength(4);
      for (const v of seen.views) {
        const s = await sprite(
          door.pkg,
          "main",
          0,
          v.orientationIndex,
          v.index,
        );
        expect([s.width, s.height, ...s.offset]).toEqual([
          v.width,
          v.height,
          ...v.offset,
        ]);
        expect(
          Buffer.from(s.color.data).equals(
            Buffer.from(png(v.png as string).data),
          ),
        ).toBe(true);
      }

      // the second orientation leaves the depth range: nothing remains, the time is put back
      const refusedDir = join(out, "refused");
      const refused = await op<ProduceResult>(ctx.page, "produce", {
        key: "moving",
        profile: "shallow",
        outputDir: refusedDir,
      });
      if (refused.ok) throw new Error("the shallow profile must be refused");
      expect(refused.failure.code).toBe("production.depth-out-of-range");
      expect(refused.failure.message).toContain("orientation 'edge_on'");
      await expect(stat(refusedDir)).rejects.toThrow();
      expect(await playhead(ctx, "moving")).toBe(0.5);

      evidence.orientation_samples = {
        records: turned.counts.sprites,
        files: turned.counts.colorFiles + turned.counts.depthFiles,
        anchor_max_error: Math.max(anchorError, shiftedError),
        sample_points_checked: checked,
        preview_equals_production_views: seen.views.length,
      };
    },
  );

  // separate processes: each builds the plugin and owns its editor, so one scenario each
  const own = join(out, "managed");
  await mkdir(join(own, "batch"), { recursive: true });
  const DOOR = ["--source", SOURCE, "--asset", "door_only"];
  const MOVING = [
    "--source",
    SOURCE,
    "--asset",
    "moving",
    "--animation",
    "move",
  ];
  const TURNS = ["--profile", "turns"];

  await ctx.scenario(
    "rotation",
    "managed production with orientation samples equals the in-editor package",
    async () => {
      await managed(
        "produce",
        ...MOVING,
        ...TURNS,
        "--out",
        join(own, "moving"),
      );
      await realizeSources(ctx, {
        moving: ["--asset", "moving", "--animation", "move"],
      });
      await produce(ctx, "moving", "turns", join(own, "direct"));
      await expectSamePackage(join(own, "moving"), join(own, "direct"));
      const { manifest } = await readPackage(join(own, "moving"));
      expect(manifest.orientations.map((o) => o.name)).toEqual([
        "identity",
        "turned",
      ]);
    },
  );

  await ctx.scenario("rotation", "managed static preview", async () => {
    const r = await managed(
      "preview",
      ...DOOR,
      ...TURNS,
      "--mode",
      "profile",
      "--views",
      "front",
      "--out",
      join(own, "door.png"),
    );
    expect(r.files.map((f: string) => basename(f)).sort()).toEqual([
      "door.identity.front.png",
      "door.png",
      "door.turned.front.png",
    ]);
    expect(r.views.map((v: { orientation: string }) => v.orientation)).toEqual([
      "identity",
      "turned",
    ]);
    for (const file of r.files)
      expect(decodePng(await readFile(file)).width).toBeGreaterThan(8);
  });

  await ctx.scenario("rotation", "managed animated preview", async () => {
    const r = await managed(
      "preview",
      ...MOVING,
      ...TURNS,
      "--animate",
      "--orientations",
      "turned",
      "--out",
      join(own, "move.apng"),
    );
    // the profile has two orientations, so the name carries the one selected
    expect(r.animations.map((a: { file: string }) => basename(a.file))).toEqual(
      ["move.turned.front.apng", "move.turned.oblique.apng"],
    );
    for (const a of r.animations)
      expect(decodeApng(await readFile(a.file)).frames).toHaveLength(3);
  });

  await ctx.scenario("rotation", "managed evaluation", async () => {
    const r = await managed(
      "evaluate",
      ...MOVING,
      "--times",
      "1,0",
      "--joints",
      "all",
    );
    expect(r.evaluation.samples.map((s: { time: number }) => s.time)).toEqual([
      1, 0,
    ]);
    expect(r.evaluation.rigs).toHaveLength(1);
  });

  await ctx.scenario("rotation", "managed batch production", async () => {
    const jobs = join(own, "jobs.json");
    await writeFile(
      jobs,
      JSON.stringify({
        jobs: [
          {
            id: "door",
            args: [...DOOR, ...TURNS, "--out", join(own, "batch", "door")],
          },
          {
            id: "moving",
            args: [...MOVING, ...TURNS, "--out", join(own, "batch", "moving")],
          },
        ],
      }),
    );
    const r = await managed("batch", "--file", jobs);
    expect(r.jobs.map((j: { status: string }) => j.status)).toEqual([
      "done",
      "done",
    ]);
    await expectSamePackage(join(own, "batch", "moving"), join(own, "moving"));
    const door = await readPackage(join(own, "batch", "door"));
    await expectClosedPackage(door);
    expect(door.manifest.orientations).toHaveLength(2);
  });

  if (sheet.length > 0) {
    const composed = composeSheet(sheet, { sheetScale: 1, columns: 4 });
    await writeFile(
      join(ROTATION_REVIEW_DIR, "contact-sheet.png"),
      encodePngBytes(
        composed.image.width,
        composed.image.height,
        composed.image.data,
        (raw) => new Uint8Array(deflateSync(raw)),
      ),
    );
    await writeFile(
      join(ROTATION_REVIEW_DIR, "evidence.json"),
      `${JSON.stringify(evidence, null, 2)}\n`,
    );
    // the evidence file is what a reviewer reads: it exists and names no missing part
    expect(
      Object.keys(
        JSON.parse(
          await readFile(join(ROTATION_REVIEW_DIR, "evidence.json"), "utf8"),
        ),
      ),
    ).toContain("static_vs_evaluated");
  }
}
