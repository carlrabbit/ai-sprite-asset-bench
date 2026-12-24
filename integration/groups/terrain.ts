/**
 * terrain: the M0025 A1 stepped meadow and rock escarpment produced by the plugin inside the real
 * editor, as combined scenes, as one independent sprite per module and as modules alone at their
 * own origin. Independent sprites are recomposed by depth (test code only) and compared with the
 * combined production. Workloads are timed as they run; review sheets, representative sprites and
 * the measurements are written to the tracked review folder, complete packages under .tmp.
 */
import { expect } from "bun:test";
import {
  copyFile,
  cp,
  mkdir,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { cpus, release, totalmem } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import * as meadow from "../../productions/terrain_reference/grid/meadow";
import * as rock from "../../productions/terrain_reference/rock/escarpment";
import type { ModelRef } from "../../src/author/physical";
import { author } from "../../src/authoring/asset";
import { depthFromBytes, encodePngBytes } from "../../src/preview/production";
import { composeSheet, type SheetView } from "../../src/preview/sheet";
import { repoRegistry } from "../../tests/unit/authoring/helpers";
import type { GroupContext } from "../context";
import { TERRAIN_OUTPUT_DIR, TERRAIN_REVIEW_DIR } from "../review";
import { asset as cli, openSession } from "../session";
import { compare, composite, type Image, view } from "./continuity";
import { expectClosedPackage, readPackage } from "./production";

type Pkg = Awaited<ReturnType<typeof readPackage>>;
type Sprite = Pkg["manifest"]["sprites"][number];
const PPU = 64;
const DEPTH = { min: -16, max: 16 };
const QUANTUM = (DEPTH.max - DEPTH.min) / 65535;

const SOURCES = {
  meadow: "productions/terrain_reference/grid/meadow.ts",
  rock: "productions/terrain_reference/rock/escarpment.ts",
} as const;
type Scene = keyof typeof SOURCES;

const ms = (from: number): number => Math.round(performance.now() - from);

async function imageOfSprite(pkg: Pkg, s: Sprite): Promise<Image> {
  const color = await pkg.png(s.colorPath as string);
  const depth = await pkg.png(s.depthPath as string);
  const out = new Map<string, { rgb: string; q: number }>();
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
const imagesOf = (pkg: Pkg): Promise<Image[]> =>
  Promise.all(pkg.manifest.sprites.map((s) => imageOfSprite(pkg, s)));
const single = async (pkg: Pkg): Promise<Image> => {
  expect(pkg.manifest.sprites).toHaveLength(1);
  return imageOfSprite(pkg, pkg.manifest.sprites[0] as Sprite);
};

interface Run {
  readonly asset: string;
  readonly profile: string;
  readonly realizeMs: number;
  readonly realizedCuboids: number;
  readonly produceMs: number;
  readonly pluginElapsedMs: number;
  readonly sprites: number;
  readonly bytes: number;
}

/** Realize one asset in the warm session editor and publish it with each profile, timed. */
async function produced(
  ctx: GroupContext,
  scene: Scene,
  asset: string,
  profiles: readonly string[],
  runs: Run[],
): Promise<Record<string, Pkg>> {
  const session = openSession(ctx);
  const key = `terrain:${asset}`;
  let t = performance.now();
  await session.run(
    "realize",
    "--source",
    SOURCES[scene],
    "--asset",
    asset,
    "--key",
    key,
  );
  const realizeMs = ms(t);
  const realizedCuboids = await ctx.page.evaluate(
    () =>
      (globalThis as unknown as { Cube: { all: unknown[] } }).Cube.all.length,
  );
  const out: Record<string, Pkg> = {};
  for (const profile of profiles) {
    // the editor's plugin writes only inside the run's own folder; copied out below
    const dir = join(ctx.artifactDir, "terrain", scene, `${asset}-${profile}`);
    t = performance.now();
    const r = await session.run(
      "produce",
      "--key",
      key,
      "--profile",
      profile,
      "--out",
      dir,
    );
    const produceMs = ms(t);
    await expectClosedPackage(await readPackage(dir));
    const kept = join(TERRAIN_OUTPUT_DIR, scene, `${asset}-${profile}`);
    await cp(dir, kept, { recursive: true });
    const pkg = await readPackage(kept);
    out[profile] = pkg;
    runs.push({
      asset,
      profile,
      realizeMs,
      realizedCuboids,
      produceMs,
      pluginElapsedMs: r.production.elapsedMs,
      sprites: r.production.counts.sprites,
      bytes: r.production.counts.bytesWritten,
    });
  }
  await session.run("release", "--key", key);
  return out;
}

/** A separate CLI process: its own editor, so process and editor startup are included. */
async function coldProduce(scene: Scene, asset: string, tag: string) {
  const out = join(TERRAIN_OUTPUT_DIR, scene, tag);
  const t = performance.now();
  const r = await cli([
    "produce",
    "--source",
    SOURCES[scene],
    "--asset",
    asset,
    "--profile",
    "oblique",
    "--out",
    out,
  ]);
  expect(r.code).toBe(0);
  return {
    asset,
    profile: "oblique",
    wallMs: ms(t),
    pluginElapsedMs: r.json.production.elapsedMs as number,
    sprites: r.json.production.counts.sprites as number,
    bytes: r.json.production.counts.bytesWritten as number,
  };
}

/** `resolve --detail` as its own process: wall time and the source-side counts it reports. */
async function resolved(scene: Scene, asset: string) {
  const t = performance.now();
  const r = await cli([
    "resolve",
    "--source",
    SOURCES[scene],
    "--asset",
    asset,
    "--detail",
  ]);
  expect(r.code).toBe(0);
  return {
    asset,
    wallMsColdProcess: ms(t),
    inputCuboids: r.json.pieces as number,
    componentsIncludingRoot: r.json.components.length as number,
    appearanceTotals: r.json.appearance.totals,
    warnings: r.json.diagnostics.length as number,
    occupiedSizeCm: r.json.occupied_size_cm,
  };
}

/** Distinct geometry and geometry+appearance configurations among the direct children. */
async function variants(assetDef: { model: unknown }) {
  const a = author(await repoRegistry(), {
    use: assetDef.model as ModelRef,
    name: "r",
  });
  const children = new Map<string, { geometry: string[]; look: string[] }>();
  const of = (component: string) => {
    const name = component.split("/")[1] as string;
    let c = children.get(name);
    if (!c) {
      c = { geometry: [], look: [] };
      children.set(name, c);
    }
    return c;
  };
  const origin = new Map<string, number[]>(
    a.flat.components
      .filter((c) => c.path.split("/").length === 2)
      .map((c) => [c.path.split("/")[1] as string, [...c.local.t]]),
  );
  const rel = (component: string, p: readonly number[]) =>
    p.map(
      (v, i) => v - (origin.get(component.split("/")[1] as string)?.[i] ?? 0),
    );
  for (const p of a.flat.pieces)
    of(p.component).geometry.push(
      JSON.stringify([
        rel(p.component, p.box.min),
        rel(p.component, p.box.max),
        p.material,
      ]),
    );
  for (const layer of a.appearance.layers) {
    const region = a.flat.regions.find((r) => r.ref === layer.region);
    if (!region) continue;
    of(region.component).look.push(
      JSON.stringify([rel(region.component, region.frame.t), layer.cells]),
    );
  }
  const signatures = [...children.values()].map((c) => ({
    geometry: c.geometry.sort().join(),
    look: c.look.sort().join(),
  }));
  return {
    instances: signatures.length,
    geometryVariants: new Set(signatures.map((s) => s.geometry)).size,
    appearanceVariants: new Set(signatures.map((s) => s.geometry + s.look))
      .size,
  };
}

/** A module-alone sprite moved to its scene position by the projected translation (rounded). */
function placed(image: Image, [x, y, z]: readonly number[]): Image {
  const a = (315 * Math.PI) / 180;
  const e = (35 * Math.PI) / 180;
  const p = [(x ?? 0) / 100, (y ?? 0) / 100, (z ?? 0) / 100] as const;
  const dot = (v: readonly number[]) =>
    p.reduce((n, c, i) => n + c * (v[i] as number), 0);
  const dx = dot([Math.cos(a), 0, -Math.sin(a)]) * PPU;
  const dy =
    -dot([
      -Math.sin(e) * Math.sin(a),
      Math.cos(e),
      -Math.sin(e) * Math.cos(a),
    ]) * PPU;
  const dq = Math.round(
    dot([Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]) /
      QUANTUM,
  );
  return new Map(
    [...image].map(([key, px]) => {
      const [u, v] = key.split(",").map(Number) as [number, number];
      return [
        `${u + Math.round(dx)},${v + Math.round(dy)}`,
        { rgb: px.rgb, q: px.q + dq },
      ];
    }),
  );
}

/** Everything a consumer needs equal before layering independent sprites. */
const registration = (pkg: Pkg): string =>
  JSON.stringify([
    pkg.manifest.profile,
    pkg.manifest.directions,
    pkg.manifest.orientations,
    pkg.manifest.frames,
  ]);

async function keep(name: string, pkg: Pkg, s: Sprite) {
  const files = { color: `${name}-color.png`, depth: `${name}-depth.png` };
  const dir = join(TERRAIN_REVIEW_DIR, "sprites");
  await copyFile(join(pkg.dir, s.colorPath as string), join(dir, files.color));
  await copyFile(join(pkg.dir, s.depthPath as string), join(dir, files.depth));
  return {
    name,
    ...files,
    layer: s.layerId,
    offset: s.offset,
    size: [s.width, s.height],
  };
}

async function sheet(
  name: string,
  views: readonly SheetView[],
  columns = 2,
): Promise<void> {
  const { image } = composeSheet(views, { sheetScale: 1, columns });
  await writeFile(
    join(TERRAIN_REVIEW_DIR, name),
    encodePngBytes(
      image.width,
      image.height,
      image.data,
      (raw) => new Uint8Array(deflateSync(raw)),
    ),
  );
}

/** Pixels of the images that differ from the combined one, as a picture (magenta). */
function differences(combined: Image, parts: Image): Image {
  return new Map(
    [...combined].map(([key, p]) => [
      key,
      parts.get(key)?.rgb === p.rgb
        ? {
            rgb: p.rgb
              .split(",")
              .map((c) => Math.round(Number(c) / 3))
              .join(),
            q: p.q,
          }
        : { rgb: "255,0,255", q: p.q },
    ]),
  );
}

async function bytesUnder(dir: string): Promise<number> {
  let n = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    n += e.isDirectory() ? await bytesUnder(p) : (await stat(p)).size;
  }
  return n;
}

export async function terrain(ctx: GroupContext): Promise<void> {
  await rm(TERRAIN_OUTPUT_DIR, { recursive: true, force: true });
  await rm(join(ctx.artifactDir, "terrain"), { recursive: true, force: true });
  await mkdir(join(ctx.artifactDir, "terrain", "meadow"), { recursive: true });
  await mkdir(join(ctx.artifactDir, "terrain", "rock"), { recursive: true });
  await mkdir(join(TERRAIN_OUTPUT_DIR, "meadow"), { recursive: true });
  await mkdir(join(TERRAIN_OUTPUT_DIR, "rock"), { recursive: true });
  await rm(TERRAIN_REVIEW_DIR, { recursive: true, force: true });
  await mkdir(join(TERRAIN_REVIEW_DIR, "sprites"), { recursive: true });

  const runs: Record<Scene, Run[]> = { meadow: [], rock: [] };
  const report: Record<Scene, Record<string, unknown>> = {
    meadow: {},
    rock: {},
  };
  const sprites: unknown[] = [];

  // ---- meadow ------------------------------------------------------------------------------------
  let meadowCombined: Image = new Map();
  let meadowPartition: Image[] = [];
  let meadowPkg: Pkg | undefined;
  let meadowParts: Pkg | undefined;

  await ctx.scenario(
    "terrain",
    "meadow: the combined scene and one independent sprite per column compose identically",
    async () => {
      report.meadow.resolve = await resolved("meadow", "meadow_combined");
      report.meadow.configurations = await variants(meadow.meadow_combined);
      const whole = await produced(
        ctx,
        "meadow",
        "meadow_combined",
        ["oblique", "top"],
        runs.meadow,
      );
      const parts = await produced(
        ctx,
        "meadow",
        "meadow_columns",
        ["oblique"],
        runs.meadow,
      );
      meadowPkg = whole.oblique as Pkg;
      meadowParts = parts.oblique as Pkg;
      expect(registration(meadowParts)).toBe(registration(meadowPkg));
      expect(meadowParts.manifest.sprites).toHaveLength(144);
      meadowCombined = await single(meadowPkg);
      meadowPartition = await imagesOf(meadowParts);
      // standalone sprites keep what their neighbors hide
      expect(meadowPartition.reduce((n, i) => n + i.size, 0)).toBeGreaterThan(
        meadowCombined.size,
      );
      const stacked = composite(meadowPartition);
      const diff = compare(meadowCombined, stacked);
      expect([diff.missing, diff.extra, diff.interiorColorDifferences]).toEqual(
        [0, 0, 0],
      );
      report.meadow.independentAgainstCombined = diff;
      const topImage = await single(whole.top as Pkg);
      await sheet("meadow.png", [
        view("COMBINED", meadowCombined),
        view("144 COLUMN SPRITES BY DEPTH", stacked),
        view("DIFFERENCES MAGENTA", differences(meadowCombined, stacked)),
      ]);
      await sheet("meadow-top.png", [view("TOP", topImage)], 1);
      sprites.push(
        await keep(
          "meadow-combined-oblique",
          meadowPkg,
          meadowPkg.manifest.sprites[0] as Sprite,
        ),
      );
    },
  );

  await ctx.scenario(
    "terrain",
    "meadow: representative columns alone, detail views and repeated single-module invocations",
    async () => {
      const views: SheetView[] = [];
      const detail: SheetView[] = [];
      const alone: Record<string, unknown> = {};
      for (const [name, variant] of Object.entries(meadow.VARIANTS)) {
        const [col, row] = variant.at;
        const out = await produced(
          ctx,
          "meadow",
          name,
          ["oblique", "detail"],
          runs.meadow,
        );
        const pkg = out.oblique as Pkg;
        expect(registration(pkg)).toBe(registration(meadowPkg as Pkg));
        const image = await single(pkg);
        const index = meadow.GRID.findIndex(
          (c) => c.col === col && c.row === row,
        );
        // only a scene configuration has a partition sprite to be compared with: the reusable at
        // its origin, moved by the projected translation (not a whole pixel count except at 0)
        const translated =
          variant.kind === "placed"
            ? compare(
                meadowPartition[index] as Image,
                placed(image, [col * 100, 0, row * 100]),
              )
            : undefined;
        if (name === "column_corner")
          expect([
            translated?.missing,
            translated?.extra,
            translated?.colorDifferences,
          ]).toEqual([0, 0, 0]);
        alone[name] = {
          column: [col, row],
          kind: variant.kind,
          ...(translated ? { translatedAgainstPartition: translated } : {}),
        };
        const label = name.replace("column_", "").toUpperCase();
        views.push(view(label, image));
        detail.push(view(`${label} 128 PX/M`, await single(out.detail as Pkg)));
        sprites.push(
          await keep(
            `meadow-${name}-alone`,
            pkg,
            pkg.manifest.sprites[0] as Sprite,
          ),
        );
        if (variant.kind === "placed")
          sprites.push(
            await keep(
              `meadow-${name}-placed`,
              meadowParts as Pkg,
              (meadowParts as Pkg).manifest.sprites[index] as Sprite,
            ),
          );
      }
      report.meadow.columnsAloneAtOrigin = alone;
      await sheet("meadow-columns.png", [...views, ...detail], 6);
    },
  );

  // ---- rock --------------------------------------------------------------------------------------
  let rockCombined: Image = new Map();
  let rockPartition: Image[] = [];
  let rockPkg: Pkg | undefined;
  let rockParts: Pkg | undefined;

  await ctx.scenario(
    "terrain",
    "rock: the combined scene and seven independent module sprites compose identically",
    async () => {
      report.rock.resolve = await resolved("rock", "escarpment_combined");
      report.rock.configurations = await variants(rock.escarpment_combined);
      const whole = await produced(
        ctx,
        "rock",
        "escarpment_combined",
        ["oblique", "front", "side"],
        runs.rock,
      );
      const parts = await produced(
        ctx,
        "rock",
        "escarpment_modules",
        ["oblique"],
        runs.rock,
      );
      rockPkg = whole.oblique as Pkg;
      rockParts = parts.oblique as Pkg;
      expect(registration(rockParts)).toBe(registration(rockPkg));
      expect(rockParts.manifest.sprites).toHaveLength(rock.MODULES.length);
      rockCombined = await single(rockPkg);
      rockPartition = await imagesOf(rockParts);
      expect(rockPartition.reduce((n, i) => n + i.size, 0)).toBeGreaterThan(
        rockCombined.size,
      );
      const stacked = composite(rockPartition);
      const diff = compare(rockCombined, stacked);
      expect([diff.missing, diff.extra, diff.interiorColorDifferences]).toEqual(
        [0, 0, 0],
      );
      report.rock.independentAgainstCombined = diff;
      await sheet("rock.png", [
        view("COMBINED", rockCombined),
        view("7 MODULE SPRITES BY DEPTH", stacked),
        view("FRONT", await single(whole.front as Pkg)),
        view("LEFT SIDE", await single(whole.side as Pkg)),
        view("DIFFERENCES MAGENTA", differences(rockCombined, stacked)),
      ]);
      sprites.push(
        await keep(
          "rock-combined-oblique",
          rockPkg,
          rockPkg.manifest.sprites[0] as Sprite,
        ),
      );
    },
  );

  await ctx.scenario(
    "terrain",
    "rock: every module alone at its origin, with cliff and stair detail",
    async () => {
      const origins: Record<string, readonly number[]> = {
        cliff_a: [0, 0, 0],
        cliff_b: [260, 0, 0],
        cliff_return: [600, 0, 0],
        stair: [360, 0, 300],
        terrace: [0, 0, 300],
        boulder: [0, 0, 600],
        ground: [rock.GROUND.x, 0, rock.GROUND.z],
      };
      const views: SheetView[] = [];
      const details: SheetView[] = [];
      const alone: Record<string, unknown> = {};
      for (const [index, name] of rock.MODULES.entries()) {
        const isDetail = ["cliff_a", "cliff_b", "stair"].includes(name);
        const out = await produced(
          ctx,
          "rock",
          `${name}_alone`,
          isDetail ? ["oblique", "detail"] : ["oblique"],
          runs.rock,
        );
        const pkg = out.oblique as Pkg;
        expect(registration(pkg)).toBe(registration(rockPkg as Pkg));
        const image = await single(pkg);
        const translated = compare(
          rockPartition[index] as Image,
          placed(image, origins[name] as number[]),
        );
        if (name === "cliff_a")
          expect([
            translated.missing,
            translated.extra,
            translated.colorDifferences,
          ]).toEqual([0, 0, 0]);
        alone[name] = {
          originCm: origins[name],
          translatedAgainstPartition: translated,
        };
        views.push(view(name.toUpperCase(), image));
        if (isDetail)
          details.push(
            view(`${name.toUpperCase()} 128`, await single(out.detail as Pkg)),
          );
        sprites.push(
          await keep(
            `rock-${name}-alone`,
            pkg,
            pkg.manifest.sprites[0] as Sprite,
          ),
          await keep(
            `rock-${name}-placed`,
            rockParts as Pkg,
            (rockParts as Pkg).manifest.sprites[index] as Sprite,
          ),
        );
      }
      report.rock.modulesAloneAtOrigin = alone;
      await sheet("rock-modules.png", views, 4);
      await sheet("rock-detail.png", details, 3);
    },
  );

  // ---- cold processes and the record -------------------------------------------------------------
  await ctx.scenario(
    "terrain",
    "cold CLI productions, each in its own editor",
    async () => {
      report.meadow.coldCli = [
        await coldProduce("meadow", "meadow_combined", "cold-combined"),
        await coldProduce("meadow", "meadow_columns", "cold-columns"),
        await coldProduce("meadow", "column_mid", "cold-one-column"),
      ];
    },
  );
  await ctx.scenario(
    "terrain",
    "cold CLI productions of the rock scene and the measurements",
    async () => {
      report.rock.coldCli = [
        await coldProduce("rock", "escarpment_combined", "cold-combined"),
        await coldProduce("rock", "escarpment_modules", "cold-modules"),
        await coldProduce("rock", "stair_alone", "cold-one-module"),
      ];
      const version = await ctx.page.evaluate(
        () =>
          (globalThis as unknown as { Blockbench: { version: string } })
            .Blockbench.version,
      );
      const profile = (meadowPkg as Pkg).manifest.profile;
      await writeFile(
        join(TERRAIN_REVIEW_DIR, "performance.json"),
        `${JSON.stringify(
          {
            host: {
              os: release(),
              cpu: cpus()[0]?.model,
              logicalCpus: cpus().length,
              memoryGiB: Math.round(totalmem() / 2 ** 30),
              bun: Bun.version,
              blockbench: version,
            },
            commonProfile: profile,
            conditions: {
              warm: "runs[]: one already started editor; realize and each produce timed separately; realizeMs repeats for the profiles of one realization",
              cold: "coldCli[] and resolve: a new process per command; coldCli includes starting and closing its own editor",
              notMeasured:
                "peak memory, GPU time and per-phase times inside realize are not exposed and were not measured",
            },
            definitions: {
              meadow: ["column"],
              rock: ["cliff", "stair", "terrace", "boulder", "ground"],
            },
            scenes: {
              meadow: { ...report.meadow, runs: runs.meadow },
              rock: { ...report.rock, runs: runs.rock },
            },
            retainedPackagesBytes: await bytesUnder(TERRAIN_OUTPUT_DIR),
          },
          null,
          2,
        )}\n`,
      );
      await writeFile(
        join(TERRAIN_REVIEW_DIR, "registration.json"),
        `${JSON.stringify(
          {
            manifest:
              "offsets are pixels relative to the projected scene origin (combined, placed) or module origin (alone); depth larger is nearer",
            profile,
            directions: (meadowPkg as Pkg).manifest.directions,
            sprites,
          },
          null,
          2,
        )}\n`,
      );
    },
  );
}
