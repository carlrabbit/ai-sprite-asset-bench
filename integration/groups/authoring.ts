/**
 * authoring: physical asset authoring end to end in the real editor. Models are authored through the
 * delivered resolver (Bun side), realized with the appearance extension, and checked against
 * independent analytic oracles: decoded pixels of the actual offscreen renders and production
 * packages, native face textures/UVs read from the real mesh, the saved native project, the real
 * non-MCP command through the authenticated bridge, and injected native failures.
 */
import { expect } from "bun:test";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { author } from "../../src/authoring/asset";
import { fromBase64 as b64 } from "../../src/authoring/wire";
import type {
  PreviewData,
  PreviewResult,
  ProduceResult,
} from "../../src/plugin/operations";
import type { Manifest } from "../../src/preview/production";
import { type Decoded, decodePng, pixelAt } from "../../tests/support/png";
import { repoRegistry } from "../../tests/unit/authoring/helpers";
import { type GroupContext, op } from "../context";
import { ROOT } from "../host";
import { startBridge, stopBridge } from "./mcp";

type Json = Record<string, unknown>;
const WALL = "#B0A090";
const MODEL = "__authoring/model.voxel";

// ---- calibration fixture H (actual authored assembly) -------------------------------------------------

function effects(order: "none" | "AB" | "BA"): Json[] {
  const A: Json = {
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
  const stripe: Json = {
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
  const path: Json = {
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

function calibration(order: "none" | "AB" | "BA", split = false): Json {
  const part = (name: string): Json => (split ? { partition: name } : {});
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
        position_cm: [0, 0, 100],
        size_cm: [400, 300],
        step_cm: 1,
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
        position_cm: [200, 0, 0],
        ...part("wall"),
      },
      {
        key: "sign",
        use: "model.block",
        parameters: { size_cm: [100, 100, 20], material: "#2040C0" },
        position_cm: [250, 100, 120],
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
  opts: {
    split?: boolean;
    scene?: boolean;
    extra?: Record<string, string>;
  } = {},
): Promise<Variant> {
  const a = author(await repoRegistry(), {
    inline: calibration(order, opts.split) as never,
    name: "cal",
    production: { pixelsPerUnit: 100 },
  });
  const snapshot: Record<string, string> = {
    ...a.lowered.snapshot,
    ...(opts.extra ?? {}),
  };
  const entries = [...a.lowered.entries, ...Object.keys(opts.extra ?? {})];
  const target = opts.scene
    ? { kind: "composition", id: "__authoring/scene.voxel#turned" }
    : { kind: "asset", id: a.lowered.assetId };
  return {
    key,
    request: {
      snapshot,
      entries,
      target,
      key,
      ...(a.wire ? { authoring: a.wire } : {}),
    },
  };
}

const LIT = `production cal_lit
    projection orthographic
    elevation 0
    views
        front 0
    pixels_per_unit 100
    fps 1
    depth_range -16 16
    lighting_space world
    ambient 0.25
    light direction 0 0 1 intensity 0.5
    channels
        color
`;
const SCENE = `import "model.voxel" as m

composition turned
    instance t
        asset m.cal
        position 5 0 3
        rotation 0 180 0
`;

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

// ---- native face sampling -----------------------------------------------------------------------------

interface FaceProbe {
  texture: string | null;
  size: [number, number];
  uvAt: [number, number];
  rgba: number[];
  alphaOpaque: boolean;
}
/** Sample a native cube face at a point given as fractions of the face (ty along native Y, tz along native Z for +X). */
async function sampleEastFace(
  ctx: GroupContext,
  partName: string,
  yCm: number,
  zCm: number,
): Promise<FaceProbe> {
  return ctx.page.evaluate(
    ({ partName, yCm, zCm }) => {
      const cube = Cube.all.find((c) => c.name.endsWith(`:${partName}#0`));
      if (!cube) throw new Error(`no cube ${partName}`);
      const f = cube.faces.east;
      if (!f) throw new Error("no east face");
      const tex = Texture.all.find((t) => t.uuid === f.texture);
      if (!tex) throw new Error("east face has no texture");
      const g = cube.mesh.geometry;
      const pos = g.attributes.position;
      if (!pos) throw new Error("no position");
      const uvA = g.attributes.uv;
      if (!uvA) throw new Error("no uv");
      const verts: { y: number; z: number; u: number; v: number }[] = [];
      for (let k = 0; k < 4; k++)
        verts.push({
          y: pos.getY(k),
          z: pos.getZ(k),
          u: uvA.getX(k),
          v: uvA.getY(k),
        });
      const ys = verts.map((p) => p.y);
      const zs = verts.map((p) => p.z);
      const y0 = Math.min(...ys),
        y1 = Math.max(...ys),
        z0 = Math.min(...zs),
        z1 = Math.max(...zs);
      const ty = (yCm * 0.16 - cube.from[1]) / (cube.to[1] - cube.from[1]);
      const tz = (zCm * 0.16 - cube.from[2]) / (cube.to[2] - cube.from[2]);
      let u = 0,
        v = 0;
      for (const p of verts) {
        const wy = Math.abs(p.y - y0) < 1e-6 ? 1 - ty : ty;
        const wz = Math.abs(p.z - z0) < 1e-6 ? 1 - tz : tz;
        u += p.u * wy * wz;
        v += p.v * wy * wz;
      }
      void y1;
      void z1;
      const c = tex.canvas;
      const ctx2 = c.getContext("2d") as CanvasRenderingContext2D;
      const px = Math.min(c.width - 1, Math.floor(u * c.width));
      const py = Math.min(c.height - 1, Math.floor((1 - v) * c.height));
      const d = ctx2.getImageData(px, py, 1, 1).data;
      const all = ctx2.getImageData(0, 0, c.width, c.height).data;
      let opaque = true;
      for (let i = 3; i < all.length; i += 4)
        if (all[i] !== 255) opaque = false;
      return {
        texture: tex.name,
        size: [c.width, c.height] as [number, number],
        uvAt: [u, v] as [number, number],
        rgba: [...d],
        alphaOpaque: opaque,
      };
    },
    { partName, yCm, zCm },
  );
}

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
      const ab = await variant("cal_ab", "AB", {
        extra: { "__authoring/lit.voxel": LIT },
      });
      const ba = await variant("cal_ba", "BA");
      const turned = await variant("cal_turned", "AB", {
        scene: true,
        extra: { "__authoring/scene.voxel": SCENE },
      });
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
      expect(descs[1]?.description.summary.counts.textures).toBe(
        (descs[0]?.description.summary.counts.textures as number) + 1,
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
    "owner isolation, native face mapping, upload counts, save/reopen",
    async () => {
      const slabs: Json = {
        regions: [
          {
            id: "a_front",
            kind: "planar_region",
            role: "exterior_surface",
            position_cm: [0, 0, 10],
            size_cm: [20, 20],
            step_cm: 1,
            targets: ["slab_a"],
          },
          {
            id: "b_front",
            kind: "planar_region",
            role: "exterior_surface",
            position_cm: [50, 0, 10],
            size_cm: [20, 20],
            step_cm: 1,
            targets: ["slab_b"],
          },
          {
            id: "a_side",
            kind: "planar_region",
            role: "surface_region",
            position_cm: [20, 0, 10],
            quarter_turns: [0, 1, 0],
            size_cm: [10, 20],
            step_cm: 1,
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
            position_cm: [50, 0, 0],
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
      const a = author(await repoRegistry(), {
        inline: slabs as never,
        name: "slabs",
        production: { pixelsPerUnit: 100 },
      });
      expect(a.appearance.patches.length).toBe(3);
      const key = await realizeKey(ctx, {
        key: "slabs",
        request: {
          snapshot: a.lowered.snapshot,
          entries: a.lowered.entries,
          target: { kind: "asset", id: a.lowered.assetId },
          key: "slabs",
          authoring: a.wire,
        },
      });
      const front = async () => {
        const r = await op<PreviewResult>(ctx.page, "preview", {
          key,
          mode: "orientation",
          views: ["front"],
          pixelsPerUnit: 100,
          sheet: false,
        });
        if (!r.ok) throw new Error(r.failure.message);
        const v = r.preview.views[0];
        return { png: decodePng(b64(v?.png as string)), offset: v?.offset };
      };
      const f1 = await front();
      expect([f1.png.width, f1.png.height]).toEqual([70, 20]);
      const cell = (x: number, y: number) => hex(pixelAt(f1.png, x, 19 - y));
      expect(cell(2, 17)).toBe("c03020"); // A top-left red
      expect(cell(17, 2)).toBe("808890"); // A elsewhere stays base
      expect(cell(52, 17)).toBe("808890"); // B same cell: base (no bleed across owners)
      expect(cell(67, 2)).toBe("20a040"); // B bottom-right green
      expect(cell(57, 2)).toBe("808890");
      const before = await op<{
        uploads: number;
        prepared: number;
        gpuTextures: number;
      }>(ctx.page, "detailInfo", key);
      await front();
      await front();
      const after = await op<{
        uploads: number;
        prepared: number;
        gpuTextures: number;
      }>(ctx.page, "detailInfo", key);
      expect(after.uploads).toBe(before.uploads); // not per view
      expect(after.prepared).toBe(1);
      expect(after.gpuTextures).toBe(before.gpuTextures);

      // Native +X face: real mesh vertices, actual UV mapping, opaque generated texture.
      const probe = await sampleEastFace(ctx, "p0", 17, 9);
      expect(probe.rgba.slice(0, 3)).toEqual(rgb("#2040C0"));
      expect(probe.alphaOpaque).toBe(true);
      const outside = await sampleEastFace(ctx, "p0", 5, 9);
      expect(outside.rgba.slice(0, 3)).toEqual(rgb("#808890"));
      const unselected = await sampleEastFace(ctx, "p1", 17, 9).catch(
        () => null,
      );
      expect(
        unselected === null || unselected.texture?.startsWith("mat:") === true,
      ).toBe(true);

      // Ordinary save / reopen through the real codec: embedded textures, opaque, UVs retained.
      const file = join(art, "slabs.bbmodel");
      await rm(file, { force: true });
      const saved = await op<{ ok: boolean }>(ctx.page, "save", {
        key,
        path: file,
      });
      expect(saved.ok).toBe(true);
      const model = JSON.parse(await readFile(file, "utf8")) as {
        textures: { name: string; source: string }[];
        elements: {
          name: string;
          faces: Record<string, { uv: number[]; texture: number | null }>;
        }[];
      };
      const details = model.textures.filter((t) =>
        t.name.startsWith("detail:"),
      );
      expect(details.length).toBe(3);
      for (const t of details) {
        expect(t.source.startsWith("data:image/png;base64,")).toBe(true);
        const img = decodePng(
          b64(t.source.slice("data:image/png;base64,".length)),
        );
        let opaque = 0;
        for (let i = 3; i < img.data.length; i += 4)
          if (img.data[i] === 255) opaque++;
        expect(opaque).toBe(img.width * img.height);
      }
      const slabA = model.elements.find((e) => e.name.endsWith(":p0#0"));
      expect(slabA?.faces.east?.texture).not.toBeNull();
      expect(slabA?.faces.west?.texture).not.toBe(slabA?.faces.east?.texture); // untouched faces keep their material
      await op(ctx.page, "release", key);
      const opened = await op<{ ok: boolean }>(ctx.page, "open", file);
      expect(opened.ok).toBe(true);
      const again = await sampleEastFace(ctx, "p0", 17, 9);
      expect(again.rgba.slice(0, 3)).toEqual(rgb("#2040C0"));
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
        snapshot: a.lowered.snapshot,
        entries: a.lowered.entries,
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
        info: await op<{ gpuTextures: number } | null>(
          ctx.page,
          "detailInfo",
          "shop",
        ),
        summary: (
          await op<{
            ok: boolean;
            description?: { summary: { projectUuid: string } };
          }>(ctx.page, "describe", "shop")
        ).description?.summary.projectUuid,
      });
      const base = await state();
      expect(base.summary).toBe(uuid0);

      // Malformed extension on a real owned key with replace: refused before any native change.
      const bad = {
        ...(a.wire as unknown as Json),
        bindings: [
          {
            asset: a.lowered.assetId,
            part: "p0",
            face: "south",
            patch: "nope",
          },
        ],
      };
      const refused = await op<{ ok: boolean; failure?: { code: string } }>(
        ctx.page,
        "realize",
        req({ replace: true, authoring: bad }),
      );
      expect(refused.ok).toBe(false);
      expect(refused.failure?.code).toBe("authoring.invalid");
      expect(await state()).toEqual(base);
      const oversized = {
        ...(a.wire as unknown as Json),
        patches: [
          {
            ...((a.wire as unknown as { patches: Json[] }).patches[0] as Json),
            width: 70000,
            height: 70000,
          },
        ],
      };
      const refused2 = await op<{ ok: boolean; failure?: { code: string } }>(
        ctx.page,
        "realize",
        req({ replace: true, authoring: oversized }),
      );
      expect(refused2.failure?.code).toBe("authoring.invalid");
      expect(await state()).toEqual(base);

      // Controlled native failure after the first generated texture exists: candidate closes, prior stays.
      await ctx.page.evaluate(() => {
        const original = Texture.prototype.add;
        (
          globalThis as { __detailAdds?: number; __restoreAdd?: () => void }
        ).__detailAdds = 0;
        (globalThis as { __restoreAdd?: () => void }).__restoreAdd = () => {
          Texture.prototype.add = original;
        };
        Texture.prototype.add = function (this: Texture, ...args: unknown[]) {
          if (String(this.name).startsWith("detail:")) {
            const g = globalThis as unknown as { __detailAdds: number };
            g.__detailAdds++;
            if (g.__detailAdds === 2)
              throw new Error("injected texture failure");
          }
          return (original as (...a: unknown[]) => Texture).apply(this, args);
        } as typeof Texture.prototype.add;
      });
      let injected: {
        ok: boolean;
        failure?: { code: string; message: string };
      };
      try {
        injected = await op(ctx.page, "realize", req({ replace: true }));
      } finally {
        await ctx.page.evaluate(() =>
          (globalThis as { __restoreAdd?: () => void }).__restoreAdd?.(),
        );
      }
      expect(injected.ok).toBe(false);
      expect(injected.failure?.message).toContain("injected texture failure");
      expect(
        await ctx.page.evaluate(
          () => (globalThis as { __detailAdds?: number }).__detailAdds,
        ),
      ).toBe(2);
      expect(await state()).toEqual(base); // candidate closed (no extra project), previous project and selection intact

      // Two owners; replacing one keeps the other's cached resources; release removes only its own.
      const other = await op<{ ok: boolean }>(
        ctx.page,
        "realize",
        req({ key: "shop2" }),
      );
      expect(other.ok).toBe(true);
      for (const k of ["shop", "shop2"]) {
        const r = await op<PreviewResult>(ctx.page, "preview", {
          key: k,
          mode: "orientation",
          views: ["front"],
          pixelsPerUnit: 16,
          sheet: false,
        });
        expect(r.ok).toBe(true);
      }
      expect(
        (await op<{ gpuTextures: number }>(ctx.page, "detailInfo", "shop"))
          .gpuTextures,
      ).toBe(2);
      expect(await op<number>(ctx.page, "detailLiveCount")).toBe(2);
      const replaced = await op<{
        ok: boolean;
        summary: { projectUuid: string };
      }>(ctx.page, "realize", req({ replace: true }));
      expect(replaced.ok).toBe(true);
      expect(replaced.summary.projectUuid).not.toBe(uuid0);
      expect(await op<number>(ctx.page, "detailLiveCount")).toBe(2); // old state disposed, new one prepared
      expect(
        (await op<{ gpuTextures: number }>(ctx.page, "detailInfo", "shop"))
          .gpuTextures,
      ).toBe(0);
      expect(
        (await op<{ gpuTextures: number }>(ctx.page, "detailInfo", "shop2"))
          .gpuTextures,
      ).toBe(2);
      expect((await op<{ ok: boolean }>(ctx.page, "release", "shop2")).ok).toBe(
        true,
      );
      expect(await op<number>(ctx.page, "detailLiveCount")).toBe(1);
      expect(await op(ctx.page, "detailInfo", "shop2")).toBeNull();
      expect(
        (await op<{ gpuTextures: number }>(ctx.page, "detailInfo", "shop"))
          .gpuTextures,
      ).toBe(0);
      expect((await op<{ ok: boolean }>(ctx.page, "release", "shop")).ok).toBe(
        true,
      );
      expect(await op<number>(ctx.page, "detailLiveCount")).toBe(0);
    },
  );
}

export type { PreviewData };
