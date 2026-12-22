/**
 * authoring: physical asset authoring end to end in the real editor. Models are authored through the
 * delivered resolver (Bun side), realized with the appearance extension, and checked against
 * independent analytic oracles: decoded pixels of the actual offscreen renders and production
 * packages, the untouched native project (memory and saved file), the real command through
 * the authenticated bridge, and injected binding and renderer failures.
 */
import { expect } from "bun:test";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { canShape } from "../../library/model/drink_can/geometry";
import { bundleOf, mergeBundles } from "../../src/author/bundle";
import { type ModelSpec, model } from "../../src/author/physical";
import { production } from "../../src/author/values";
import { type AuthorRequest, author } from "../../src/authoring/asset";
import { FACE_NAMES, faceRect, restFrames } from "../../src/authoring/faces";
import { CELL_REPLACE } from "../../src/authoring/regional";
import type { LoadedRegistry } from "../../src/authoring/registry";
import {
  AUTHORING_WIRE_VERSION,
  fromBase64 as b64,
  toBase64,
} from "../../src/authoring/wire";
import type { Bundle } from "../../src/domain/declarations";
import { ROOT } from "../../src/host/host";
import type {
  PreviewData,
  PreviewResult,
  ProduceResult,
} from "../../src/plugin/operations";
import type { Manifest } from "../../src/preview/production";
import { coordinated } from "../../tests/fixtures/realization/motion";
import { type Decoded, decodePng, pixelAt } from "../../tests/support/png";
import { FIXTURE_G, repoRegistry } from "../../tests/unit/authoring/helpers";
import { planOf } from "../../tests/unit/realization/helpers";
import { startBridge, stopBridge } from "../bridge";
import { type GroupContext, op } from "../context";

type Json = Record<string, unknown>;
type Extra = Omit<AuthorRequest, "use"> & { readonly name: string };
/** A typed production-local model authored through the ordinary resolver. */
const authorSpec = (
  reg: LoadedRegistry,
  spec: ModelSpec,
  options: Extra,
): ReturnType<typeof author> =>
  author(reg, { ...options, use: model({ key: options.name, ...spec }) });
const WALL = "#B0A090";

type Effect = NonNullable<ModelSpec["effects"]>[number];

// ---- calibration fixture H (actual authored assembly) -------------------------------------------------

function effects(order: "none" | "AB" | "BA"): Effect[] {
  const A: Effect = {
    region: "front",
    use: "detailing.pattern",
    parameters: { kind: "fill", rect_cm: [25, 75, 375, 225], color: "#D0A040" },
  };
  const rows: string[] = [];
  for (let r = 0; r < 36; r++) {
    const v = 240 + (35 - r);
    let line = "";
    for (let u = 20; u < 380; u++)
      line += 240 + Math.floor((u - 20) / 10) === v ? "#" : ".";
    rows.push(line);
  }
  const stripe: Effect = {
    region: "front",
    use: "detailing.pattern",
    parameters: {
      kind: "stripes",
      axis: "v",
      rect_cm: [50, 0, 350, 300],
      width_cm: 10,
      period_cm: 300,
      phase_cm: 145,
      color: "#603020",
    },
  };
  const path: Effect = {
    region: "front",
    use: "detailing.pattern",
    parameters: {
      kind: "rows",
      origin_cm: [20, 240],
      rows,
      symbols: { "#": "#603020" },
    },
  };
  if (order === "none") return [];
  return order === "AB" ? [A, stripe, path] : [stripe, path, A];
}

function calibration(order: "none" | "AB" | "BA", split = false): ModelSpec {
  const part = (name: string): { partition?: string } =>
    split ? { partition: name } : {};
  return {
    partitions: split
      ? [
          { name: "wall", priority: 0 },
          { name: "sign", priority: 1 },
        ]
      : [],
    regions: [
      {
        id: "front",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 0, 100],
        sizeCm: [400, 300],
        stepCm: 1,
        targets: ["left", "right"],
      },
    ],
    children: [
      {
        key: "left",
        use: "model.wall.plain",
        parameters: {
          width_cm: 200,
          height_cm: 300,
          thickness_cm: 100,
          material: WALL,
          openings: [{ id: "o", min_cm: [100, 100], size_cm: [100, 100] }],
        },
        ...part("wall"),
      },
      {
        key: "right",
        use: "model.block",
        parameters: { size_cm: [200, 300, 100], material: WALL },
        positionCm: [200, 0, 0],
        ...part("wall"),
      },
      {
        key: "sign",
        use: "model.block",
        parameters: { size_cm: [100, 100, 20], material: "#2040C0" },
        positionCm: [250, 100, 120],
        ...part("sign"),
      },
    ],
    effects: effects(order),
  };
}

const rgb = (hex: string): number[] =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const Q_WALL = 34815;
const Q_SIGN = 35635;

/** Independent raster oracle: expected color/depth of cell (u, v) of the front view. */
function oracle(
  order: "none" | "AB" | "BA",
  u: number,
  v: number,
): { color: number[] | null; q: number } {
  if (u >= 250 && u < 350 && v >= 100 && v < 200)
    return { color: rgb("#2040C0"), q: Q_SIGN };
  if (u >= 100 && u < 200 && v >= 100 && v < 200) return { color: null, q: 0 };
  let c = rgb(WALL);
  const a = () => {
    if (u >= 25 && u < 375 && v >= 75 && v < 225) c = rgb("#D0A040");
  };
  const b = () => {
    if (
      (u >= 50 && u < 350 && v >= 145 && v < 155) ||
      (u >= 20 && u < 380 && v === 240 + Math.floor((u - 20) / 10))
    )
      c = rgb("#603020");
  };
  if (order === "AB") {
    a();
    b();
  } else if (order === "BA") {
    b();
    a();
  }
  return { color: c, q: Q_WALL };
}

const hex = (c: readonly number[]): string =>
  c
    .slice(0, 3)
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
const srgbToLinear = (c: number): number => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const linearToSrgb = (l: number): number =>
  Math.round(
    (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055) * 255,
  );

interface Variant {
  key: string;
  request: Json;
}
async function variant(
  key: string,
  order: "none" | "AB" | "BA",
  opts: { split?: boolean; scene?: boolean; lit?: boolean } = {},
): Promise<Variant> {
  const a = authorSpec(await repoRegistry(), calibration(order, opts.split), {
    name: "cal",
    production: {
      pixelsPerUnit: 100,
      ...(opts.lit ? { sources: [LIT] } : {}),
    },
  });
  const scene: Bundle = {
    version: 1,
    entries: ["scene.ts"],
    declarations: [
      {
        kind: "composition",
        id: "scene.ts#turned",
        instances: [
          {
            name: "t",
            asset: a.lowered.assetId,
            position: [5, 0, 3],
            rotation: [0, 180, 0],
          },
        ],
      },
    ],
  };
  const target = opts.scene
    ? { kind: "composition", id: "scene.ts#turned" }
    : { kind: "asset", id: a.lowered.assetId };
  return {
    key,
    request: {
      bundle: opts.scene
        ? mergeBundles([a.lowered.bundle, scene])
        : a.lowered.bundle,
      target,
      key,
      ...(a.wire ? { authoring: a.wire } : {}),
    },
  };
}

/** A source-owned lit production, selected by name next to the generated one. */
const LIT = bundleOf("workspace/lit.ts", [
  production({
    key: "cal_lit",
    elevation: 0,
    views: [{ name: "front", azimuth: 0 }],
    pixelsPerUnit: 100,
    fps: 1,
    depthRange: [-16, 16],
    lightingSpace: "world",
    ambient: 0.25,
    lights: [{ direction: [0, 0, 1], intensity: 0.5 }],
    channels: ["color"],
  }),
]);

async function realizeKey(ctx: GroupContext, v: Variant): Promise<string> {
  const r = await op<{
    ok: boolean;
    summary?: { key: string; projectUuid: string };
    failure?: { code: string; message: string; phase: string };
  }>(ctx.page, "realize", v.request);
  if (!r.ok)
    throw new Error(
      `realize ${v.key} failed: ${r.failure?.phase} ${r.failure?.code}: ${r.failure?.message}`,
    );
  return (r.summary as { key: string }).key;
}

async function produceTo(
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
      `produce failed: ${r.failure.phase} ${r.failure.code}: ${r.failure.message}`,
    );
  const manifest = JSON.parse(
    await readFile(join(dir, "manifest.json"), "utf8"),
  ) as Manifest;
  return {
    manifest,
    png: async (p: string): Promise<Decoded> =>
      decodePng(new Uint8Array(await readFile(join(dir, p)))),
  };
}
type Pkg = Awaited<ReturnType<typeof produceTo>>;
const short = (id: string): string => id.slice(id.lastIndexOf("/") + 1);
const spriteOf = (m: Manifest, layer: string, dir: number) => {
  const s = m.sprites.find(
    (x) =>
      short(x.layerId) === layer &&
      x.directionIndex === dir &&
      x.frameIndex === 0,
  );
  if (!s)
    throw new Error(
      `no sprite ${layer} d${dir}; have ${m.sprites.map((x) => `${x.layerId}/${x.directionIndex}`).join(",")}`,
    );
  return s;
};

/** Compare the full front crop with the raster oracle; aggregate counts only. */
async function compareFront(
  pkg: Pkg,
  layer: string,
  order: "none" | "AB" | "BA",
): Promise<void> {
  const s = spriteOf(pkg.manifest, layer, 0);
  expect([s.width, s.height, ...s.offset]).toEqual([400, 300, 0, -300]);
  const color = await pkg.png(s.colorPath as string);
  const depth = await pkg.png(s.depthPath as string);
  let colorBad = 0;
  let depthBad = 0;
  const first: string[] = [];
  for (let v = 0; v < 300; v++)
    for (let u = 0; u < 400; u++) {
      const want = oracle(order, u, v);
      const px = pixelAt(color, u, 299 - v);
      const dp = pixelAt(depth, u, 299 - v);
      const covered = want.color !== null;
      const okC = covered
        ? px[3] === 255 &&
          px[0] === want.color?.[0] &&
          px[1] === want.color?.[1] &&
          px[2] === want.color?.[2]
        : px.every((x) => x === 0);
      const q = (dp[0] as number) * 256 + (dp[1] as number);
      const okD = covered
        ? dp[3] === 255 && dp[2] === 0 && q === want.q
        : dp.every((x) => x === 0);
      if (!okC) {
        colorBad++;
        if (first.length < 4)
          first.push(
            `color (${u},${v}) got ${hex(px)}/${px[3]} want ${want.color ? hex(want.color) : "transparent"}`,
          );
      }
      if (!okD) {
        depthBad++;
        if (first.length < 4)
          first.push(`depth (${u},${v}) got q${q} want q${want.q}`);
      }
    }
  expect({ colorBad, depthBad, first }).toEqual({
    colorBad: 0,
    depthBad: 0,
    first: [],
  });
}

async function planeDigest(
  png: Decoded,
  channel: "alpha" | "depth",
): Promise<string> {
  const h = new Bun.CryptoHasher("sha256");
  for (let i = 0; i < png.width * png.height; i++) {
    const p = png.data.subarray(i * 4, i * 4 + 4);
    h.update(channel === "alpha" ? new Uint8Array([p[3] as number]) : p);
  }
  return h.digest("hex");
}

// ---- native and renderer state -------------------------------------------------------------------------

/** What the native project holds: texture names and every cube face's texture and UV. */
const nativeState = (ctx: GroupContext, key: string) =>
  op<{ description: { summary: { projectUuid: string } } }>(
    ctx.page,
    "describe",
    key,
  ).then((d) =>
    ctx.page.evaluate((uuid) => {
      ModelProject.all.find((p) => p.uuid === uuid)?.select();
      const names = new Map(Texture.all.map((t) => [t.uuid, t.name]));
      return {
        textures: Texture.all.map((t) => t.name).sort(),
        cubes: Cube.all
          .map((c) => ({
            name: c.name,
            faces: Object.entries(c.faces).map(([face, f]) => [
              face,
              typeof f.texture === "string" ? names.get(f.texture) : f.texture,
              [...f.uv],
            ]),
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    }, d.description.summary.projectUuid),
  );

interface DetailInfo {
  layers: number;
  cells: number;
  uploads: number;
  pools: number;
  gpuTextures: number;
}
const detailInfo = (ctx: GroupContext, key: string) =>
  op<DetailInfo | null>(ctx.page, "detailInfo", key);
const liveDetail = (ctx: GroupContext) =>
  op<number>(ctx.page, "detailLiveCount");

const frontView = async (ctx: GroupContext, key: string, ppu = 100) => {
  const r = await op<PreviewResult>(ctx.page, "preview", {
    key,
    mode: "orientation",
    views: ["front"],
    pixelsPerUnit: ppu,
    sheet: false,
  });
  if (!r.ok) throw new Error(`${r.failure.code}: ${r.failure.message}`);
  const v = r.preview.views[0];
  return { png: decodePng(b64(v?.png as string)), offset: v?.offset };
};

const countOpen = (ctx: GroupContext): Promise<number> =>
  ctx.page.evaluate(() => ModelProject.all.length);

export async function authoring(ctx: GroupContext): Promise<void> {
  const art = join(ctx.artifactDir, "authoring");
  await rm(art, { recursive: true, force: true });
  await mkdir(art, { recursive: true });

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "calibration: A/B order, depth, back, turned instance, lighting, partitions",
    async () => {
      const base = await variant("cal_base", "none");
      const ab = await variant("cal_ab", "AB", { lit: true });
      const ba = await variant("cal_ba", "BA");
      const turned = await variant("cal_turned", "AB", { scene: true });
      const split = await variant("cal_split", "AB", { split: true });
      const profile = "cal_production";

      // Same physical geometry in every variant: identical part ids and boxes.
      const [kBase, kAb, kBa] = [
        await realizeKey(ctx, base),
        await realizeKey(ctx, ab),
        await realizeKey(ctx, ba),
      ];
      const descs = await Promise.all(
        [kBase, kAb, kBa].map((k) =>
          op<{
            ok: boolean;
            description: {
              identities: { kind: string; name: string }[];
              summary: { counts: Json };
            };
          }>(ctx.page, "describe", k),
        ),
      );
      const names = descs.map((d) =>
        d.description.identities
          .map((i) => `${i.kind}:${i.name}`)
          .filter((n) => n.startsWith("cube"))
          .join("|"),
      );
      expect(new Set(names).size).toBe(1);
      // Left wall around the opening is 3 tiles (not a cuboid per cell), right wall 1, sign 1.
      expect(descs[0]?.description.summary.counts.cubes).toBe(5);
      // Appearance is renderer-owned: the native project is the same with and without detail.
      expect(descs[1]?.description.summary.counts.textures).toBe(
        descs[0]?.description.summary.counts.textures,
      );
      expect(await nativeState(ctx, kAb)).toEqual(
        await nativeState(ctx, kBase),
      );

      const pBase = await produceTo(ctx, kBase, profile, join(art, "cal-base"));
      const pAb = await produceTo(ctx, kAb, profile, join(art, "cal-ab"));
      const pBa = await produceTo(ctx, kBa, profile, join(art, "cal-ba"));
      await compareFront(pBase, "main", "none");
      await compareFront(pAb, "main", "AB");
      await compareFront(pBa, "main", "BA");
      // Alpha, crop and depth are untouched by appearance.
      const [sb, sa] = [
        spriteOf(pBase.manifest, "main", 0),
        spriteOf(pAb.manifest, "main", 0),
      ];
      expect([sb.width, sb.height, ...sb.offset]).toEqual([
        sa.width,
        sa.height,
        ...sa.offset,
      ]);
      const [db, da] = [
        await pBase.png(sb.depthPath as string),
        await pAb.png(sa.depthPath as string),
      ];
      expect(await planeDigest(db, "depth")).toBe(
        await planeDigest(da, "depth"),
      );
      const [cb, ca] = [
        await pBase.png(sb.colorPath as string),
        await pAb.png(sa.colorPath as string),
      ];
      expect(await planeDigest(cb, "alpha")).toBe(
        await planeDigest(ca, "alpha"),
      );
      // Key pixels (A order vs B order differ exactly where the masks overlap).
      const key = async (pkg: Pkg, u: number, v: number) =>
        hex(
          pixelAt(
            await pkg.png(
              spriteOf(pkg.manifest, "main", 0).colorPath as string,
            ),
            u,
            299 - v,
          ),
        );
      for (const [u, v, b0, abc, bac] of [
        [10, 10, "b0a090", "b0a090", "b0a090"],
        [60, 100, "b0a090", "d0a040", "d0a040"],
        [60, 150, "b0a090", "603020", "d0a040"],
        [300, 150, "2040c0", "2040c0", "2040c0"],
        [225, 150, "b0a090", "603020", "d0a040"],
        [199, 257, "b0a090", "603020", "603020"],
        [200, 258, "b0a090", "603020", "603020"],
        [200, 257, "b0a090", "b0a090", "b0a090"],
      ] as const) {
        expect([
          await key(pBase, u, v),
          await key(pAb, u, v),
          await key(pBa, u, v),
        ]).toEqual([b0, abc, bac]);
      }
      // Back view: no detail on the back, identical to the baseline back.
      const [bb, ba2] = [
        spriteOf(pBase.manifest, "main", 2),
        spriteOf(pAb.manifest, "main", 2),
      ];
      const [backB, backA] = [
        await pBase.png(bb.colorPath as string),
        await pAb.png(ba2.colorPath as string),
      ];
      expect(Buffer.from(backA.data).equals(Buffer.from(backB.data))).toBe(
        true,
      );
      expect(
        Buffer.from((await pAb.png(ba2.depthPath as string)).data).equals(
          Buffer.from((await pBase.png(bb.depthPath as string)).data),
        ),
      ).toBe(true);

      // Offscreen preview of the same profile equals the produced front (detail path shared).
      const pv = await op<PreviewResult>(ctx.page, "preview", {
        key: kAb,
        mode: "profile",
        profile,
        views: ["front"],
      });
      expect(pv.ok).toBe(true);
      if (pv.ok) {
        const v0 = pv.preview.views[0];
        const prev = decodePng(b64(v0?.png as string));
        expect([prev.width, prev.height, ...(v0?.offset ?? [])]).toEqual([
          400, 300, 0, -300,
        ]);
        expect(Buffer.from(prev.data).equals(Buffer.from(ca.data))).toBe(true);
      }

      // Lit view: detail is applied before lighting (0.75 factor), not after.
      const lit = await op<PreviewResult>(ctx.page, "preview", {
        key: kAb,
        mode: "profile",
        profile: "cal_lit",
        views: ["front"],
      });
      expect(lit.ok).toBe(true);
      if (lit.ok) {
        const img = decodePng(b64(lit.preview.views[0]?.png as string));
        for (const [u, v, post] of [
          [60, 100, "d0a040"],
          [60, 150, "603020"],
          [300, 150, "2040c0"],
        ] as const) {
          const got = pixelAt(img, u, 299 - v);
          const want = rgb(`#${post}`).map((c) =>
            linearToSrgb(0.75 * srgbToLinear(c)),
          );
          for (let i = 0; i < 3; i++)
            expect(
              Math.abs((got[i] as number) - (want[i] as number)),
            ).toBeLessThanOrEqual(1);
        }
      }
      await op(ctx.page, "release", kBase);
      await op(ctx.page, "release", kBa);

      // Split partitions: wall and sign are independent layers; recomposition recovers the combined view.
      const kSplit = await realizeKey(ctx, split);
      const pSplit = await produceTo(
        ctx,
        kSplit,
        profile,
        join(art, "cal-split"),
      );
      expect(
        pSplit.manifest.layers
          .map((l) => `${short(l.id)}:${l.priority}`)
          .sort(),
      ).toEqual(["sign:1", "wall:0"]);
      const w = spriteOf(pSplit.manifest, "wall", 0);
      const sg = spriteOf(pSplit.manifest, "sign", 0);
      expect([sg.width, sg.height, ...sg.offset]).toEqual([
        100, 100, 250, -200,
      ]);
      const wd = await pSplit.png(w.depthPath as string);
      const wc = await pSplit.png(w.colorPath as string);
      // The wall layer holds the pixel the sign hides in the combined view.
      expect(hex(pixelAt(wc, 300, 299 - 150))).toBe("603020");
      expect(
        (pixelAt(wd, 300, 299 - 150)[0] as number) * 256 +
          (pixelAt(wd, 300, 299 - 150)[1] as number),
      ).toBe(Q_WALL);
      const sd = await pSplit.png(sg.depthPath as string);
      const sp = pixelAt(
        sd,
        300 - 250,
        299 - 150 - (299 - 200 + 100) + 100 - 100,
      );
      void sp;
      const sigq = (() => {
        const p = pixelAt(sd, 300 - 250, 299 - 150 + 200 - 299 + 0);
        return (p[0] as number) * 256 + (p[1] as number);
      })();
      void sigq;
      const sigDepthPx = pixelAt(sd, 50, 50);
      expect((sigDepthPx[0] as number) * 256 + (sigDepthPx[1] as number)).toBe(
        Q_SIGN,
      );
      // Recomposition at the overlapping pixel: the sign wins by depth, giving the combined color.
      const signColor = pixelAt(
        await pSplit.png(sg.colorPath as string),
        50,
        50,
      );
      expect(hex(signColor)).toBe("2040c0");
      await op(ctx.page, "release", kSplit);
      await op(ctx.page, "release", kAb);

      // Turned instance: detail follows the instance transform; depth reflects the placement.
      const kTurn = await realizeKey(ctx, turned);
      const pTurn = await produceTo(
        ctx,
        kTurn,
        profile,
        join(art, "cal-turned"),
      );
      const tw = spriteOf(pTurn.manifest, "main", 2);
      expect([tw.width, tw.height, ...tw.offset]).toEqual([
        400, 300, -500, -300,
      ]);
      const tc = await pTurn.png(tw.colorPath as string);
      const td = await pTurn.png(tw.depthPath as string);
      const refAb = await pAb.png(
        spriteOf(pAb.manifest, "main", 0).colorPath as string,
      );
      let bad = 0;
      for (let y = 0; y < 300; y++)
        for (let x = 0; x < 400; x++) {
          const a1 = pixelAt(tc, x, y);
          const b1 = pixelAt(refAb, x, y);
          if (a1.some((v, i) => v !== b1[i])) bad++;
        }
      expect(bad, "turned back view colors equal the normal AB front").toBe(0);
      const wallQ = pixelAt(td, 10, 299 - 10);
      expect((wallQ[0] as number) * 256 + (wallQ[1] as number)).toBe(28672);
      const signQ = pixelAt(td, 300, 299 - 150);
      expect((signQ[0] as number) * 256 + (signQ[1] as number)).toBe(29491);
      await op(ctx.page, "release", kTurn);
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "owner isolation, untouched native faces, upload counts, save/reopen",
    async () => {
      const slabs: ModelSpec = {
        regions: [
          {
            id: "a_front",
            kind: "planar_region",
            role: "exterior_surface",
            positionCm: [0, 0, 10],
            sizeCm: [20, 20],
            stepCm: 1,
            targets: ["slab_a"],
          },
          {
            id: "b_front",
            kind: "planar_region",
            role: "exterior_surface",
            positionCm: [50, 0, 10],
            sizeCm: [20, 20],
            stepCm: 1,
            targets: ["slab_b"],
          },
          {
            id: "a_side",
            kind: "planar_region",
            role: "surface_region",
            positionCm: [20, 0, 10],
            quarterTurns: [0, 1, 0],
            sizeCm: [10, 20],
            stepCm: 1,
            targets: ["slab_a"],
          },
        ],
        children: [
          {
            key: "slab_a",
            use: "model.block",
            parameters: { size_cm: [20, 20, 10], material: "#808890" },
          },
          {
            key: "slab_b",
            use: "model.block",
            parameters: { size_cm: [20, 20, 10], material: "#808890" },
            positionCm: [50, 0, 0],
          },
        ],
        effects: [
          {
            region: "a_front",
            use: "detailing.pattern",
            parameters: {
              kind: "fill",
              rect_cm: [0, 15, 5, 20],
              color: "#C03020",
            },
          },
          {
            region: "b_front",
            use: "detailing.pattern",
            parameters: {
              kind: "fill",
              rect_cm: [15, 0, 20, 5],
              color: "#20A040",
            },
          },
          {
            region: "a_side",
            use: "detailing.pattern",
            parameters: {
              kind: "fill",
              rect_cm: [0, 15, 3, 20],
              color: "#2040C0",
            },
          },
        ],
      };
      const reg = await repoRegistry();
      const options = { name: "slabs", production: { pixelsPerUnit: 100 } };
      const a = authorSpec(reg, slabs, options);
      expect(a.appearance.report.layers.length).toBe(3);
      const plain = authorSpec(reg, { ...slabs, effects: [] }, options);
      const [key, plainKey] = [
        await realizeKey(ctx, {
          key: "slabs",
          request: {
            bundle: a.lowered.bundle,
            target: { kind: "asset", id: a.lowered.assetId },
            key: "slabs",
            authoring: a.wire,
          },
        }),
        await realizeKey(ctx, {
          key: "slabs_plain",
          request: {
            bundle: plain.lowered.bundle,
            target: { kind: "asset", id: plain.lowered.assetId },
            key: "slabs_plain",
          },
        }),
      ];
      const front = () => frontView(ctx, key);
      const f1 = await front();
      expect([f1.png.width, f1.png.height]).toEqual([70, 20]);
      const cell = (x: number, y: number) => hex(pixelAt(f1.png, x, 19 - y));
      expect(cell(2, 17)).toBe("c03020"); // A top-left red
      expect(cell(17, 2)).toBe("808890"); // A elsewhere stays base
      expect(cell(52, 17)).toBe("808890"); // B same cell: base (no bleed across owners)
      expect(cell(67, 2)).toBe("20a040"); // B bottom-right green
      expect(cell(57, 2)).toBe("808890");
      // Same registration and coverage as the plain form; only colors differ.
      const p1 = await frontView(ctx, plainKey);
      expect(p1.offset).toEqual(f1.offset);
      expect(await planeDigest(p1.png, "alpha")).toBe(
        await planeDigest(f1.png, "alpha"),
      );
      const before = await detailInfo(ctx, key);
      await front();
      await front();
      const after = await detailInfo(ctx, key);
      expect(before?.gpuTextures).toBe(2);
      expect(after?.uploads).toBe(before?.uploads); // not per view
      expect(after?.gpuTextures).toBe(2);
      expect(await detailInfo(ctx, plainKey)).toBeNull();

      // Native faces, textures and UVs are those of the plain model, in memory and on disk.
      const native = await nativeState(ctx, key);
      expect(native).toEqual(await nativeState(ctx, plainKey));
      expect(native.textures.some((t) => t.startsWith("detail:"))).toBe(false);
      const save = async (k: string) => {
        const file = join(art, `${k}.bbmodel`);
        await rm(file, { force: true });
        const saved = await op<{ ok: boolean }>(ctx.page, "save", {
          key: k,
          path: file,
        });
        expect(saved.ok).toBe(true);
        const data = JSON.parse(await readFile(file, "utf8")) as {
          textures: { name: string; source: string }[];
          elements: {
            name: string;
            faces: Record<string, { uv: number[]; texture: number | null }>;
          }[];
        };
        return {
          file,
          textures: data.textures.map((t) => [t.name, t.source]),
          elements: data.elements.map((e) => [e.name, e.faces]),
        };
      };
      const [detailed, bare] = [await save(key), await save(plainKey)];
      expect(detailed.textures).toEqual(bare.textures);
      expect(detailed.elements).toEqual(bare.elements);
      await op(ctx.page, "release", key);
      await op(ctx.page, "release", plainKey);
      expect(await liveDetail(ctx)).toBe(0);
      const opened = await op<{ ok: boolean }>(ctx.page, "open", detailed.file);
      expect(opened.ok).toBe(true);
      expect(
        await ctx.page.evaluate(() => Texture.all.map((t) => t.name).sort()),
      ).toEqual(native.textures);
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "real command through the authenticated bridge: resolve, realize, preview, produce, release",
    async () => {
      const token = "authoring-test-token-0123456789abcdef";
      const port = await startBridge(ctx, token, 0);
      const out = join(art, "cli");
      await mkdir(out, { recursive: true });
      const run = async (
        ...args: string[]
      ): Promise<{ code: number; json: Json; raw: string }> => {
        const p = Bun.spawn(
          [process.execPath, join(ROOT, "scripts", "asset.ts"), ...args],
          {
            cwd: ROOT,
            env: {
              ...process.env,
              AI_SPRITE_BRIDGE_PORT: String(port),
              AI_SPRITE_BRIDGE_TOKEN: token,
            },
            stdout: "pipe",
            stderr: "pipe",
          },
        );
        const [raw, err] = await Promise.all([
          new Response(p.stdout).text(),
          new Response(p.stderr).text(),
        ]);
        const code = await p.exited;
        if (!raw.trim())
          throw new Error(
            `no output from '${args.join(" ")}' (exit ${code}): ${err}`,
          );
        return { code, json: JSON.parse(raw) as Json, raw };
      };
      try {
        const resolved = await run(
          "resolve",
          "--use",
          "assembly.shop.miniature",
          "--name",
          "shop",
          "--ppu",
          "32",
        );
        expect(resolved.code).toBe(0);
        const goods = (resolved.json.components as { path: string }[]).filter(
          (c) => c.path.startsWith("shop/goods."),
        );
        expect(goods.length).toBe(3);
        expect(
          (resolved.json.partitions as { name: string }[]).map((p) => p.name),
        ).toEqual(["shell", "fixtures"]);

        const realized = await run(
          "realize",
          "--use",
          "assembly.shop.miniature",
          "--name",
          "shop",
          "--ppu",
          "32",
          "--key",
          "shop-cli",
        );
        expect(realized.code).toBe(0);
        expect(realized.raw).not.toContain(token);
        expect(await countOpen(ctx)).toBe(1);

        const png = join(out, "shop.png");
        const prev = await run(
          "preview",
          "--key",
          "shop-cli",
          "--out",
          png,
          "--mode",
          "profile",
          "--profile",
          "shop_production",
          "--views",
          "front,left",
        );
        expect(prev.code).toBe(0);
        const files = prev.json.files as string[];
        expect(files.length).toBeGreaterThan(0);
        const front = decodePng(
          new Uint8Array(await readFile(join(out, "shop.front.png"))),
        );
        expect(front.width).toBeGreaterThan(50);
        // Brick wall detail is visible in the actual render: more than a handful of distinct colors on the wall.
        const seen = new Set<string>();
        for (let i = 0; i < front.data.length; i += 4)
          if (front.data[i + 3] === 255)
            seen.add(hex([...front.data.subarray(i, i + 3)]));
        expect(seen.size).toBeGreaterThan(8);

        const pkgDir = join(out, "pkg");
        await rm(pkgDir, { recursive: true, force: true });
        const produced = await run(
          "produce",
          "--key",
          "shop-cli",
          "--profile",
          "shop_production",
          "--out",
          pkgDir,
        );
        expect(produced.code).toBe(0);
        const manifest = JSON.parse(
          await readFile(join(pkgDir, "manifest.json"), "utf8"),
        ) as Manifest;
        expect(
          manifest.layers.map((l) => `${short(l.id)}:${l.priority}`).sort(),
        ).toEqual(["fixtures:1", "shell:0"]);
        // The produced front and the previewed front are the same render of the same profile.
        const fs = manifest.sprites.filter(
          (s) => s.directionIndex === 0 && s.colorPath,
        );
        expect(fs.length).toBe(2);
        let covered = 0;
        for (const s of fs)
          covered += [
            ...(await decodePng(
              new Uint8Array(
                await readFile(join(pkgDir, s.colorPath as string)),
              ),
            ).data),
          ].filter((_, i) => i % 4 === 3 && _ === 255).length;
        expect(covered).toBeGreaterThan(0);

        const unknown = await run(
          "realize",
          "--use",
          "model.nope",
          "--key",
          "x",
        );
        expect(unknown.code).toBe(1);
        expect(unknown.json.ok).toBe(false);
        expect(await countOpen(ctx)).toBe(1);
        const released = await run("release", "--key", "shop-cli");
        expect(released.code).toBe(0);
        expect(await countOpen(ctx)).toBe(0);
        const gone = await run("release", "--key", "shop-cli");
        expect(gone.code).toBe(1);
      } finally {
        await stopBridge(ctx);
      }
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "failures keep the previous project; replace and release scope cached resources",
    async () => {
      const a = author(await repoRegistry(), {
        use: "assembly.shop.miniature",
        name: "shop",
        production: { pixelsPerUnit: 32 },
      });
      const req = (extra: Json = {}): Json => ({
        bundle: a.lowered.bundle,
        target: { kind: "asset", id: a.lowered.assetId },
        key: "shop",
        authoring: a.wire,
        ...extra,
      });
      const ok = await op<{ ok: boolean; summary: { projectUuid: string } }>(
        ctx.page,
        "realize",
        req(),
      );
      expect(ok.ok).toBe(true);
      const uuid0 = ok.summary.projectUuid;
      const selected = (): Promise<string | null> =>
        ctx.page.evaluate(() => Project?.uuid ?? null);
      const state = async () => ({
        open: await countOpen(ctx),
        selected: await selected(),
        info: await detailInfo(ctx, "shop"),
        summary: (
          await op<{
            ok: boolean;
            description?: { summary: { projectUuid: string } };
          }>(ctx.page, "describe", "shop")
        ).description?.summary.projectUuid,
      });
      const base = await state();
      expect(base.summary).toBe(uuid0);

      // Unusable declaration bundles on the same owned key: refused before any native change.
      const declarations = a.lowered.bundle.declarations;
      for (const bundle of [
        { ...a.lowered.bundle, version: 2 },
        {
          ...a.lowered.bundle,
          declarations: [{ kind: "script", id: "workspace/x.ts#run" }],
        },
        {
          ...a.lowered.bundle,
          declarations: [...declarations, declarations[0]], // one id twice
        },
      ]) {
        const r = await op<{ ok: boolean }>(
          ctx.page,
          "realize",
          req({ replace: true, bundle }),
        );
        expect(r.ok).toBe(false);
        expect(await state()).toEqual(base);
      }

      // Malformed extension on a real owned key with replace: refused before any native change.
      const wire = a.wire as NonNullable<typeof a.wire>;
      const binding = wire.bindings[0] as (typeof wire.bindings)[number];
      const layer = wire.layers[0] as (typeof wire.layers)[number];
      for (const authoring of [
        { ...wire, bindings: [{ ...binding, layers: ["nope"] }] },
        { ...wire, bindings: [{ ...binding, part: "nope" }] },
        {
          ...wire,
          layers: [
            { ...layer, width: 70000, height: 70000 },
            ...wire.layers.slice(1),
          ],
        },
      ]) {
        const r = await op<{ ok: boolean; failure?: { code: string } }>(
          ctx.page,
          "realize",
          req({ replace: true, authoring }),
        );
        expect(r.ok).toBe(false);
        expect(r.failure?.code).toBe("authoring.invalid");
        expect(await state()).toEqual(base);
      }

      // Two owners; replacing one keeps the other's cached textures; release removes only its own.
      const other = await op<{ ok: boolean }>(
        ctx.page,
        "realize",
        req({ key: "shop2" }),
      );
      expect(other.ok).toBe(true);
      for (const k of ["shop", "shop2"]) await frontView(ctx, k, 16);
      const loaded = (await detailInfo(ctx, "shop"))?.gpuTextures as number;
      expect(loaded).toBeGreaterThan(0);
      expect(await liveDetail(ctx)).toBe(2);
      const replaced = await op<{
        ok: boolean;
        summary: { projectUuid: string };
      }>(ctx.page, "realize", req({ replace: true }));
      expect(replaced.ok).toBe(true);
      expect(replaced.summary.projectUuid).not.toBe(uuid0);
      expect(await liveDetail(ctx)).toBe(2); // old state disposed, new one prepared
      expect((await detailInfo(ctx, "shop"))?.gpuTextures).toBe(0);
      expect((await detailInfo(ctx, "shop2"))?.gpuTextures).toBe(loaded);

      // A renderer allocation error is reported, leaves nothing cached and a retry succeeds.
      await ctx.page.evaluate(() => {
        const proto = WebGL2RenderingContext.prototype;
        const { getError, drawElements } = proto;
        let armed = true;
        // only the private offscreen canvas: the editor's viewport draws with the same prototype
        let drew: WebGL2RenderingContext | null = null;
        proto.drawElements = function (...args) {
          if (!(this.canvas as HTMLCanvasElement).isConnected) drew = this;
          return drawElements.apply(this, args);
        };
        proto.getError = function () {
          if (armed && drew === this) {
            armed = false;
            getError.call(this);
            return this.OUT_OF_MEMORY;
          }
          return getError.call(this);
        };
        (globalThis as { __restoreGl?: () => void }).__restoreGl = () => {
          Object.assign(proto, { getError, drawElements });
        };
      });
      let failed: PreviewResult;
      try {
        failed = await op<PreviewResult>(ctx.page, "preview", {
          key: "shop",
          mode: "orientation",
          views: ["front"],
          pixelsPerUnit: 16,
          sheet: false,
        });
      } finally {
        await ctx.page.evaluate(() =>
          (globalThis as { __restoreGl?: () => void }).__restoreGl?.(),
        );
      }
      expect(failed.ok).toBe(false);
      if (!failed.ok) expect(failed.failure.code).toBe("preview.render-failed");
      expect((await detailInfo(ctx, "shop"))?.gpuTextures).toBe(0);
      await frontView(ctx, "shop", 16);
      expect((await detailInfo(ctx, "shop"))?.gpuTextures).toBe(loaded);

      expect((await op<{ ok: boolean }>(ctx.page, "release", "shop2")).ok).toBe(
        true,
      );
      expect(await liveDetail(ctx)).toBe(1);
      expect(await detailInfo(ctx, "shop2")).toBeNull();
      expect((await op<{ ok: boolean }>(ctx.page, "release", "shop")).ok).toBe(
        true,
      );
      expect(await liveDetail(ctx)).toBe(0);
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "A2 fixture G: voxel-geometry component with partial, overlapping, mixed-step regions",
    async () => {
      const reg = await repoRegistry();
      const planar = (
        id: string,
        at: [number, number, number],
        size: [number, number],
        step: 1 | 10,
      ) => ({
        id,
        kind: "planar_region" as const,
        role: "exterior_surface",
        positionCm: at,
        sizeCm: size,
        stepCm: step,
      });
      const fill = (region: string, color: string): Effect => ({
        region,
        use: "detailing.pattern",
        parameters: { kind: "fill", color },
      });
      const spec = (effects: Effect[]): ModelSpec => ({
        geometry: [{ key: "g", geometry: FIXTURE_G }],
        regions: [
          planar("A", [5, 0, 10], [20, 10], 1),
          planar("B", [10, 0, 10], [20, 20], 10),
        ],
        effects,
      });
      const make = async (key: string, effects: Effect[]) => {
        const a = authorSpec(reg, spec(effects), {
          name: "g",
          production: { pixelsPerUnit: 100 },
        });
        const k = await realizeKey(ctx, {
          key,
          request: {
            bundle: a.lowered.bundle,
            target: { kind: "asset", id: a.lowered.assetId },
            key,
            ...(a.wire ? { authoring: a.wire } : {}),
          },
        });
        return { a, k };
      };
      const front = async (k: string, dir: string) => {
        const pkg = await produceTo(ctx, k, "g_production", join(art, dir));
        const sp = pkg.manifest.sprites.find(
          (x) => x.directionIndex === 0 && x.frameIndex === 0,
        );
        if (!sp) throw new Error("no front sprite");
        return {
          sp,
          color: await pkg.png(sp.colorPath as string),
          depth: await pkg.png(sp.depthPath as string),
        };
      };
      const A1 = fill("A", "#C03020");
      const B1 = fill("B", "#20A040");
      const base = await make("g_base", []);
      const ab = await make("g_ab", [A1, B1]);
      const ba = await make("g_ba", [B1, A1]);

      // Same physical geometry and the same native project; only the renderer colors differ.
      const counts = await Promise.all(
        [base.k, ab.k, ba.k].map((k) =>
          op<{
            description: {
              identities: { kind: string; name: string }[];
              summary: { counts: { cubes: number; textures: number } };
            };
          }>(ctx.page, "describe", k),
        ),
      );
      expect(counts[1]?.description.summary.counts.cubes).toBe(
        counts[0]?.description.summary.counts.cubes,
      );
      expect(counts[1]?.description.summary.counts.textures).toBe(
        counts[0]?.description.summary.counts.textures,
      );

      const px = (
        f: Awaited<ReturnType<typeof front>>,
        x: number,
        y: number,
      ): string => {
        const c = pixelAt(f.color, x, 19 - y);
        return c[3] === 0 ? "transparent" : hex(c);
      };
      const qAt = (
        f: Awaited<ReturnType<typeof front>>,
        x: number,
        y: number,
      ) => {
        const d = pixelAt(f.depth, x, 19 - y);
        return (d[0] as number) * 256 + (d[1] as number);
      };
      const fb = await front(base.k, "g-base");
      const fa = await front(ab.k, "g-ab");
      const fr = await front(ba.k, "g-ba");
      for (const f of [fb, fa, fr])
        expect([f.sp.width, f.sp.height, ...f.sp.offset]).toEqual([
          30, 20, 0, -20,
        ]);
      // Baseline: material colors only.
      expect(px(fb, 2, 2)).toBe("b0a090");
      expect(px(fb, 7, 2)).toBe("b0a090");
      expect(px(fb, 2, 15)).toBe("2040c0");
      expect(px(fb, 15, 15)).toBe("transparent");
      // Detail, A then B.
      expect(px(fa, 2, 2)).toBe("b0a090"); // outside both regions
      expect(px(fa, 7, 2)).toBe("c03020"); // A only
      expect(px(fa, 12, 2)).toBe("20a040"); // overlap: B authored last
      expect(px(fa, 27, 2)).toBe("20a040"); // B only (coarse 10 cm cell)
      expect(px(fa, 2, 15)).toBe("2040c0"); // untouched blue cell keeps its own material
      expect(px(fa, 15, 15)).toBe("transparent"); // empty allocated cell stays empty
      // Detail, B then A.
      expect(px(fr, 12, 2)).toBe("c03020");
      expect(px(fr, 27, 2)).toBe("20a040");
      // Occupancy and depth are identical in every variant (appearance never moves geometry).
      for (const [x, y] of [
        [2, 2],
        [12, 2],
        [27, 2],
        [2, 15],
        [15, 15],
      ] as const) {
        const want = px(fb, x, y) === "transparent" ? 0 : 32972;
        expect(qAt(fb, x, y)).toBe(want);
        expect(qAt(fa, x, y)).toBe(want);
        expect(qAt(fr, x, y)).toBe(want);
      }

      // The partially covered faces keep their material textures and UVs.
      const native = await nativeState(ctx, base.k);
      expect(await nativeState(ctx, ab.k)).toEqual(native);
      expect(await nativeState(ctx, ba.k)).toEqual(native);
      for (const k of [base.k, ab.k, ba.k])
        expect((await op<{ ok: boolean }>(ctx.page, "release", k)).ok).toBe(
          true,
        );
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "A3 production-local voxel model and source-authored profiles through the CLI source flow (qualified selection; color-only profile)",
    async () => {
      const token = "authoring-test-token-0123456789abcdef";
      const port = await startBridge(ctx, token, 0);
      const dir = join(art, "profile");
      await mkdir(dir, { recursive: true });
      const profile = (name: string, withDepth: boolean) =>
        `import { production } from "ai-sprite-asset-bench/author";

export default production({
  key: "${name}",
  elevation: 0,
  views: [
    { name: "front", azimuth: 0 },
    { name: "left", azimuth: 90 },
  ],
  pixelsPerUnit: 100,
  fps: 1,
  depthRange: [-2, 2],
  lightingSpace: "world",
  ambient: 0.5,
  lights: [{ direction: [0, 0, 1], intensity: 0.25 }],
  channels: ${JSON.stringify(withDepth ? ["color", "depth"] : ["color"])},
});
`;
      await Bun.write(
        join(dir, "profiles", "lit.ts"),
        profile("lit_sides", true),
      );
      await Bun.write(
        join(dir, "profiles", "plain.ts"),
        profile("plain_color", false),
      );
      // Production-local geometry: an L of four cells whose material is imported from an adjacent module.
      await Bun.write(
        join(dir, "geometry", "mat.ts"),
        `import { material } from "ai-sprite-asset-bench/author";

export const paint = material("paint", "#AA2222");
`,
      );
      await Bun.write(
        join(dir, "geometry", "door.ts"),
        `import { fill, geometry } from "ai-sprite-asset-bench/author";
import { paint } from "./mat";

export const door = geometry({
  key: "door",
  size: [3, 2, 1],
  cellCm: 10,
  operations: [
    fill(paint, { from: [0, 0, 0], to: [2, 0, 0] }),
    fill(paint, { from: [0, 1, 0], to: [0, 1, 0] }),
  ],
});
`,
      );
      await Bun.write(
        join(dir, "m.ts"),
        `import { model } from "ai-sprite-asset-bench/author";
import { door } from "./geometry/door";

export default model({
  key: "blk",
  regions: [
    {
      id: "front",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 0, 10],
      sizeCm: [10, 10],
      stepCm: 1,
      targets: ["b"],
    },
  ],
  children: [
    {
      key: "b",
      use: "model.block",
      parameters: { size_cm: [10, 10, 10], material: "#808080" },
    },
    {
      key: "door",
      positionCm: [30, 0, 0],
      inline: { geometry: [{ key: "d", geometry: door }] },
    },
  ],
  effects: [
    {
      region: "front",
      use: "detailing.pattern",
      parameters: { kind: "fill", color: "#C03020" },
    },
  ],
});
`,
      );
      const run = async (...args: string[]) => {
        const p = Bun.spawn(
          [process.execPath, join(ROOT, "scripts", "asset.ts"), ...args],
          {
            cwd: ROOT,
            env: {
              ...process.env,
              AI_SPRITE_BRIDGE_PORT: String(port),
              AI_SPRITE_BRIDGE_TOKEN: token,
            },
            stdout: "pipe",
            stderr: "pipe",
          },
        );
        const [raw, err] = await Promise.all([
          new Response(p.stdout).text(),
          new Response(p.stderr).text(),
        ]);
        const code = await p.exited;
        if (!raw.trim()) throw new Error(`no output: ${err}`);
        return { code, json: JSON.parse(raw) as Json };
      };
      try {
        const common = [
          "--spec",
          join(dir, "m.ts"),
          "--name",
          "blk",
          "--profile-source",
          join(dir, "profiles", "lit.ts"),
          "--profile-source",
          join(dir, "profiles", "plain.ts"),
        ];
        const realized = await run("realize", ...common, "--key", "prof");
        expect(realized.code).toBe(0);
        const out1 = join(dir, "lit");
        await rm(out1, { recursive: true, force: true });
        const lit = await run(
          "produce",
          "--key",
          "prof",
          "--profile",
          "lit_sides",
          "--out",
          out1,
        );
        expect(lit.code).toBe(0);
        const m1 = JSON.parse(
          await readFile(join(out1, "manifest.json"), "utf8"),
        ) as Manifest;
        expect(m1.sprites.map((x) => x.directionIndex).sort()).toEqual([0, 1]);
        const s0 = spriteOf(m1, short(m1.sprites[0]?.layerId as string), 0);
        const color = decodePng(
          new Uint8Array(await readFile(join(out1, s0.colorPath as string))),
        );
        const depth = decodePng(
          new Uint8Array(await readFile(join(out1, s0.depthPath as string))),
        );
        const mid = pixelAt(color, 5, s0.height - 1 - 5);
        const base = rgb("#C03020");
        for (let k = 0; k < 3; k++)
          expect(
            Math.abs(
              (mid[k] as number) -
                linearToSrgb(0.75 * srgbToLinear(base[k] as number)),
            ),
          ).toBeLessThanOrEqual(1);
        // The production-local L (x 30..60 cm) is realized with its own imported material.
        expect(s0.width).toBeGreaterThan(10);
        const door = pixelAt(color, 45, s0.height - 1 - 5);
        const doorBase = rgb("#AA2222");
        for (let k = 0; k < 3; k++)
          expect(
            Math.abs(
              (door[k] as number) -
                linearToSrgb(0.75 * srgbToLinear(doorBase[k] as number)),
            ),
          ).toBeLessThanOrEqual(1);
        const dp = pixelAt(depth, 5, s0.height - 1 - 5);
        expect((dp[0] as number) * 256 + (dp[1] as number)).toBe(34406);

        const out2 = join(dir, "plain");
        await rm(out2, { recursive: true, force: true });
        const plain = await run(
          "produce",
          "--key",
          "prof",
          "--profile",
          "workspace/profiles/plain.ts#plain_color",
          "--out",
          out2,
        );
        expect(plain.code).toBe(0);
        const m2 = JSON.parse(
          await readFile(join(out2, "manifest.json"), "utf8"),
        ) as Manifest;
        const p0 = m2.sprites.find((x) => x.directionIndex === 0);
        expect(p0?.colorPath).toBeTruthy();
        expect(p0?.depthPath).toBeFalsy();
        expect(m2.sprites.map((x) => x.directionIndex).sort()).toEqual([0, 1]);
        const c2 = decodePng(
          new Uint8Array(await readFile(join(out2, p0?.colorPath as string))),
        );
        const same = pixelAt(c2, 5, (p0?.height as number) - 1 - 5);
        expect([same[0], same[1], same[2]]).toEqual([mid[0], mid[1], mid[2]]);
        await run("release", "--key", "prof");
      } finally {
        await stopBridge(ctx);
      }
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "A2 lifecycle: externally closed owner is disposed; invalid payloads are refused before mutation",
    async () => {
      const a = author(await repoRegistry(), {
        use: "assembly.shop.miniature",
        name: "shop",
        production: { pixelsPerUnit: 32 },
      });
      const req = (key: string, extra: Json = {}): Json => ({
        bundle: a.lowered.bundle,
        target: { kind: "asset", id: a.lowered.assetId },
        key,
        authoring: a.wire,
        ...extra,
      });
      for (const k of ["gone", "stays"])
        expect(
          (await op<{ ok: boolean }>(ctx.page, "realize", req(k))).ok,
        ).toBe(true);
      for (const k of ["gone", "stays"])
        expect(
          (
            await op<PreviewResult>(ctx.page, "preview", {
              key: k,
              mode: "orientation",
              views: ["front"],
              pixelsPerUnit: 16,
              sheet: false,
            })
          ).ok,
        ).toBe(true);
      const n = (await detailInfo(ctx, "gone"))?.gpuTextures as number;
      expect(n).toBeGreaterThan(0);
      expect(await liveDetail(ctx)).toBe(2);
      const goneUuid = (
        await op<{ description: { summary: { projectUuid: string } } }>(
          ctx.page,
          "describe",
          "gone",
        )
      ).description.summary.projectUuid;
      // The user closes the owned project through the host API; the plugin is not involved.
      await ctx.page.evaluate(async (u) => {
        const p = ModelProject.all.find((x) => x.uuid === u);
        if (!p) throw new Error("project missing");
        await p.close(true);
      }, goneUuid);
      // Ownership reconciliation notices the loss and releases the detail state and its GPU textures.
      const listed = await op<{ ownedKeys: string[] }>(
        ctx.page,
        "listProjects",
      );
      expect(listed.ownedKeys).toEqual(["stays"]);
      expect(await liveDetail(ctx)).toBe(1);
      expect(await detailInfo(ctx, "gone")).toBeNull();
      expect((await detailInfo(ctx, "stays"))?.gpuTextures).toBe(n);

      // Invalid decoded payloads are refused before the candidate exists; the prior project stays.
      const wire = a.wire as NonNullable<typeof a.wire>;
      const l0 = wire.layers[0] as (typeof wire.layers)[number];
      const bytes = l0.width * l0.height * 4;
      const open0 = await countOpen(ctx);
      const sel0 = await ctx.page.evaluate(() => Project?.uuid ?? null);
      const refuse = async (authoring: unknown): Promise<void> => {
        const r = await op<{
          ok: boolean;
          failure?: { code: string; message: string };
        }>(ctx.page, "realize", req("stays", { replace: true, authoring }));
        expect(r.ok).toBe(false);
        expect(r.failure?.code).toBe("authoring.invalid");
        expect(await countOpen(ctx)).toBe(open0);
        expect(await ctx.page.evaluate(() => Project?.uuid ?? null)).toBe(sel0);
        expect((await detailInfo(ctx, "stays"))?.gpuTextures).toBe(n);
      };
      const withData = (data: string) => ({
        ...wire,
        layers: [{ ...l0, data }, ...wire.layers.slice(1)],
      });
      await refuse(withData(toBase64(new Uint8Array(bytes - 4)))); // valid base64, wrong length
      const tag = new Uint8Array(bytes);
      tag[3] = 7;
      await refuse(withData(toBase64(tag)));
      await refuse(withData("!".repeat(l0.data.length)));
      await refuse({ ...wire, version: 1 });
      expect((await op<{ ok: boolean }>(ctx.page, "release", "stays")).ok).toBe(
        true,
      );
      expect(await liveDetail(ctx)).toBe(0);
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "appearance sampling is unchanged by a large translation of the model",
    async () => {
      // 2^17 + 17 cm along x: native geometry is still far finer than the 1 cm cells there.
      const reg = await repoRegistry();
      const render = async (key: string, x: number) => {
        const a = authorSpec(
          reg,
          {
            regions: [
              {
                id: "front",
                kind: "planar_region",
                role: "exterior_surface",
                positionCm: [x - 100, 0, 2],
                sizeCm: [200, 2],
                stepCm: 1,
                targets: ["tile"],
              },
            ],
            children: [
              {
                key: "tile",
                use: "model.block",
                parameters: { size_cm: [4, 2, 2], material: "#808080" },
                positionCm: [x, 0, 0],
              },
            ],
            effects: [
              {
                region: "front",
                use: "detailing.pattern",
                parameters: {
                  kind: "fill",
                  rect_cm: [101, 0, 102, 2],
                  color: "#C03020",
                },
              },
              {
                region: "front",
                use: "detailing.pattern",
                parameters: {
                  kind: "fill",
                  rect_cm: [102, 0, 103, 2],
                  color: "#20A040",
                },
              },
            ],
          },
          // front only: along a side view the translation is depth, which a range cannot follow
          { name: "tile", production: { sources: [TILE_VIEWS] } },
        );
        await realizeKey(ctx, {
          key,
          request: {
            bundle: a.lowered.bundle,
            target: { kind: "asset", id: a.lowered.assetId },
            key,
            authoring: a.wire,
          },
        });
        const pkg = await produceTo(ctx, key, "tile_front", join(art, key));
        const sp = spriteOf(
          pkg.manifest,
          short(pkg.manifest.layers[0]?.id as string),
          0,
        );
        const out = {
          size: [sp.width, sp.height],
          color: await pkg.png(sp.colorPath as string),
          depth: await pkg.png(sp.depthPath as string),
        };
        await op(ctx.page, "release", key);
        return out;
      };
      const near = await render("tile_near", 0);
      const far = await render("tile_far", 2 ** 17 + 17);
      expect(near.size).toEqual([4, 2]);
      expect(far.size).toEqual(near.size);
      for (const y of [0, 1])
        expect([0, 1, 2, 3].map((x) => hex(pixelAt(far.color, x, y)))).toEqual([
          "808080",
          "c03020",
          "20a040",
          "808080",
        ]);
      expect(Buffer.from(far.color.data)).toEqual(Buffer.from(near.color.data));
      expect(Buffer.from(far.depth.data)).toEqual(Buffer.from(near.depth.data));
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "221 ordered one-cell layers on one tiny face all apply",
    async () => {
      const color = (i: number) => `#${i.toString(16).padStart(2, "0")}2040`;
      const a = authorSpec(
        await repoRegistry(),
        {
          regions: [
            {
              id: "dot",
              kind: "planar_region",
              role: "exterior_surface",
              positionCm: [0, 0, 2],
              sizeCm: [1, 1],
              stepCm: 1,
              targets: ["chip"],
            },
          ],
          children: [
            {
              key: "chip",
              use: "model.block",
              parameters: { size_cm: [2, 2, 2], material: "#808080" },
            },
          ],
          // the last layer adds on top of the 220th replacement: a truncated list cannot match
          effects: [
            ...Array.from({ length: 220 }, (_, i) => ({
              region: "dot",
              use: "detailing.pattern",
              parameters: { kind: "fill", color: color(i) },
            })),
            {
              region: "dot",
              use: "detailing.pattern",
              parameters: { kind: "fill", color: "#204060" },
            },
          ],
        },
        { name: "chip", production: { pixelsPerUnit: 100 } },
      );
      expect(a.appearance.report.layers.length).toBe(221);
      const key = await realizeKey(ctx, {
        key: "chip",
        request: {
          bundle: a.lowered.bundle,
          target: { kind: "asset", id: a.lowered.assetId },
          key: "chip",
          authoring: a.wire,
        },
      });
      const f = await frontView(ctx, key);
      expect([f.png.width, f.png.height]).toEqual([2, 2]);
      expect(hex(pixelAt(f.png, 0, 1))).toBe("204060");
      expect(hex(pixelAt(f.png, 1, 0))).toBe("808080");
      expect((await detailInfo(ctx, key))?.layers).toBe(221);
      await op(ctx.page, "release", key);
    },
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "a mark follows a moving instance through an animated composition; depth is unchanged",
    () => movingMark(ctx, art),
  );

  // -------------------------------------------------------------------------------------------------
  await ctx.scenario(
    "authoring",
    "scoped partitions: kept, mapped and collapsed groups in actual production",
    () => partitionOrder(ctx, art),
  );

  await ctx.scenario(
    "authoring",
    "can contrast: separate appearance, exact color and depth pixels at two densities",
    () => canContrast(ctx, art),
  );
}

const TILE_VIEWS = bundleOf("workspace/tile_views.ts", [
  production({
    key: "tile_front",
    elevation: 0,
    views: [{ name: "front", azimuth: 0 }],
    pixelsPerUnit: 100,
    fps: 1,
    depthRange: [-2, 2],
    lightingSpace: "world",
    ambient: 1,
    channels: ["color", "depth"],
  }),
]);

// ---- animated mark and scoped partitions --------------------------------------------------------------

async function movingMark(ctx: GroupContext, art: string): Promise<void> {
  const target = { kind: "composition", id: "contrast.ts#moving_follow" };
  const views = bundleOf("workspace/mark_views.ts", [
    production({
      key: "mark_views",
      elevation: 30,
      views: [{ name: "oblique", azimuth: 20 }],
      pixelsPerUnit: 48,
      fps: 5,
      depthRange: [-8, 8],
      lightingSpace: "world",
      ambient: 1,
      channels: ["color", "depth"],
    }),
  ]);
  const bundle = mergeBundles([coordinated(), views]);
  // One red 2 m cell exactly on every face of the sliding prop, in the prop asset's rest space.
  const plan = planOf(coordinated(), target as never);
  const prop = plan.instances.find((i) => i.name === "prop");
  if (!prop) throw new Error("no prop");
  const frames = restFrames(prop);
  type V = [number, number, number];
  const axes: Record<(typeof FACE_NAMES)[number], [V, V]> = {
    south: [
      [1, 0, 0],
      [0, 1, 0],
    ],
    north: [
      [-1, 0, 0],
      [0, 1, 0],
    ],
    east: [
      [0, 0, -1],
      [0, 1, 0],
    ],
    west: [
      [0, 0, 1],
      [0, 1, 0],
    ],
    up: [
      [1, 0, 0],
      [0, 0, -1],
    ],
    down: [
      [1, 0, 0],
      [0, 0, 1],
    ],
  };
  const faces = prop.parts.flatMap((part) =>
    part.boxes.flatMap((b, box) =>
      FACE_NAMES.map((face) => {
        const frame = frames.get(part.bone);
        if (!frame) throw new Error(`no bone ${part.bone}`);
        const rect = faceRect(frame, part, b, face);
        const [u, v] = axes[face];
        // the corner the (u, v) cell grid starts from; the plane coordinate is the face's own
        const origin = rect.min.map((lo, k) =>
          u[k] === -1 || v[k] === -1 ? (rect.max[k] as number) : lo,
        );
        const id = `f${box}_${part.name}_${face}`;
        return {
          layer: {
            id,
            region: id,
            origin,
            u,
            v,
            width: 1,
            height: 1,
            stepCm: 100,
            data: toBase64(new Uint8Array([208, 16, 16, CELL_REPLACE])),
          },
          binding: {
            asset: prop.asset,
            part: part.name,
            box,
            face,
            layers: [id],
          },
        };
      }),
    ),
  );
  const authoring = {
    version: AUTHORING_WIRE_VERSION,
    layers: faces.map((f) => f.layer),
    bindings: faces.map((f) => f.binding),
  };
  const run = async (key: string, extra: Json) => {
    await realizeKey(ctx, {
      key,
      request: { bundle, target, key, ...extra },
    });
    const pkg = await produceTo(ctx, key, "mark_views", join(art, key));
    const sprites = await Promise.all(
      pkg.manifest.sprites.map(async (s) => ({
        id: `${short(s.layerId)}/${s.frameIndex}`,
        layer: short(s.layerId),
        frame: s.frameIndex,
        at: [s.width, s.height, ...s.offset],
        color: await pkg.png(s.colorPath as string),
        depth: await pkg.png(s.depthPath as string),
      })),
    );
    return sprites.sort((a, b) => a.id.localeCompare(b.id));
  };
  const plain = await run("mark_plain", {});
  const marked = await run("mark_on", { authoring });
  expect(marked.map((s) => [s.id, s.at])).toEqual(
    plain.map((s) => [s.id, s.at]),
  );
  const red = (png: Decoded): number => {
    let n = 0;
    for (let i = 0; i < png.data.length; i += 4)
      if (png.data[i] === 208 && png.data[i + 1] === 16) n++;
    return n;
  };
  const places = new Set<string>();
  let markedSprites = 0;
  for (const [i, s] of marked.entries()) {
    const p = plain[i] as (typeof plain)[number];
    expect(Buffer.from(s.depth.data).equals(Buffer.from(p.depth.data))).toBe(
      true,
    );
    expect(await planeDigest(s.color, "alpha")).toBe(
      await planeDigest(p.color, "alpha"),
    );
    expect(red(p.color)).toBe(0);
    if (red(s.color) === 0) {
      // the actor's layers are exactly the plain ones
      expect(Buffer.from(s.color.data).equals(Buffer.from(p.color.data))).toBe(
        true,
      );
      continue;
    }
    markedSprites++;
    places.add(s.at.join(","));
  }
  expect(markedSprites).toBeGreaterThanOrEqual(5); // every sampled frame shows the prop
  expect(places.size).toBeGreaterThan(1); // and the mark moved with it
  // Out-of-order random access: the same time renders the same pixels.
  const at = async (times: number[]) => {
    const r = await op<PreviewResult>(ctx.page, "preview", {
      key: "mark_on",
      mode: "profile",
      profile: "mark_views",
      times,
      sheet: false,
    });
    if (!r.ok) throw new Error(r.failure.message);
    return r.preview.views.map((v) => v.png);
  };
  const forward = await at([0.2, 0.8]);
  const backward = await at([0.8, 0.2]);
  expect(forward.length).toBe(2);
  expect(backward).toEqual([forward[1], forward[0]] as string[]);
  expect(forward[0]).not.toBe(forward[1] as string);
  for (const key of ["mark_plain", "mark_on"])
    await op(ctx.page, "release", key);
  expect(await liveDetail(ctx)).toBe(0);
}

/** Two equal-depth overlapping blocks in two appliances: group identity, order and priority. */
async function partitionOrder(ctx: GroupContext, art: string): Promise<void> {
  const unit = (key: string, structure: number, color: string) =>
    model({
      key,
      partitions: [
        { name: "structure", priority: structure },
        { name: "contents", priority: structure + 1 },
      ],
      partition: "structure",
      pieces: [{ key: "body", sizeCm: [10, 10, 10], material: color }],
    });
  const reg = await repoRegistry();
  const layers = async (
    key: string,
    spec: Partial<ModelSpec>,
    second: Json = {},
  ) => {
    const a = authorSpec(
      reg,
      {
        ...spec,
        children: [
          { key: "shelf", use: unit("shelf_unit", 0, "#C03020") },
          {
            key: "fridge",
            use: unit("fridge_unit", 2, "#20A040"),
            positionCm: [5, 0, 0],
            ...second,
          },
        ],
      },
      { name: key, production: { pixelsPerUnit: 100 } },
    );
    await realizeKey(ctx, {
      key,
      request: {
        bundle: a.lowered.bundle,
        target: { kind: "asset", id: a.lowered.assetId },
        key,
      },
    });
    const pkg = await produceTo(ctx, key, `${key}_production`, join(art, key));
    const out = await Promise.all(
      [...pkg.manifest.layers]
        .sort((x, y) => x.priority - y.priority)
        .map(async (l) => {
          const s = spriteOf(pkg.manifest, short(l.id), 0);
          return {
            layer: short(l.id),
            priority: l.priority,
            x: s.offset[0],
            width: s.width,
            first: hex(pixelAt(await pkg.png(s.colorPath as string), 0, 0)),
          };
        }),
    );
    await op(ctx.page, "release", key);
    return out;
  };
  expect(await layers("kept", {})).toEqual([
    {
      layer: "p_5_shelf_9_structure",
      priority: 0,
      x: 0,
      width: 10,
      first: "c03020",
    },
    {
      layer: "p_6_fridge_9_structure",
      priority: 1,
      x: 5,
      width: 10,
      first: "20a040",
    },
  ]);
  const declared = {
    partitions: [
      { name: "fixtures", priority: 5 },
      { name: "stock", priority: 9 },
    ],
  };
  expect(
    (
      await layers("mapped", declared, {
        partitionMap: { structure: "stock" },
      })
    ).map((l) => [l.layer, l.priority]),
  ).toEqual([
    ["stock", 9],
    ["p_5_shelf_9_structure", 10],
  ]);
  expect(
    (await layers("collapsed", declared, { partition: "fixtures" })).map(
      (l) => [l.layer, l.priority, l.width],
    ),
  ).toEqual([
    ["fixtures", 5, 10],
    ["p_5_shelf_9_structure", 10, 10],
  ]);
}

// ---- the can contrast: one readable source, two configured cans, independent pixel oracles -----------

const CAN_VIEWS = bundleOf(
  "workspace/can_views.ts",
  [100, 32].map((ppu) =>
    production({
      key: `can_${ppu}`,
      elevation: 0,
      views: [{ name: "front", azimuth: 0 }],
      pixelsPerUnit: ppu,
      fps: 1,
      depthRange: [-2, 2],
      lightingSpace: "world",
      ambient: 1,
      channels: ["color", "depth"],
    }),
  ),
);

async function canContrast(ctx: GroupContext, art: string): Promise<void> {
  const can = "model.container.drink_can";
  const plain = model({
    key: "plain_can",
    geometry: [canShape],
    materials: { body: "#B64938", metal: "#B9BDC2" },
  });
  const pair = async (key: string, detailed: boolean) => {
    const a = authorSpec(
      await repoRegistry(),
      {
        children: ["#C03020", "#20A040"].map((label_color, i) => ({
          key: `can_${i}`,
          ...(detailed
            ? { use: can, parameters: { label_color } }
            : { use: plain }),
          positionCm: [20 * i, 0, 0] as const,
        })),
      },
      { name: key, production: { sources: [CAN_VIEWS] } },
    );
    await realizeKey(ctx, {
      key,
      request: {
        bundle: a.lowered.bundle,
        target: { kind: "asset", id: a.lowered.assetId },
        key,
        ...(a.wire ? { authoring: a.wire } : {}),
      },
    });
    const d = await op<{
      description: { summary: { counts: { cubes: number } } };
    }>(ctx.page, "describe", key);
    const render = async (profile: string) => {
      const pkg = await produceTo(
        ctx,
        key,
        profile,
        join(art, `${key}-${profile}`),
      );
      const sp = pkg.manifest.sprites[0];
      if (!sp) throw new Error("no sprite");
      return {
        frame: [sp.width, sp.height, ...sp.offset],
        color: await pkg.png(sp.colorPath as string),
        depth: await pkg.png(sp.depthPath as string),
      };
    };
    return {
      cubes: d.description.summary.counts.cubes,
      fine: await render("can_100"),
      coarse: await render("can_32"),
    };
  };
  const detailed = await pair("cans", true);
  const bare = await pair("cans_plain", false);

  expect(detailed.fine.frame).toEqual([29, 12, 0, -12]);
  const at = (img: Decoded, u: number, v: number) => pixelAt(img, u, 11 - v);
  for (const [u, v, color] of [
    [4, 5, "c03020"],
    [24, 5, "20a040"],
    [2, 5, "b64938"],
    [22, 5, "b64938"],
    [4, 0, "b9bdc2"],
    [24, 0, "b9bdc2"],
  ] as const)
    expect(hex(at(detailed.fine.color, u, v))).toBe(color);
  expect(at(detailed.fine.color, 15, 5)[3]).toBe(0);
  const q = (u: number, v: number) => {
    const d = at(detailed.fine.depth, u, v);
    return [(d[0] as number) * 256 + (d[1] as number), d[2], d[3]];
  };
  expect(q(4, 5)).toEqual([34242, 0, 255]); // front face, 9 cm toward the viewer
  expect(q(0, 5)).toEqual([33914, 0, 255]); // cut corner, 7 cm
  expect([...at(detailed.fine.depth, 15, 5)]).toEqual([0, 0, 0, 0]);

  // Appearance never moves geometry, at either output density.
  expect(detailed.cubes).toBe(bare.cubes);
  for (const density of ["fine", "coarse"] as const) {
    const [a, b] = [detailed[density], bare[density]];
    expect(a.frame).toEqual(b.frame);
    for (const [x, y, channel] of [
      [a.depth, b.depth, "depth"],
      [a.color, b.color, "alpha"],
    ] as const)
      expect(await planeDigest(x, channel)).toBe(await planeDigest(y, channel));
  }
  expect(detailed.coarse.frame[0]).toBeLessThan(
    detailed.fine.frame[0] as number,
  );
}

export type { PreviewData };
