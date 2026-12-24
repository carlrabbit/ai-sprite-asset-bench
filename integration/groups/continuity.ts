/**
 * continuity: modular wall, terrain and paving references (productions/continuity_reference)
 * produced module by module and as combined references by the plugin inside the real editor. Every
 * decoded pixel of every reference surface is compared with an independent scalar formula and an
 * analytic ray depth; independently produced sprites are recomposed by depth (test code only) and
 * compared with the combined production. The review sheets, the independent sprites and the
 * numbers are written to the tracked review folder.
 */
import { expect } from "bun:test";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { depthFromBytes, encodePngBytes } from "../../src/preview/production";
import { composeSheet, type SheetView } from "../../src/preview/sheet";
import {
  brickColor,
  grassColor,
  pavingColor,
} from "../../tests/support/continuity-oracle";
import { type GroupContext, op } from "../context";
import { CONTINUITY_REVIEW_DIR } from "../review";
import { openSession } from "../session";
import { expectClosedPackage, produceOk, readPackage } from "./production";

const SOURCE = "productions/continuity_reference/modules.ts";
const PPU = 200;
const DEPTH = { min: -3, max: 3 };
const QUANTUM = (DEPTH.max - DEPTH.min) / 65535;
const VIEWS = {
  front: { azimuth: 0, elevation: 0 },
  top: { azimuth: 0, elevation: 90 },
  corner: { azimuth: 320, elevation: 20 },
  oblique: { azimuth: 330, elevation: 35 },
} as const;
type ViewName = keyof typeof VIEWS;
type Pkg = Awaited<ReturnType<typeof readPackage>>;

// ---- images on the common pixel lattice ----------------------------------------------------------

export interface Pixel {
  readonly rgb: string;
  /** Depth quantum; larger is nearer. */
  readonly q: number;
}
/** Covered pixels of one view, keyed "x,y" relative to the projected origin. */
export type Image = ReadonlyMap<string, Pixel>;

async function imageOf(pkg: Pkg): Promise<Image> {
  expect(pkg.manifest.sprites).toHaveLength(1);
  const s = pkg.manifest.sprites[0] as Pkg["manifest"]["sprites"][number];
  const color = await pkg.png(s.colorPath as string);
  const depth = await pkg.png(s.depthPath as string);
  const out = new Map<string, Pixel>();
  for (let i = 0; i < s.width * s.height; i++) {
    if (!color.data[i * 4 + 3]) continue;
    out.set(
      `${(i % s.width) + s.offset[0]},${Math.floor(i / s.width) + s.offset[1]}`,
      {
        rgb: `${color.data[i * 4]},${color.data[i * 4 + 1]},${color.data[i * 4 + 2]}`,
        q: depthFromBytes(
          depth.data[i * 4] as number,
          depth.data[i * 4 + 1] as number,
        ),
      },
    );
  }
  return out;
}

export const at = (key: string): [number, number] =>
  key.split(",").map(Number) as [number, number];

/** A module sprite moved by whole pixels: metric translation across the camera plane only. */
export const moved = (image: Image, dx: number, dy: number): Image =>
  new Map(
    [...image].map(([key, p]) => {
      const [x, y] = at(key);
      return [`${x + dx},${y + dy}`, p];
    }),
  );

/** Nearest depth wins. */
export function composite(images: readonly Image[]): Image {
  const out = new Map<string, Pixel>();
  for (const image of images)
    for (const [key, p] of image) {
      const have = out.get(key);
      if (!have || p.q > have.q) out.set(key, p);
    }
  return out;
}

interface Discrepancy {
  readonly pixels: number;
  readonly missing: number;
  readonly extra: number;
  readonly colorDifferences: number;
  /** Color differences with a fully covered 3 x 3 neighborhood of one surface color: not edges. */
  readonly interiorColorDifferences: number;
  readonly depthDifferences: number;
  readonly maxDepthQuanta: number;
}

export function compare(combined: Image, parts: Image): Discrepancy {
  let missing = 0;
  let color = 0;
  let interior = 0;
  let depth = 0;
  let worst = 0;
  for (const [key, a] of combined) {
    const b = parts.get(key);
    if (!b) {
      missing++;
      continue;
    }
    const d = Math.abs(a.q - b.q);
    worst = Math.max(worst, d);
    if (d > 1) depth++;
    if (a.rgb === b.rgb) continue;
    color++;
    const [x, y] = at(key);
    let flat = true;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++)
        if (combined.get(`${x + i},${y + j}`)?.rgb !== a.rgb) flat = false;
    if (flat) interior++;
  }
  const extra = [...parts.keys()].filter((k) => !combined.has(k)).length;
  return {
    pixels: combined.size,
    missing,
    extra,
    colorDifferences: color,
    interiorColorDifferences: interior,
    depthDifferences: depth,
    maxDepthQuanta: worst,
  };
}
const exact = (d: Discrepancy): void => {
  expect(d.pixels).toBeGreaterThan(1000);
  expect([d.missing, d.extra, d.colorDifferences, d.depthDifferences]).toEqual([
    0, 0, 0, 0,
  ]);
};

// ---- analytic surfaces ---------------------------------------------------------------------------

type V = [number, number, number];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const RAD = Math.PI / 180;

function camera(view: ViewName) {
  const a = VIEWS[view].azimuth * RAD;
  const e = VIEWS[view].elevation * RAD;
  return {
    right: [Math.cos(a), 0, -Math.sin(a)] as V,
    up: [
      -Math.sin(e) * Math.sin(a),
      Math.cos(e),
      -Math.sin(e) * Math.cos(a),
    ] as V,
    toward: [
      Math.cos(e) * Math.sin(a),
      Math.sin(e),
      Math.cos(e) * Math.cos(a),
    ] as V,
  };
}

/** A rectangle in the scene (meters) with its pattern: cell (u, v) cm from `origin` -> color. */
interface Surface {
  readonly name: string;
  readonly origin: V;
  readonly u: V;
  readonly v: V;
  readonly size: readonly [number, number];
  readonly offset: readonly [number, number];
  readonly color: (u: number, v: number) => string;
}

interface SurfaceCheck {
  readonly surface: string;
  /** Pixels showing this surface, all with the formula's color and the analytic depth. */
  readonly checked: number;
  readonly occluded: number;
  readonly wrongColor: number;
  /** Pixels whose ray meets the surface but show nothing, or something farther. */
  readonly holes: number;
}

/** Every pixel center whose ray meets the surface, against the image. */
function check(image: Image, view: ViewName, s: Surface): SurfaceCheck {
  const c = camera(view);
  const n: V = [
    s.u[1] * s.v[2] - s.u[2] * s.v[1],
    s.u[2] * s.v[0] - s.u[0] * s.v[2],
    s.u[0] * s.v[1] - s.u[1] * s.v[0],
  ];
  const facing = dot(n, c.toward);
  expect(facing, `${s.name} faces the ${view} camera`).toBeGreaterThan(0.2);
  const corners = [0, 1].flatMap((i) =>
    [0, 1].map(
      (j): V =>
        [0, 1, 2].map(
          (k) =>
            (s.origin[k] as number) +
            ((s.u[k] as number) * i * s.size[0]) / 100 +
            ((s.v[k] as number) * j * s.size[1]) / 100,
        ) as V,
    ),
  );
  const xs = corners.map((p) => dot(p, c.right) * PPU);
  const ys = corners.map((p) => -dot(p, c.up) * PPU);
  let checked = 0;
  let occluded = 0;
  let wrong = 0;
  let holes = 0;
  for (let y = Math.floor(Math.min(...ys)); y < Math.max(...ys); y++)
    for (let x = Math.floor(Math.min(...xs)); x < Math.max(...xs); x++) {
      const across = (x + 0.5) / PPU;
      const down = -(y + 0.5) / PPU;
      const base = c.right.map(
        (r, k) => r * across + (c.up[k] as number) * down,
      ) as V;
      const t =
        dot(n, s.origin.map((o, k) => o - (base[k] as number)) as V) / facing;
      const rel = base.map(
        (b, k) => b + (c.toward[k] as number) * t - (s.origin[k] as number),
      ) as V;
      const u = dot(rel, s.u) * 100;
      const v = dot(rel, s.v) * 100;
      // samples on a cell boundary or a surface edge have no unambiguous color
      const edge = (q: number) => Math.abs(q - Math.round(q)) < 0.02;
      if (u < 0 || v < 0 || u >= s.size[0] || v >= s.size[1]) continue;
      if (edge(u) || edge(v)) continue;
      const p = image.get(`${x},${y}`);
      const depth = p ? DEPTH.min + p.q * QUANTUM : Number.NEGATIVE_INFINITY;
      if (depth > t + 2 * QUANTUM + 1e-5) occluded++;
      else if (!p || depth < t - 2 * QUANTUM - 1e-5) holes++;
      else {
        checked++;
        const want = s.color(
          s.offset[0] + Math.floor(u),
          s.offset[1] + Math.floor(v),
        );
        if (p.rgb !== want) wrong++;
      }
    }
  return { surface: s.name, checked, occluded, wrongColor: wrong, holes };
}

function expectSurfaces(
  image: Image,
  view: ViewName,
  surfaces: readonly Surface[],
  least = 500,
): SurfaceCheck[] {
  return surfaces.map((s) => {
    const r = check(image, view, s);
    expect({ ...r, checked: r.checked > least }).toEqual({
      surface: s.name,
      checked: true,
      occluded: r.occluded,
      wrongColor: 0,
      holes: 0,
    });
    return r;
  });
}

const X: V = [1, 0, 0];
const Y: V = [0, 1, 0];
const BACK: V = [0, 0, -1];

const wallSurface = (
  name: string,
  origin: V,
  u: V,
  length: number,
  from: number,
): Surface => ({
  name,
  origin,
  u,
  v: Y,
  size: [length, 60],
  offset: [from, 0],
  color: brickColor,
});
const WALL_A = wallSurface("wall a", [0, 0, 0.1], X, 73, 0);
const WALL_B = wallSurface("wall b", [0.73, 0, 0.1], X, 91, 73);
/** After the inner corner the run heads toward +z, its face toward -x. */
const WALL_C = wallSurface("wall c", [1.64, 0, 0.1], [0, 0, 1], 67, 164);
/** Module b alone at its own origin. */
const WALL_B_ALONE = wallSurface("wall b alone", [0, 0, 0.1], X, 91, 73);

/** Fixed-axis X, then Y, then Z (degrees). */
function turn([x, y, z]: V, [a, b, c]: V): V {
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
const DETACHED: V = [12, 25, 8];
const WALL_B_DETACHED: Surface = {
  ...wallSurface("wall b detached", turn([0, 0, 0.1], DETACHED), X, 91, 73),
  u: turn(X, DETACHED),
  v: turn(Y, DETACHED),
};

const COS30 = Math.cos(30 * RAD);
const terrainSurface = (
  name: string,
  origin: V,
  u: V,
  length: number,
  from: number,
): Surface => ({
  name,
  origin,
  u,
  v: BACK,
  size: [length, 60],
  offset: [from, 0],
  color: grassColor,
});
const FLAT = terrainSurface("flat", [0, 0, 0.6], X, 80, 0);
const INCLINE = terrainSurface(
  "incline",
  [0.8, 0, 0.6],
  [COS30, 0.5, 0],
  70,
  80,
);

const PATCHES = {
  p00: { u: 0, v: 0, width: 23, depth: 19 },
  p10: { u: 23, v: 0, width: 37, depth: 19 },
  p01: { u: 0, v: 19, width: 23, depth: 31 },
  p11: { u: 23, v: 19, width: 37, depth: 31 },
} as const;
const PAVING: Surface = {
  name: "paving",
  origin: [0, 0, 0.5],
  u: X,
  v: BACK,
  size: [60, 50],
  offset: [0, 0],
  color: pavingColor,
};

// ---- production and artifacts --------------------------------------------------------------------

/** Realize one reference asset and publish it with each named profile. */
async function produced(
  ctx: GroupContext,
  asset: string,
  profiles: readonly ViewName[],
): Promise<Partial<Record<ViewName, { pkg: Pkg; image: Image }>>> {
  const key = `continuity:${asset}`;
  await openSession(ctx).run(
    "realize",
    "--source",
    SOURCE,
    "--asset",
    asset,
    "--key",
    key,
  );
  const out: Partial<Record<ViewName, { pkg: Pkg; image: Image }>> = {};
  for (const profile of profiles) {
    const dir = join(ctx.artifactDir, "continuity", `${asset}-${profile}`);
    await produceOk(ctx, { key, profile, outputDir: dir });
    const pkg = await readPackage(dir);
    await expectClosedPackage(pkg);
    out[profile] = { pkg, image: await imageOf(pkg) };
  }
  await op(ctx.page, "release", key);
  return out;
}

/** Everything a consumer needs equal before layering independent sprites. */
const registration = (pkg: Pkg): string =>
  JSON.stringify([
    pkg.manifest.profile,
    pkg.manifest.directions,
    pkg.manifest.orientations,
    pkg.manifest.frames,
  ]);

async function keepSprite(name: string, pkg: Pkg) {
  const s = pkg.manifest.sprites[0] as Pkg["manifest"]["sprites"][number];
  const files = { color: `${name}-color.png`, depth: `${name}-depth.png` };
  await copyFile(
    join(pkg.dir, s.colorPath as string),
    join(CONTINUITY_REVIEW_DIR, "sprites", files.color),
  );
  await copyFile(
    join(pkg.dir, s.depthPath as string),
    join(CONTINUITY_REVIEW_DIR, "sprites", files.depth),
  );
  return {
    ...files,
    offset: s.offset,
    size: [s.width, s.height],
  };
}

export function view(label: string, image: Image): SheetView {
  const points = [...image.keys()].map(at);
  const x = Math.min(...points.map((p) => p[0]));
  const y = Math.min(...points.map((p) => p[1]));
  const width = Math.max(...points.map((p) => p[0])) - x + 1;
  const height = Math.max(...points.map((p) => p[1])) - y + 1;
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [key, p] of image) {
    const [i, j] = at(key);
    data.set(
      [...p.rgb.split(",").map(Number), 255],
      ((j - y) * width + (i - x)) * 4,
    );
  }
  return { label, offset: [x, y], image: { width, height, data } };
}

/** The pixels of an image inside [x0, x1) x [y0, y1). */
const crop = (
  image: Image,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
): Image =>
  new Map(
    [...image].filter(([key]) => {
      const [x, y] = at(key);
      return x >= x0 && x < x1 && y >= y0 && y < y1;
    }),
  );

async function sheet(
  name: string,
  views: readonly SheetView[],
  sheetScale = 1,
  columns = 2,
): Promise<void> {
  const { image } = composeSheet(views, { sheetScale, columns });
  await writeFile(
    join(CONTINUITY_REVIEW_DIR, name),
    encodePngBytes(
      image.width,
      image.height,
      image.data,
      (raw) => new Uint8Array(deflateSync(raw)),
    ),
  );
}

export async function continuity(ctx: GroupContext): Promise<void> {
  await rm(join(ctx.artifactDir, "continuity"), {
    recursive: true,
    force: true,
  });
  await mkdir(join(ctx.artifactDir, "continuity"), { recursive: true });
  await rm(CONTINUITY_REVIEW_DIR, { recursive: true, force: true });
  await mkdir(join(CONTINUITY_REVIEW_DIR, "sprites"), { recursive: true });
  const evidence: Record<string, unknown> = {
    source: SOURCE,
    pixelsPerMeter: PPU,
    depthRangeMeters: [DEPTH.min, DEPTH.max],
    metersPerDepthQuantum: QUANTUM,
    views: VIEWS,
    compositor: "test only: nearest depth wins, on the common origin lattice",
    compositionScope:
      "module-at-origin sprites are translated only where the projected translation is whole pixels (wall front, paving top); corner and terrain comparisons use modules produced alone at their authored place. Other translations and resampling are not exercised.",
  };
  const sprites: Record<string, unknown> = {};

  await ctx.scenario(
    "continuity",
    "independently produced walls continue one brick pattern, translated, around a corner and turned",
    async () => {
      const a = await produced(ctx, "wall_a", ["front", "corner"]);
      const b = await produced(ctx, "wall_b", ["front"]);
      const bPlaced = await produced(ctx, "wall_b_placed", ["corner"]);
      const bReset = await produced(ctx, "wall_b_reset", ["front"]);
      const cPlaced = await produced(ctx, "wall_c_placed", ["corner"]);
      const pair = await produced(ctx, "wall_pair", ["front"]);
      const run = await produced(ctx, "wall_combined", ["corner"]);
      const detached = await produced(ctx, "wall_b_detached", ["front"]);
      const get = <T>(x: T | undefined): T => x as T;
      const A = get(a.front);
      const B = get(b.front);
      const PAIR = get(pair.front);
      expect(registration(B.pkg)).toBe(registration(PAIR.pkg));
      expect(registration(A.pkg)).toBe(registration(PAIR.pkg));

      // module b's own sprite, placed 73 cm along the run: 146 px, no depth change in this view
      const shift = 0.73 * PPU;
      expect(Number.isInteger(Math.round(shift * 1e9) / 1e9)).toBe(true);
      const translated = composite([
        A.image,
        moved(B.image, Math.round(shift), 0),
      ]);
      const front = compare(PAIR.image, translated);
      exact(front);

      const corner = [a.corner, bPlaced.corner, cPlaced.corner].map((x) =>
        get(x),
      );
      for (const x of corner)
        expect(registration(x.pkg)).toBe(registration(get(run.corner).pkg));
      const cornerParts = composite(corner.map((x) => x.image));
      const cornerDiff = compare(get(run.corner).image, cornerParts);
      exact(cornerDiff);

      // negative control: the second module with its offset reset to zero
      const resetParts = composite([A.image, get(bReset.front).image]);
      const reset = compare(PAIR.image, resetParts);
      expect([reset.missing, reset.extra, reset.depthDifferences]).toEqual([
        0, 0, 0,
      ]);
      expect(reset.interiorColorDifferences).toBeGreaterThan(500);

      evidence.wall = {
        offsetsCm: { a: [0, 0], b: [73, 0], c: [164, 0] },
        frontTranslatedSpritesAgainstCombined: front,
        cornerPlacedSpritesAgainstCombined: cornerDiff,
        negativeControlResetOffsetOfB: reset,
        surfaces: {
          pairFront: expectSurfaces(PAIR.image, "front", [WALL_A, WALL_B]),
          aAlone: expectSurfaces(A.image, "front", [WALL_A]),
          bAlone: expectSurfaces(B.image, "front", [WALL_B_ALONE]),
          runCorner: expectSurfaces(get(run.corner).image, "corner", [
            WALL_A,
            WALL_B,
            WALL_C,
          ]),
          bDetachedTurned12_25_8: expectSurfaces(
            get(detached.front).image,
            "front",
            [WALL_B_DETACHED],
          ),
        },
      };
      sprites.wall = [
        await keepSprite("wall-a-front", A.pkg),
        await keepSprite("wall-b-front", B.pkg),
        await keepSprite("wall-a-corner", get(a.corner).pkg),
        await keepSprite("wall-b-corner", get(bPlaced.corner).pkg),
        await keepSprite("wall-c-corner", get(cPlaced.corner).pkg),
        await keepSprite("wall-pair-front-combined", PAIR.pkg),
        await keepSprite("wall-run-corner-combined", get(run.corner).pkg),
        await keepSprite("wall-b-detached-front", get(detached.front).pkg),
      ];
      await sheet("walls.png", [
        view("COMBINED A B", PAIR.image),
        view("A AND B MOVED 73 CM", translated),
        view("A ALONE", A.image),
        view("B ALONE", B.image),
        view("COMBINED RUN CORNER", get(run.corner).image),
        view("THREE SPRITES CORNER", cornerParts),
        view("B DETACHED TURNED", get(detached.front).image),
        view("CONTROL B OFFSET 0", resetParts),
      ]);
      // the joint at u = 73 cm, enlarged
      const seam = [116, -120, 176, -60] as const;
      await sheet(
        "walls-joint.png",
        [
          view("COMBINED", crop(PAIR.image, seam)),
          view("SPRITES", crop(translated, seam)),
          view("CONTROL", crop(resetParts, seam)),
        ],
        6,
        3,
      );
    },
  );

  await ctx.scenario(
    "continuity",
    "flat and inclined terrain slabs continue one variation field across their shared edge",
    async () => {
      const flat = await produced(ctx, "terrain_flat", ["top", "oblique"]);
      const incline = await produced(ctx, "terrain_incline", [
        "top",
        "oblique",
      ]);
      const both = await produced(ctx, "terrain_combined", ["top", "oblique"]);
      const report: Record<string, unknown> = {
        offsetsCm: { flat: [0, 0], incline: [80, 0] },
      };
      const views: SheetView[] = [];
      for (const name of ["top", "oblique"] as const) {
        const parts = [flat[name], incline[name]].map(
          (x) => x as { pkg: Pkg; image: Image },
        );
        const whole = both[name] as { pkg: Pkg; image: Image };
        for (const p of parts)
          expect(registration(p.pkg)).toBe(registration(whole.pkg));
        const stacked = composite(parts.map((p) => p.image));
        const diff = compare(whole.image, stacked);
        exact(diff);
        report[name] = {
          spritesAgainstCombined: diff,
          surfaces: expectSurfaces(whole.image, name, [FLAT, INCLINE]),
        };
        views.push(
          view(`COMBINED ${name}`.toUpperCase(), whole.image),
          view(`SPRITES ${name}`.toUpperCase(), stacked),
        );
        sprites[`terrain-${name}`] = [
          await keepSprite(
            `terrain-flat-${name}`,
            (parts[0] as never as { pkg: Pkg }).pkg,
          ),
          await keepSprite(
            `terrain-incline-${name}`,
            (parts[1] as never as { pkg: Pkg }).pkg,
          ),
          await keepSprite(`terrain-${name}-combined`, whole.pkg),
        ];
      }
      evidence.terrain = report;
      await sheet("terrain.png", views);
    },
  );

  await ctx.scenario(
    "continuity",
    "four paving patches cut off the tile lattice compose into the combined paving",
    async () => {
      const combined = (await produced(ctx, "paving_combined", ["top"]))
        .top as { pkg: Pkg; image: Image };
      const placed: Image[] = [];
      const alone: SheetView[] = [];
      const surfaces: SurfaceCheck[] = [];
      const kept: unknown[] = [
        await keepSprite("paving-combined-top", combined.pkg),
      ];
      for (const [name, p] of Object.entries(PATCHES)) {
        const one = (await produced(ctx, `paving_${name}`, ["top"])).top as {
          pkg: Pkg;
          image: Image;
        };
        expect(registration(one.pkg)).toBe(registration(combined.pkg));
        surfaces.push(
          ...expectSurfaces(one.image, "top", [
            {
              ...PAVING,
              name: `patch ${name}`,
              origin: [0, 0, p.depth / 100],
              size: [p.width, p.depth],
              offset: [p.u, p.v],
            },
          ]),
        );
        // the patch's own sprite placed at x = u, z = 50 - v - depth (screen down is +z)
        placed.push(moved(one.image, p.u * 2, (50 - p.v - p.depth) * 2));
        alone.push(view(`PATCH ${name} ALONE`.toUpperCase(), one.image));
        kept.push(await keepSprite(`paving-${name}-top`, one.pkg));
      }
      const stacked = composite(placed);
      const diff = compare(combined.image, stacked);
      exact(diff);
      surfaces.push(...expectSurfaces(combined.image, "top", [PAVING]));
      evidence.paving = {
        offsetsCm: Object.fromEntries(
          Object.entries(PATCHES).map(([k, p]) => [k, [p.u, p.v]]),
        ),
        translatedSpritesAgainstCombined: diff,
        surfaces,
      };
      sprites.paving = kept;
      await sheet(
        "paving.png",
        [
          view("COMBINED", combined.image),
          view("FOUR SPRITES MOVED", stacked),
          ...alone,
        ],
        2,
      );
      evidence.sprites = sprites;
      await writeFile(
        join(CONTINUITY_REVIEW_DIR, "evidence.json"),
        `${JSON.stringify(evidence, null, 2)}\n`,
      );
    },
  );
}
