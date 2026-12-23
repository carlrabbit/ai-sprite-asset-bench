/**
 * spatial: metric and sprite-plane maps, visible component identity, spatial sample times and
 * independent layer productions, produced by the plugin inside the real editor from the reference
 * sources. Published manifest and PNG bytes are read back and compared with geometry stated here
 * and an independent clipping oracle. The compositor below is test code only.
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
import { join } from "node:path";
import { hostFreeProduction, produceHostFree } from "../../src/cli/spatial";
import { evaluateSelection } from "../../src/cli/worker";
import { ROOT } from "../../src/host/host";
import type { Failure, ProduceResult } from "../../src/plugin/operations";
import {
  depthFromBytes,
  type Manifest,
  type ManifestSprite,
} from "../../src/preview/production";
import { type Decoded, pixelAt } from "../../tests/support/png";
import {
  boxPoints,
  coveredCells,
  type Pt,
  type Xyz,
  yaw,
} from "../../tests/support/spatial-oracle";
import { type GroupContext, op } from "../context";
import { openSession } from "../session";
import { produceOk, readPackage } from "./production";

const SEED = "tests/fixtures/spatial/seed.ts";
const MODULAR = "productions/spatial_reference/modular.ts";
type Pkg = Awaited<ReturnType<typeof readPackage>>;

// ---- hand-written yard geometry (meters) -----------------------------------------------------

type Box = readonly [Xyz, Xyz];
const WALLS: Box[] = [
  [
    [-2, 0, -1.5],
    [2, 2.5, -1.25],
  ],
  [
    [-2, 0, 1.25],
    [-0.5, 2.5, 1.5],
  ],
  [
    [0.5, 0, 1.25],
    [2, 2.5, 1.5],
  ],
  [
    [-2, 0, -1.25],
    [-1.75, 2.5, 1.25],
  ],
  [
    [1.75, 0, -1.25],
    [2, 2.5, 1.25],
  ],
];
const DOOR: Box[] = [
  [
    [-0.5, 0, 1.4],
    [0.5, 2.1, 1.45],
  ],
  [
    [0.32, 1, 1.45],
    [0.4, 1.08, 1.5],
  ],
];
const TABLE: Box[] = [
  [
    [-1.5, 0, -1],
    [-0.5, 0.75, -0.2],
  ],
];
const REST: Box[] = [
  [
    [-1.75, -0.05, -1.25],
    [1.75, 0, 1.25],
  ],
  [
    [-0.5, 2.1, 1.25],
    [0.5, 2.5, 1.5],
  ],
  [
    [-2.25, 2.5, -1.75],
    [2.25, 2.65, 1.75],
  ],
];
const HINGE: Pt = [-0.5, 1.42];
const TURNS = [0, 37];
const TIMES = [0, 0.137, 0.55, 1];

/** Corner sets of the house at one time and whole-target yaw. */
function shapes(
  still: Box[],
  swinging: Box[],
  time: number,
  degrees: number,
): Pt[][] {
  const solid = [
    ...still.map(([a, b]) => boxPoints(a, b)),
    ...swinging.map(([a, b]) =>
      boxPoints(a, b).map((p) => yaw(p, -90 * time, HINGE)),
    ),
  ];
  return solid.map((points) =>
    points.map((p): Pt => {
      const q = yaw(p, degrees);
      return [q[0] / 0.25, q[2] / 0.25];
    }),
  );
}

// ---- package reading -------------------------------------------------------------------------

async function cellsOf(
  pkg: Pkg,
  image: {
    path: string | null;
    offset: readonly [number, number];
    width: number;
    height: number;
    cells: number;
  },
): Promise<string[]> {
  if (!image.path) {
    expect(image.cells).toBe(0);
    return [];
  }
  const png = await pkg.png(image.path);
  expect([png.width, png.height]).toEqual([image.width, image.height]);
  const out: string[] = [];
  for (let i = 0; i < png.width * png.height; i++)
    if (png.data[i * 4 + 3])
      out.push(
        `${(i % png.width) + image.offset[0]},${Math.floor(i / png.width) + image.offset[1]}`,
      );
  expect(out.length).toBe(image.cells);
  return out.sort();
}

const groundMap = (
  m: Manifest,
  name: string,
  time: number,
  orientation: number,
) => {
  const e = m.spatial.maps
    .find((x) => x.name === name)
    ?.entries.find(
      (x) => x.timeIndex === time && x.orientationIndex === orientation,
    );
  if (!e) throw new Error(`no ground map ${name} ${time}/${orientation}`);
  return e;
};

const idAt = (png: Decoded, i: number): number =>
  ((png.data[i * 4] as number) << 16) |
  ((png.data[i * 4 + 1] as number) << 8) |
  (png.data[i * 4 + 2] as number);

/** Per-sprite closure of the identity channel; returns the ids seen per sprite. */
async function identities(pkg: Pkg): Promise<Map<ManifestSprite, Set<number>>> {
  const m = pkg.manifest;
  const seen = new Map<ManifestSprite, Set<number>>();
  for (const s of m.sprites) {
    if (!s.colorPath || !s.identityPath) {
      expect(s.identityPath).toBeNull();
      continue;
    }
    const color = await pkg.png(s.colorPath);
    const id = await pkg.png(s.identityPath);
    expect([id.width, id.height]).toEqual([color.width, color.height]);
    const allowed = new Set(
      m.components
        .filter((c) => c.partitions.includes(s.layerId))
        .map((c) => c.id),
    );
    const ids = new Set<number>();
    let broken = 0;
    for (let i = 0; i < id.width * id.height; i++) {
      const value = idAt(id, i);
      const covered = color.data[i * 4 + 3] !== 0;
      if (covered !== (value !== 0)) broken++;
      else if (covered) {
        if (!allowed.has(value) || id.data[i * 4 + 3] !== 255) broken++;
        ids.add(value);
      }
    }
    expect(broken).toBe(0);
    seen.set(s, ids);
  }
  return seen;
}

const componentId = (m: Manifest, name: string): number => {
  const c = m.components.find((x) => x.name === name);
  if (!c) throw new Error(`no component ${name}`);
  return c.id;
};

// ---- test compositor --------------------------------------------------------------------------

interface Pixel {
  q: number;
  priority: number;
  layer: string;
  color: string;
  component: string;
  tied: boolean;
}

/** Nearest depth wins, then priority, then layer id; `tied` marks equal nearest depths. */
async function composite(
  packages: readonly Pkg[],
  frame: number,
  direction: number,
): Promise<Map<string, Pixel>> {
  const out = new Map<string, Pixel>();
  for (const pkg of packages) {
    const m = pkg.manifest;
    for (const s of m.sprites) {
      if (s.frameIndex !== frame || s.directionIndex !== direction) continue;
      if (!s.colorPath || !s.depthPath || !s.identityPath) continue;
      const color = await pkg.png(s.colorPath);
      const depth = await pkg.png(s.depthPath);
      const id = await pkg.png(s.identityPath);
      const priority = m.layers.find((l) => l.id === s.layerId)?.priority ?? 0;
      for (let y = 0; y < s.height; y++)
        for (let x = 0; x < s.width; x++) {
          const c = pixelAt(color, x, y) as number[];
          if (!c[3]) continue;
          const d = pixelAt(depth, x, y) as number[];
          const q = depthFromBytes(d[0] as number, d[1] as number);
          const key = `${x + s.offset[0]},${y + s.offset[1]}`;
          const at = out.get(key);
          const layer = `${s.layerId}`;
          const next: Pixel = {
            q,
            priority,
            layer,
            color: c.join(","),
            // paths, not ids: the packages must agree on what a pixel is
            component: m.components[idAt(id, y * s.width + x) - 1]?.path ?? "?",
            tied: false,
          };
          if (!at || q > at.q) out.set(key, next);
          else if (q === at.q) {
            const wins =
              priority > at.priority ||
              (priority === at.priority && layer < at.layer);
            out.set(key, { ...(wins ? next : at), tied: true });
          }
        }
    }
  }
  return out;
}

/** What a consumer must find equal before layering independent packages. */
function compatible(a: Manifest, b: Manifest): boolean {
  const registration = (m: Manifest) =>
    JSON.stringify([
      m.profile,
      m.directions,
      m.orientations,
      m.frames,
      m.instances.map((i) =>
        i.samples.map((s) => [
          s.root.position,
          s.anchors.map((x) => [x.name, x.position, x.orientation]),
        ]),
      ),
    ]);
  return registration(a) === registration(b);
}

// ---- production -------------------------------------------------------------------------------

async function produced(
  ctx: GroupContext,
  name: string,
  select: readonly string[],
  profile: string,
): Promise<Pkg> {
  const key = `spatial:${name}`;
  await openSession(ctx).run("realize", ...select, "--key", key);
  const outputDir = join(ctx.artifactDir, "spatial", name);
  await produceOk(ctx, { key, profile, outputDir });
  await op(ctx.page, "release", key);
  return readPackage(outputDir);
}

const yard = ["--source", SEED, "--composition", "yard"] as const;
const near = (a: readonly number[], b: readonly number[], eps = 1e-6) => {
  expect(a.length).toBe(b.length);
  a.forEach((v, i) => {
    expect(Math.abs(v - (b[i] as number))).toBeLessThan(eps);
  });
};

export async function spatial(ctx: GroupContext): Promise<void> {
  const root = join(ctx.artifactDir, "spatial");
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });

  await ctx.scenario(
    "spatial",
    "building maps follow the door and the turned target; identity, regions and times close",
    async () => {
      const pkg = await produced(ctx, "yard", yard, "yard_oblique");
      const m = pkg.manifest;
      expect(m.identity).toEqual({ encoding: "rgb24", background: 0 });
      expect(m.spatial.times.map((t) => t.timeSeconds)).toEqual(TIMES);
      expect(m.frames.map((f) => f.timeSeconds)).toEqual([
        0, 0.2, 0.4, 0.6, 0.8, 1,
      ]);
      expect(m.events.map((e) => e.name)).toEqual(["door_half_open"]);

      // every ground map, time and orientation against the hand-written geometry
      const selections: Record<string, [Box[], Box[]]> = {
        movement: [[...WALLS, ...TABLE], DOOR],
        vision: [WALLS, DOOR],
        footprint: [[...WALLS, ...TABLE, ...REST], DOOR],
      };
      for (const [name, [still, swinging]] of Object.entries(selections))
        for (const [t, time] of TIMES.entries())
          for (const [o, degrees] of TURNS.entries())
            expect(await cellsOf(pkg, groundMap(m, name, t, o))).toEqual(
              [...coveredCells(shapes(still, swinging, time, degrees))].sort(),
            );
      // the doorway: blocked when closed, free when open
      const closed = await cellsOf(pkg, groundMap(m, "movement", 0, 0));
      const open = await cellsOf(pkg, groundMap(m, "movement", 3, 0));
      expect(closed).toContain("0,5");
      expect(open).not.toContain("0,5");
      // one physical map per selection, time and orientation: never one per view
      expect((await readdir(join(pkg.dir, "maps"))).length).toBe(
        m.spatial.maps.reduce((n, x) => n + x.entries.length, 0) +
          (m.visual?.maps.reduce((n, x) => n + x.entries.length, 0) ?? 0),
      );
      expect(m.spatial.maps.map((x) => x.entries.length)).toEqual([8, 8, 8, 8]);

      // evaluated door pose and the carried region
      for (const [t, time] of TIMES.entries()) {
        const sample = m.spatial.samples.find(
          (s) => s.timeIndex === t && s.orientationIndex === 0,
        );
        const door = sample?.components.find(
          (c) => c.componentId === componentId(m, "house/door"),
        );
        const corners = DOOR.flatMap(([a, b]) =>
          boxPoints(a, b).map((p) => yaw(p, -90 * time, HINGE)),
        );
        for (const [axis, pick] of [0, 1, 2].entries()) {
          const v = corners.map((p) => p[pick] as number);
          near([door?.bounds?.min[axis], door?.bounds?.max[axis]] as number[], [
            Math.min(...v),
            Math.max(...v),
          ]);
        }
        const handle = sample?.regions.find(
          (r) => r.regionId === "house:door:handle_zone",
        );
        near(
          handle?.vertices.flat() as number[],
          boxPoints([0.2, 0.8, 1.5], [0.5, 1.3, 1.9])
            .flatMap((p) => yaw(p, -90 * time, HINGE))
            .map((v) => v),
        );
      }

      // projected frames: the hinge frame's origin stays, its axes turn with the door, also at
      // frame times that have no physical sample (0.2, 0.4, 0.6, 0.8)
      const elevation = (35 * Math.PI) / 180;
      const seenAxes = new Set<string>();
      for (const view of m.visual.regions) {
        const time = m.frames[view.frameIndex]?.timeSeconds as number;
        const azimuth =
          (([0, 45][view.directionIndex] as number) * Math.PI) / 180;
        const turn = TURNS[view.orientationIndex] as number;
        // lattice pixels (right, down) of a world vector at 48 px per meter
        const screen = (v: Xyz): number[] => [
          (Math.cos(azimuth) * v[0] - Math.sin(azimuth) * v[2]) * 48,
          -(
            -Math.sin(azimuth) * Math.sin(elevation) * v[0] +
            Math.cos(elevation) * v[1] -
            Math.cos(azimuth) * Math.sin(elevation) * v[2]
          ) * 48,
        ];
        const at = view.regions.find(
          (r) => r.regionId === "house:door:hinge_axis",
        );
        expect(at?.outline).toEqual([]);
        near(at?.origin ?? [], screen(yaw([-0.5, 1, 1.42], turn)), 1e-6);
        for (const [name, axis] of [
          ["x", [1, 0, 0]],
          ["y", [0, 1, 0]],
          ["z", [0, 0, 1]],
        ] as const)
          near(
            at?.axes[name] ?? [],
            screen(yaw(yaw(axis, -90 * time), turn)),
            1e-6,
          );
        if (view.orientationIndex === 0 && view.directionIndex === 0)
          seenAxes.add(at?.axes.x.join(",") ?? "");
      }
      expect(m.visual.regions).toHaveLength(6 * 2 * 2);
      expect(seenAxes.size).toBe(6);

      // identity: registered, restricted to the partition, distinct per instance
      const seen = await identities(pkg);
      expect(seen.size).toBe(m.sprites.filter((s) => s.colorPath).length);
      const ids = new Set([...seen.values()].flatMap((s) => [...s]));
      for (const name of ["house/door", "stall_a", "stall_b"])
        expect(ids.has(componentId(m, name))).toBe(true);
      expect(componentId(m, "stall_a")).not.toBe(componentId(m, "stall_b"));
      expect(m.components.find((c) => c.name === "stall_a")?.assetId).toBe(
        m.components.find((c) => c.name === "stall_b")?.assetId,
      );

      // the porch map and outline reach below everything the color crop holds
      const porch = m.visual.maps.find((x) => x.name === "porch_screen");
      const entry = porch?.entries.find(
        (e) =>
          e.frameIndex === 0 &&
          e.orientationIndex === 0 &&
          e.directionIndex === 0,
      );
      const bottom = Math.max(
        ...m.sprites
          .filter(
            (s) =>
              s.frameIndex === 0 &&
              s.orientationIndex === 0 &&
              s.directionIndex === 0 &&
              s.layerId.startsWith("house/"),
          )
          .map((s) => s.offset[1] + s.height),
      );
      expect((entry?.offset[1] ?? 0) + (entry?.height ?? 0)).toBeGreaterThan(
        bottom,
      );
      expect(await cellsOf(pkg, entry as never)).not.toHaveLength(0);
      // the sprite-plane wall map covers every visible pixel of the selected walls
      const wallIds = new Set(
        ["north", "south", "west", "east"].map((n) =>
          componentId(m, `house/${n}`),
        ),
      );
      for (const e of m.visual.maps.find((x) => x.name === "walls_screen")
        ?.entries ?? []) {
        const cells = new Set(await cellsOf(pkg, e));
        const s = m.sprites.find(
          (x) =>
            x.layerId === "house/walls" &&
            x.frameIndex === e.frameIndex &&
            x.orientationIndex === e.orientationIndex &&
            x.directionIndex === e.directionIndex,
        );
        const png = await pkg.png(s?.identityPath as string);
        let outside = 0;
        for (let i = 0; i < png.width * png.height; i++)
          if (
            wallIds.has(idAt(png, i)) &&
            !cells.has(
              `${(i % png.width) + (s?.offset[0] as number)},${Math.floor(i / png.width) + (s?.offset[1] as number)}`,
            )
          )
            outside++;
        expect(outside).toBe(0);
      }
    },
  );

  await ctx.scenario(
    "spatial",
    "a hidden wall is absent from identity and present in the maps",
    async () => {
      const pkg = await produced(ctx, "level", yard, "yard_level");
      const m = pkg.manifest;
      const seen = await identities(pkg);
      const walls = [...seen].find(
        ([s]) => s.layerId === "house/walls" && s.frameIndex === 0,
      )?.[1] as Set<number>;
      const sides = ["house/east", "house/west"].map((n) =>
        walls.has(componentId(m, n)),
      );
      expect(sides.filter(Boolean)).toHaveLength(1);
      // spatial facts without maps in the profile: every evaluated wall has bounds
      for (const n of ["house/east", "house/west"])
        expect(
          m.spatial.samples[0]?.components.find(
            (c) => c.componentId === componentId(m, n),
          )?.bounds,
        ).not.toBeNull();
    },
  );

  await ctx.scenario(
    "spatial",
    "coincident surfaces: identity names the component whose color is shown",
    async () => {
      const pkg = await produced(
        ctx,
        "coincident",
        ["--source", SEED, "--asset", "coincident"],
        "coincident_front",
      );
      const m = pkg.manifest;
      const s = m.sprites[0] as ManifestSprite;
      const color = await pkg.png(s.colorPath as string);
      const id = await pkg.png(s.identityPath as string);
      const red = componentId(m, "coincident/red");
      const blue = componentId(m, "coincident/blue");
      const colors = new Map<number, Set<string>>();
      for (let i = 0; i < id.width * id.height; i++) {
        if (!color.data[i * 4 + 3]) continue;
        const at = colors.get(idAt(id, i)) ?? new Set<string>();
        at.add(color.data.subarray(i * 4, i * 4 + 3).join(","));
        colors.set(idAt(id, i), at);
      }
      expect([...colors.keys()].sort()).toEqual([red, blue].sort());
      // the effect's green belongs to red; no pixel mixes one component's id with another's color
      for (const c of colors.get(red) ?? [])
        expect(["255,0,0", "0,255,0"]).toContain(c);
      expect([...(colors.get(blue) ?? [])]).toEqual(["0,0,255"]);
    },
  );

  await ctx.scenario(
    "spatial",
    "carried regions follow native IK at off-lattice times",
    async () => {
      const pkg = await produced(
        ctx,
        "carried",
        ["--source", SEED, "--composition", "cupboard_interaction_oriented"],
        "carried",
      );
      const m = pkg.manifest;
      expect(m.spatial.times.map((t) => t.timeSeconds)).toEqual([
        0, 0.9, 1.337,
      ]);
      const hands = m.spatial.samples.map((s) => {
        const region = s.regions.find(
          (r) => r.regionId === "actor:left_hand:grip",
        );
        const anchor = s.instances
          .find((i) => i.instanceId === "actor")
          ?.anchors.find((a) => a.name === "left_grip");
        near(region?.position ?? [], anchor?.position ?? [], 1e-5);
        return region?.position.join(",");
      });
      expect(new Set(hands).size).toBe(3);
      await identities(pkg);
    },
  );

  await ctx.scenario(
    "spatial",
    "host-free and editor production of a static target agree; refusals write nothing",
    async () => {
      const select = ["--source", SEED, "--asset", "shell"];
      const editor = await produced(ctx, "shell", select, "shell_survey");
      const r = await evaluateSelection({
        args: select,
        cwd: ROOT,
        repoRoot: ROOT,
      });
      if (!r.ok || "particles" in r) throw new Error("shell did not resolve");
      const local = hostFreeProduction(r.realize as never, "shell_survey", {});
      if (!local) throw new Error("expected a host-free production");
      const dir = join(root, "shell-host-free");
      await produceHostFree(local, dir, new AbortController().signal);
      const free = await readPackage(dir);
      const close = (a: unknown, b: unknown, at: string): void => {
        if (typeof a === "number" && typeof b === "number") {
          if (Math.abs(a - b) > 1e-6) throw new Error(`${at}: ${a} vs ${b}`);
        } else if (a && b && typeof a === "object" && typeof b === "object") {
          expect(Object.keys(b as object).sort(), at).toEqual(
            Object.keys(a as object).sort(),
          );
          for (const k of Object.keys(a as object))
            close(
              (a as Record<string, unknown>)[k],
              (b as Record<string, unknown>)[k],
              `${at}.${k}`,
            );
        } else expect(b, at).toEqual(a);
      };
      close(editor.manifest, free.manifest, "manifest");
      expect(free.files).toEqual(editor.files);
      for (const f of free.files.filter((x) => x.endsWith(".png")))
        expect((await free.png(f)).data).toEqual((await editor.png(f)).data);

      const session = openSession(ctx);
      await session.run("realize", ...select, "--key", "spatial:refused");
      const refused = async (
        profile: string,
        outputDir: string,
        code: string,
      ) => {
        const r = await op<ProduceResult>(ctx.page, "produce", {
          key: "spatial:refused",
          profile,
          outputDir,
        });
        expect((r as { failure?: Failure }).failure?.code).toBe(code);
      };
      for (const [profile, code] of [
        ["unknown_selection", "production.map-selection"],
        ["late_time", "production.time-invalid"],
      ] as const) {
        const outputDir = join(root, profile);
        await refused(profile, outputDir, code);
        await expect(stat(outputDir)).rejects.toMatchObject({
          code: "ENOENT",
        });
      }
      const before = await readFile(join(dir, "manifest.json"), "utf8");
      await refused("shell_survey", dir, "production.output-exists");
      expect(await readFile(join(dir, "manifest.json"), "utf8")).toBe(before);
      const preview = await op<{ failure?: Failure }>(ctx.page, "preview", {
        key: "spatial:refused",
        mode: "profile",
        profile: "shell_survey",
      });
      expect(preview.failure?.code).toBe("preview.no-visual-output");
    },
  );

  await ctx.scenario(
    "spatial",
    "managed CLI batch mixes host-free and editor jobs and stops truthfully",
    async () => {
      const work = join(root, "batch");
      await mkdir(work, { recursive: true });
      const job = (
        id: string,
        asset: string,
        profile: string,
      ): { id: string; args: string[] } => ({
        id,
        args: [
          "--source",
          SEED,
          "--asset",
          asset,
          "--profile",
          profile,
          "--out",
          join(work, id),
        ],
      });
      const jobs = join(work, "jobs.json");
      await writeFile(
        jobs,
        JSON.stringify({
          jobs: [
            job("before", "shell", "shell_survey"),
            job("native", "coincident", "coincident_front"),
            job("after", "shell", "shell_survey"),
            job("refused", "shell", "unknown_selection"),
            job("never", "shell", "shell_survey"),
          ],
        }),
      );
      const child = Bun.spawn(
        [process.execPath, "scripts/asset.ts", "batch", "--file", jobs],
        { cwd: ROOT, stdout: "pipe", stderr: "inherit" },
      );
      const report = JSON.parse(await new Response(child.stdout).text()) as {
        ok: boolean;
        cleanup?: unknown;
        jobs: {
          status: string;
          error?: { code: string };
          result?: { production: { nativeHost?: boolean } };
        }[];
      };
      expect(await child.exited).not.toBe(0);
      expect(report.cleanup).toBeUndefined();
      expect(report.jobs.map((j) => j.status)).toEqual([
        "done",
        "done",
        "done",
        "failed",
        "not_started",
      ]);
      expect(report.jobs[3]?.error?.code).toBe("production.map-selection");
      expect(
        report.jobs.slice(0, 3).map((j) => j.result?.production.nativeHost),
      ).toEqual([false, undefined, false]);
      for (const id of ["before", "native", "after"])
        expect((await readPackage(join(work, id))).manifest.schemaVersion).toBe(
          3,
        );
      for (const id of ["refused", "never"])
        await expect(stat(join(work, id))).rejects.toMatchObject({
          code: "ENOENT",
        });
    },
  );

  await ctx.scenario(
    "spatial",
    "independent body, clothing and equipment layers compose into the combined figure",
    async () => {
      const of = (asset: string) =>
        produced(
          ctx,
          asset,
          ["--source", MODULAR, "--asset", asset, "--animation", "swing"],
          "layered",
        );
      const layers = [
        await of("body"),
        await of("clothing"),
        await of("equipment"),
      ] as const;
      const combined = await of("combined");
      const paths = (m: Manifest) => m.components.map((c) => c.path);
      for (const p of layers) {
        expect(compatible(p.manifest, combined.manifest)).toBe(true);
        expect(paths(p.manifest)).toEqual(paths(combined.manifest));
        expect(p.manifest.layers).toHaveLength(1);
      }
      let pixels = 0;
      let ties = 0;
      const differences: string[] = [];
      const winners = new Set<string>();
      const offsets = new Set<string>();
      for (const p of layers)
        for (const s of p.manifest.sprites) offsets.add(s.offset.join(","));
      expect(offsets.size).toBeGreaterThan(3);
      for (let f = 0; f < combined.manifest.frames.length; f++)
        for (let d = 0; d < 2; d++) {
          const whole = await composite([combined], f, d);
          const stacked = await composite(layers, f, d);
          expect([...stacked.keys()].sort()).toEqual([...whole.keys()].sort());
          for (const [key, a] of whole) {
            const b = stacked.get(key) as Pixel;
            pixels++;
            winners.add(`${f}:${d}:${key}:${b.layer}`);
            if (b.tied || a.q === b.q - 1 || a.q === b.q + 1) {
              if (a.component !== b.component) ties++;
            } else if (a.component !== b.component || a.color !== b.color)
              differences.push(`f${f} d${d} ${key}`);
          }
        }
      console.log(
        `spatial composite: ${pixels} pixels, ${ties} within one depth step with differing component, ${differences.length} differences`,
      );
      expect(differences.slice(0, 5)).toEqual([]);
      // equal depths of different layers are a consumer's tie rule, and rare
      expect(ties / pixels).toBeLessThan(0.01);
      // occlusion changes with the motion: some pixel is won by different layers over time
      const byPixel = new Map<string, Set<string>>();
      for (const w of winners) {
        const [, d, key, layer] = w.split(":");
        const at = `${d}:${key}`;
        byPixel.set(at, (byPixel.get(at) ?? new Set()).add(layer as string));
      }
      expect([...byPixel.values()].some((s) => s.size > 1)).toBe(true);
      // negative control: another profile (here the spatial default scale) must not be layered
      const other = {
        ...combined.manifest,
        profile: { ...combined.manifest.profile, pixelsPerUnit: 40 },
      };
      expect(compatible(layers[0].manifest, other)).toBe(false);
      const still = await produced(
        ctx,
        "body-still",
        ["--source", MODULAR, "--asset", "body"],
        "layered",
      );
      expect(compatible(layers[0].manifest, still.manifest)).toBe(false);
    },
  );
}
