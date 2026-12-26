/**
 * compatibility (M0026): independently produced appearance layers with authored compatibility sets,
 * clip identity and external profiles; and the depth precedence of registered sprites, on
 * constructed cases and on the escarpment at the settings reported in issue #35. Everything is
 * produced by the plugin inside the real editor; published bytes are decoded and composed by the
 * test-only compositor below and compared with combined productions and a ray oracle.
 */
import { expect } from "bun:test";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { compileBundle } from "../../src/domain";
import { cameraBasis } from "../../src/preview/camera";
import {
  depthFromBytes,
  encodePngBytes,
  type Manifest,
  quantizeDepth,
} from "../../src/preview/production";
import { composeSheet, type SheetView } from "../../src/preview/sheet";
import { planRealization } from "../../src/realize/plan";
import { staticScene } from "../../src/spatial/static";
import { depthsAt, type RayBox } from "../../tests/support/depth-oracle";
import { boxPoints } from "../../tests/support/spatial-oracle";
import type { GroupContext } from "../context";
import { COMPATIBILITY_REVIEW_DIR } from "../review";
import { openSession } from "../session";
import { amendment } from "./amendment";
import { view } from "./continuity";
import { expectClosedPackage, readPackage } from "./production";

export type Pkg = Awaited<ReturnType<typeof readPackage>>;

const MODULAR = "productions/spatial_reference/modular.ts";
const PROFILES = "productions/spatial_reference/profiles.ts";
const ROCK = "productions/terrain_reference/rock/escarpment.ts";
const CONSUMER = "productions/terrain_reference/rock/consumer-profile.ts";
const TIES = "tests/fixtures/compatibility/ties.ts";

const ADULT = "humanoid.adult.standard";
const LARGE = "humanoid.adult.large";

// ---- test-only compositor -----------------------------------------------------------------------

interface Surface {
  readonly q: number;
  readonly priority: number;
  readonly layer: string;
  /** Position of the package in the consumer's own list: the last tie break. */
  readonly order: number;
  readonly rgb: string;
  readonly component: string;
}

/**
 * The published precedence of registered samples: larger stored depth, then higher semantic
 * priority, then ascending qualified layer id, then the consumer's instance order.
 */
const precedence = (a: Surface, b: Surface): number =>
  b.q - a.q ||
  b.priority - a.priority ||
  (a.layer < b.layer ? -1 : a.layer > b.layer ? 1 : 0) ||
  a.order - b.order;

/** Every covered lattice pixel of one frame and view, its surfaces in precedence order. */
async function stack(
  packages: readonly Pkg[],
  frame = 0,
  direction = 0,
): Promise<Map<string, Surface[]>> {
  const out = new Map<string, Surface[]>();
  for (const [order, pkg] of packages.entries()) {
    const m = pkg.manifest;
    for (const s of m.sprites) {
      if (s.frameIndex !== frame || s.directionIndex !== direction) continue;
      if (!s.colorPath || !s.depthPath) continue;
      const color = await pkg.png(s.colorPath);
      const depth = await pkg.png(s.depthPath);
      const ids = s.identityPath ? await pkg.png(s.identityPath) : null;
      const priority = m.layers.find((l) => l.id === s.layerId)?.priority ?? 0;
      for (let i = 0; i < s.width * s.height; i++) {
        const at = i * 4;
        if (!color.data[at + 3]) continue;
        const id = ids
          ? ((ids.data[at] as number) << 16) |
            ((ids.data[at + 1] as number) << 8) |
            (ids.data[at + 2] as number)
          : 0;
        const key = `${(i % s.width) + s.offset[0]},${Math.floor(i / s.width) + s.offset[1]}`;
        const list = out.get(key) ?? [];
        list.push({
          q: depthFromBytes(
            depth.data[at] as number,
            depth.data[at + 1] as number,
          ),
          priority,
          layer: s.layerId,
          order,
          rgb: `${color.data[at]},${color.data[at + 1]},${color.data[at + 2]}`,
          component: m.components[id - 1]?.path ?? "",
        });
        out.set(key, list);
      }
    }
  }
  for (const list of out.values()) list.sort(precedence);
  return out;
}
const top = (m: Map<string, Surface[]>): Map<string, Surface> =>
  new Map([...m].map(([k, list]) => [k, list[0] as Surface]));
const at = (key: string): [number, number] =>
  key.split(",").map(Number) as [number, number];

const registration = (m: Manifest): string =>
  JSON.stringify([
    m.profile,
    m.directions,
    m.orientations,
    m.frames,
    m.loop,
    m.durationSeconds,
    m.target.animationId,
    m.instances.map((i) => [i.clip, i.samples.map((s) => [s.root, s.anchors])]),
  ]);

// ---- production ---------------------------------------------------------------------------------

/** Realize through the CLI's own selection and publish; the package is read back and closed. */
export async function produced(
  ctx: GroupContext,
  name: string,
  select: readonly string[],
  profile: string,
): Promise<Pkg> {
  const session = openSession(ctx);
  const key = `compatibility:${name}`;
  const dir = join(ctx.artifactDir, "compatibility", name);
  await session.run("realize", ...select, "--key", key);
  await session.run(
    "produce",
    "--key",
    key,
    "--profile",
    profile,
    "--out",
    dir,
  );
  await session.run("release", "--key", key);
  const pkg = await readPackage(dir);
  await expectClosedPackage(pkg);
  return pkg;
}

export async function sheet(
  name: string,
  views: readonly SheetView[],
): Promise<void> {
  const { image } = composeSheet(views, { sheetScale: 1, columns: 3 });
  await writeFile(
    join(COMPATIBILITY_REVIEW_DIR, name),
    encodePngBytes(
      image.width,
      image.height,
      image.data,
      (raw) => new Uint8Array(deflateSync(raw)),
    ),
  );
}

/** Color and depth sprites of one view, with what a compositor needs to place them. */
async function keepSprites(name: string, pkg: Pkg): Promise<void> {
  const dir = join(COMPATIBILITY_REVIEW_DIR, name);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const m = pkg.manifest;
  const sprites = [];
  for (const s of m.sprites) {
    const id = s.layerId.replaceAll("/", "-");
    await writeFile(
      join(dir, `${id}-color.png`),
      await pkg.bytes(s.colorPath as string),
    );
    await writeFile(
      join(dir, `${id}-depth.png`),
      await pkg.bytes(s.depthPath as string),
    );
    sprites.push({
      layerId: s.layerId,
      priority: m.layers.find((l) => l.id === s.layerId)?.priority,
      offset: s.offset,
      width: s.width,
      height: s.height,
      color: `${id}-color.png`,
      depth: `${id}-depth.png`,
    });
  }
  await writeFile(
    join(dir, "sprites.json"),
    `${JSON.stringify({ sourceId: m.sourceId, profileId: m.profileId, sprites }, null, 2)}\n`,
  );
}

/** The escarpment's cuboids at their exact planned places, owned by module. */
async function rockBoxes(ctx: GroupContext): Promise<RayBox[]> {
  const file = join(ctx.artifactDir, "compatibility", "rock-bundle.json");
  await openSession(ctx).run(
    "resolve",
    "--source",
    ROCK,
    "--asset",
    "escarpment_modules",
    "--bundle-out",
    file,
  );
  const compiled = compileBundle(JSON.parse(await readFile(file, "utf8")));
  if (!compiled.ok) throw new Error("escarpment rejected");
  const asset = compiled.model.ofKind("asset")[0];
  const planned = planRealization(compiled.model, {
    kind: "asset",
    id: asset?.id as string,
  });
  if (!planned.ok) throw new Error("escarpment unplanned");
  return staticScene(planned.plan).cubes.map((c) => ({
    owner: c.component.split("/")[0] as string,
    corners: c.corners,
  }));
}

export async function compatibility(ctx: GroupContext): Promise<void> {
  const root = join(ctx.artifactDir, "compatibility");
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  await mkdir(COMPATIBILITY_REVIEW_DIR, { recursive: true });
  const evidence: Record<string, unknown> = {};
  const record = () =>
    writeFile(
      join(COMPATIBILITY_REVIEW_DIR, "evidence.json"),
      `${JSON.stringify(evidence, null, 2)}\n`,
    );

  await ctx.scenario(
    "compatibility",
    "independent appearances of one set register, compose and name their clip",
    async () => {
      const of = (asset: string) =>
        produced(
          ctx,
          asset,
          [
            "--source",
            MODULAR,
            "--asset",
            asset,
            "--animation",
            "swing",
            "--profile-source",
            PROFILES,
          ],
          "layered",
        );
      const body = await of("body");
      const clothing = await of("clothing");
      const dyed = await of("clothing_dyed");
      const equipment = await of("equipment");
      const combined = await of("combined");
      const all = [body, clothing, dyed, equipment, combined];

      expect(
        all.map((p) => p.manifest.instances[0]?.compatibilitySets),
      ).toEqual([[ADULT], [ADULT], [ADULT], [LARGE, ADULT], [ADULT]]);
      const swing = `workspace/${MODULAR}#swing`;
      for (const p of all) {
        expect(p.manifest.target.animationId).toBe(swing);
        expect(p.manifest.instances[0]?.clip).toEqual({
          animationId: swing,
          startSeconds: 0,
        });
        expect(registration(p.manifest)).toBe(registration(combined.manifest));
      }

      const counts = { pixels: 0, dyedPixels: 0, colorDiffersFromCombined: 0 };
      for (let f = 0; f < combined.manifest.frames.length; f++)
        for (let d = 0; d < combined.manifest.directions.length; d++) {
          const whole = top(await stack([combined], f, d));
          const worn = top(await stack([body, clothing, equipment], f, d));
          const swapped = top(await stack([body, dyed, equipment], f, d));
          expect([...worn.keys()].sort()).toEqual([...whole.keys()].sort());
          expect([...swapped.keys()].sort()).toEqual([...whole.keys()].sort());
          for (const [key, a] of worn) {
            const w = whole.get(key) as Surface;
            const b = swapped.get(key) as Surface;
            counts.pixels++;
            if (a.rgb !== w.rgb) counts.colorDiffersFromCombined++;
            // another appearance of the same shape: same surfaces, other colors on clothing only
            expect([b.q, b.component]).toEqual([a.q, a.component]);
            if (b.rgb !== a.rgb) {
              expect(a.layer).toBe("clothing/clothing");
              counts.dyedPixels++;
            }
          }
        }
      expect(counts.dyedPixels).toBeGreaterThan(100);
      expect(counts.colorDiffersFromCombined / counts.pixels).toBeLessThan(
        0.001,
      );
      evidence.humanoid = counts;
      const shot = async (label: string, packages: readonly Pkg[]) =>
        view(label, top(await stack(packages)));
      await sheet("humanoid.png", [
        await shot("COMBINED", [combined]),
        await shot("BODY CLOTHING EQUIPMENT", [body, clothing, equipment]),
        await shot("BODY DYED EQUIPMENT", [body, dyed, equipment]),
      ]);

      // another clip or profile is told apart by the metadata that already describes it
      const still = await produced(
        ctx,
        "body-still",
        ["--source", MODULAR, "--asset", "body"],
        "layered",
      );
      expect(still.manifest.target.animationId).toBeNull();
      expect(still.manifest.instances[0]?.clip).toBeNull();
      expect(registration(still.manifest)).not.toBe(
        registration(body.manifest),
      );
      const front = await produced(
        ctx,
        "body-front",
        [
          "--source",
          MODULAR,
          "--asset",
          "body",
          "--animation",
          "swing",
          "--profile-source",
          PROFILES,
        ],
        "layered_front",
      );
      expect(front.manifest.profileId).toBe(
        `workspace/${PROFILES}#layered_front`,
      );
      expect(registration(front.manifest)).not.toBe(
        registration(body.manifest),
      );
      await record();
    },
  );

  await ctx.scenario(
    "compatibility",
    "a composition publishes each instance's own sets and clip start",
    async () => {
      const march = await produced(
        ctx,
        "march",
        [
          "--source",
          MODULAR,
          "--composition",
          "march",
          "--profile-source",
          PROFILES,
        ],
        "layered_front",
      );
      const swing = `workspace/${MODULAR}#swing`;
      expect(march.manifest.target.animationId).toBeNull();
      expect(
        march.manifest.instances.map((i) => [
          i.id,
          i.compatibilitySets,
          i.clip,
        ]),
      ).toEqual([
        ["wearer", [ADULT], { animationId: swing, startSeconds: 0 }],
        ["jacket", [ADULT], { animationId: swing, startSeconds: 0 }],
        ["pack_b", [LARGE, ADULT], { animationId: swing, startSeconds: 0.25 }],
        ["cargo", [], null],
      ]);
    },
  );

  await ctx.scenario(
    "compatibility",
    "constructed ties: priority, qualified layer id, stored depth and declaration order",
    async () => {
      const of = (asset: string) =>
        produced(ctx, asset, ["--source", TIES, "--asset", asset], "ties");
      const layered = await of("layered");
      const reversed = await of("reversed");
      const collapsed = await of("collapsed");
      const collapsedReversed = await of("collapsed_reversed");

      const colors: Record<string, string> = {
        low: "192,57,43",
        high: "39,174,96",
        alpha: "41,128,185",
        beta: "241,196,15",
      };
      const q = (cm: number) => quantizeDepth(cm / 100, -1000, 1000);
      // the fixture's premise, stated in codes
      expect([q(11) - q(10), q(13) - q(10)]).toEqual([0, 1]);

      // [case, x cm, winner of separate partitions, stored code, surfaces sharing it]
      const expected = [
        ["coincident", 0, "high", q(10), 2],
        ["nearSameCode", 50, "high", q(10), 2],
        ["adjacentCodes", 100, "low", q(13), 1],
        ["equalPriority", 150, "alpha", q(10), 2],
      ] as const;
      for (const pkg of [layered, reversed]) {
        const pixels = await stack([pkg]);
        expect(pixels.size).toBe(4 * 40 * 40);
        for (const [name, x, winner, code, shared] of expected)
          for (const [key, list] of pixels) {
            const [px] = at(key);
            if (px < x || px >= x + 40) continue;
            const w = list[0] as Surface;
            expect([name, w.layer, w.rgb, w.q]).toEqual([
              name,
              `${pkg === layered ? "layered" : "reversed"}/${winner}`,
              colors[winner] as string,
              code,
            ]);
            expect(list.filter((s) => s.q === w.q)).toHaveLength(shared);
            expect(w.component).toBe(`${name}_${winner}`);
          }
      }

      // one collapsed partition keeps physical visibility and has no partition precedence
      const single: Record<string, Record<string, string[]>> = {};
      for (const [label, pkg] of [
        ["declared", collapsed],
        ["reversed", collapsedReversed],
      ] as const) {
        const winners: Record<string, Set<string>> = {};
        for (const [key, list] of await stack([pkg])) {
          const [px] = at(key);
          const found = expected.find(([, x]) => px >= x && px < x + 40);
          const name = found?.[0] as string;
          const s = list[0] as Surface;
          const layer = s.component.slice(name.length + 1);
          // color and identity name the same surface at every pixel
          expect(s.rgb).toBe(colors[layer] as string);
          winners[name] = (winners[name] ?? new Set()).add(layer);
        }
        single[label] = Object.fromEntries(
          Object.entries(winners).map(([k, v]) => [k, [...v].sort()]),
        );
        // physically nearer wins although the code is the same
        expect(single[label]?.nearSameCode).toEqual(["low"]);
        expect(single[label]?.adjacentCodes).toEqual(["low"]);
        expect(single[label]?.coincident).toHaveLength(1);
      }
      evidence.ties = { collapsedWinners: single };
      await record();
    },
  );

  await ctx.scenario(
    "compatibility",
    "exactly coincident planes of differently shaped partitions, seen obliquely",
    async () => {
      const slant = await produced(
        ctx,
        "slant",
        ["--source", TIES, "--asset", "slant"],
        "slant_oblique",
      );
      // the two boxes of the fixture, in meters: the oracle decides where they truly coincide
      const boxes: RayBox[] = [
        { owner: "low", corners: boxPoints([0, 0, 0], [2, 0.5, 1]) },
        { owner: "high", corners: boxPoints([0.37, 0, 0.23], [1.28, 0.5, 1]) },
      ];
      const basis = cameraBasis(315, 35);
      const difference = new Map<number, number>();
      for (const [key, list] of await stack([slant])) {
        const [x, y] = at(key);
        const exact = depthsAt(boxes, basis, 64, x, y);
        const [a, b] = [exact.get("low"), exact.get("high")];
        if (a === undefined || b === undefined || Math.abs(a - b) > 1e-9)
          continue;
        const low = list.find((s) => s.layer === "slant/low");
        const high = list.find((s) => s.layer === "slant/high");
        // a silhouette pixel of one box may be uncovered in the render of the other
        if (!low || !high) continue;
        const d = high.q - low.q;
        difference.set(d, (difference.get(d) ?? 0) + 1);
      }
      const overlap = [...difference.values()].reduce((a, b) => a + b, 0);
      expect(overlap).toBeGreaterThan(1000);
      for (const d of difference.keys()) expect(Math.abs(d)).toBeLessThan(2);
      evidence.coincidentPlanes = {
        overlapPixels: overlap,
        highMinusLowCodes: Object.fromEntries(
          [...difference].sort((a, b) => a[0] - b[0]),
        ),
      };
      await record();
    },
  );

  await ctx.scenario(
    "compatibility",
    "issue #35: escarpment modules against the combined render at the reported settings",
    async () => {
      const of = (asset: string, name: string) =>
        produced(
          ctx,
          name,
          ["--source", ROCK, "--asset", asset, "--profile-source", CONSUMER],
          "consumer",
        );
      const combined = await of("escarpment_combined", "rock-combined");
      const modules = await of("escarpment_modules", "rock-modules");
      const again = await of("escarpment_modules", "rock-modules-again");
      for (const [i, s] of modules.manifest.sprites.entries()) {
        const t = again.manifest.sprites[i];
        for (const k of ["colorPath", "depthPath", "identityPath"] as const)
          expect(
            (await again.bytes(t?.[k] as string)).equals(
              await modules.bytes(s[k] as string),
            ),
          ).toBe(true);
      }
      expect(registration(modules.manifest)).toBe(
        registration(combined.manifest),
      );

      const whole = top(await stack([combined]));
      const stacked = await stack([modules]);
      expect([...stacked.keys()].sort()).toEqual([...whole.keys()].sort());

      // every stored module sample against the exact physical depth of its own module
      const boxes = await rockBoxes(ctx);
      const basis = cameraBasis(315, 35);
      const error = new Map<number, number>();
      let samples = 0;
      for (const [key, list] of stacked) {
        const [x, y] = at(key);
        const exact = depthsAt(boxes, basis, 32, x, y);
        for (const s of list) {
          const d = exact.get(s.layer.split("/")[1] as string);
          const delta = d === undefined ? 99 : s.q - quantizeDepth(d, -16, 16);
          samples++;
          const bucket = Math.max(-2, Math.min(2, delta));
          error.set(bucket, (error.get(bucket) ?? 0) + 1);
        }
      }
      const within = [-1, 0, 1].reduce((n, d) => n + (error.get(d) ?? 0), 0);
      expect(within / samples).toBeGreaterThan(0.999);

      const differences = [];
      for (const [key, a] of whole) {
        const list = stacked.get(key) as Surface[];
        const b = list[0] as Surface;
        if (a.rgb === b.rgb && a.component === b.component) continue;
        const [x, y] = at(key);
        const moduleOf = (s: Surface) => s.component.split("/")[0];
        const exact = depthsAt(boxes, basis, 32, x, y);
        const nearTie = moduleOf(a) !== moduleOf(b);
        differences.push({
          pixel: [x, y],
          kind: nearTie ? "near-tie" : "color-boundary",
          storedCode: [a.q, b.q],
          combined: moduleOf(a),
          composed: moduleOf(b),
          exactDepthMeters: Object.fromEntries(exact),
        });
        expect(a.q).toBe(b.q);
        if (nearTie) {
          // two modules physically apart but within two codes, stored equal: priority decides
          const own = exact.get(moduleOf(a) as string) as number;
          const other = exact.get(moduleOf(b) as string) as number;
          expect(own).toBeGreaterThan(other);
          expect((own - other) / (32 / 65535)).toBeLessThan(2);
          expect(list[1]?.q).toBe(b.q);
          expect(b.priority).toBeGreaterThan(list[1]?.priority as number);
        } else {
          // one module, one depth: a pixel center on a color boundary, not a precedence matter
          const around = [-1, 0, 1].flatMap((j) =>
            [-1, 0, 1].map((i) => whole.get(`${x + i},${y + j}`)?.rgb),
          );
          expect(around).toContain(b.rgb);
        }
      }
      expect(differences.map((d) => d.kind).sort()).toEqual([
        "color-boundary",
        "near-tie",
      ]);
      evidence.escarpment = {
        profile: combined.manifest.profile,
        pixels: whole.size,
        differences,
        storedMinusExactCodes: Object.fromEntries(
          [...error].sort((a, b) => a[0] - b[0]),
        ),
      };
      const marked = new Map(
        [...whole].map(([k, p]) => {
          const b = stacked.get(k)?.[0] as Surface;
          return [k, b.rgb === p.rgb ? p : { ...p, rgb: "255,0,255" }] as const;
        }),
      );
      await sheet("escarpment.png", [
        view("COMBINED", whole),
        view("7 MODULES BY PRECEDENCE", top(stacked)),
        view("DIFFERENCES MAGENTA", marked),
      ]);
      // the reported sprites with their registration; full packages are reproducible by command
      await keepSprites("escarpment-combined", combined);
      await keepSprites("escarpment-modules", modules);
      await record();
    },
  );
  await amendment(ctx, evidence, record);
}
