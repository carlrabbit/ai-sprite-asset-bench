/**
 * M0007 DISPOSABLE SPIKE group `surface-detail-spike`: compares three prescribed mechanisms for
 * evaluating ordered centimeter appearance cells on the front face of coarse native wall parts
 * (A: GLSL, B: transient cell texture, C: ordered EQUAL-depth passes) using the real owned host,
 * real `realize`/`produce`/`preview` operations and PNGs read back from disk.
 *
 * Failed candidate cases are recorded as evidence and never thrown, so one candidate cannot hide
 * another; only fixture/oracle/cleanup problems fail the group. Writes compact evidence to
 * experiments/surface-detail-spike/ (results.json, previews/*.png). See that directory's RESULTS.md.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PreviewResult, ProduceResult } from "../../src/plugin/operations";
import { cameraBasis } from "../../src/preview/camera";
import type { Manifest } from "../../src/preview/production";
import { decodePng, fromBase64 } from "../../tests/support/png";
import { type GroupContext, op, realizeOk } from "../context";
import { ROOT } from "../host";

type Mode = "off" | "A" | "B" | "C";
type Order = "AB" | "BA";
type V3 = [number, number, number];

// ---- fixture (planner seed, geometry exactly as prescribed) -----------------------------------------

export const WALL = `material concrete
    color #B0A090
material sign_blue
    color #2040C0
geometry left_wall
    size 2 3 1
    density 1
    fill concrete from 0 0 0 to 1 2 0
    remove from 1 1 0 to 1 1 0
geometry right_wall
    size 2 3 1
    density 1
    fill concrete from 0 0 0 to 1 2 0
geometry sign
    size 10 10 2
    density 10
    fill sign_blue from 0 0 0 to 9 9 1
rig_contract static_contract
    bone root parent none
rig static_rig
    contract static_contract
    bone root
        position 0 0 0
appearance combined_appearance
    rig static_rig
    layer body
        priority 0
        part left_wall
            geometry left_wall
            attach root
        part right_wall
            geometry right_wall
            attach root
            position 2 0 0
        part sign
            geometry sign
            attach root
            position 2.5 1 1.2
asset combined
    appearance combined_appearance
appearance split_appearance
    rig static_rig
    layer wall
        priority 0
        part left_wall
            geometry left_wall
            attach root
        part right_wall
            geometry right_wall
            attach root
            position 2 0 0
    layer sign
        priority 1
        part sign
            geometry sign
            attach root
            position 2.5 1 1.2
asset split
    appearance split_appearance
composition turned
    instance wall_turn
        asset combined
        position 5 0 3
        rotation 0 180 0
`;

const prod = (
  name: string,
  views: [string, number][],
  elevation: number,
  ppm: number,
  lit: boolean,
) => `production ${name}
    projection orthographic
    elevation ${elevation}
    views
${views.map(([n, a]) => `        ${n} ${a}`).join("\n")}
    pixels_per_unit ${ppm}
    fps 1
    depth_range -16 16
    channels
        color
        depth
${lit ? "    lighting_space world\n    ambient 0.25\n    light direction 0 0 1 intensity 0.5\n" : ""}`;

// ---- independent oracle (integer masks, analytic ray cast; never calls candidate code) ---------------

const maskA = (u: number, v: number) =>
  u >= 25 && u < 375 && v >= 75 && v < 225;
const maskB = (u: number, v: number) =>
  (u >= 50 && u < 350 && v >= 145 && v < 155) ||
  (u >= 20 && u < 380 && v === 240 + Math.floor((u - 20) / 10));
const BASE: V3 = [0xb0, 0xa0, 0x90];
const SIGN: V3 = [0x20, 0x40, 0xc0];
const OCHRE: V3 = [0xd0, 0xa0, 0x40];
const DARK: V3 = [0x60, 0x30, 0x20];

/** Detail color of a wall front cell (A then B in AB order; B then A in BA order); base if none. */
function cellColor(u: number, v: number, mode: Mode, order: Order): V3 {
  if (mode === "off" || u < 0 || u >= 400 || v < 0 || v >= 300) return BASE;
  let c = BASE;
  const seq: ("A" | "B")[] = order === "AB" ? ["A", "B"] : ["B", "A"];
  for (const e of seq) {
    if (e === "A" && maskA(u, v)) c = OCHRE;
    if (e === "B" && maskB(u, v)) c = DARK;
  }
  return c;
}

interface Box {
  lo: V3;
  hi: V3;
  kind: "wall" | "sign";
}
const BOXES: Box[] = [
  { lo: [0, 0, 0], hi: [1, 3, 1], kind: "wall" },
  { lo: [1, 0, 0], hi: [2, 1, 1], kind: "wall" },
  { lo: [1, 2, 0], hi: [2, 3, 1], kind: "wall" },
  { lo: [2, 0, 0], hi: [4, 3, 1], kind: "wall" },
  { lo: [2.5, 1, 1.2], hi: [3.5, 2, 1.4], kind: "sign" },
];

const toLin = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const toSrgb = (l: number) => {
  const c = Math.min(1, Math.max(0, l));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
};

interface OracleSpec {
  az: number;
  el: number;
  ppm: number;
  width: number;
  height: number;
  offset: readonly [number, number];
  mode: Mode;
  order: Order;
  /** Instance placement: translation and a 180-degree turn about Y (the fixture's `turned`). */
  place?: { t: V3; turn: boolean };
  lit: boolean;
  layers: "all" | "wall" | "sign";
}
interface Raster {
  rgba: Uint8Array;
  q: Int32Array; // -1 where uncovered
  hits: { wallFront: number };
}

/** Expected color/depth raster by analytic ray casting of the known boxes and the integer masks. */
function oracle(s: OracleSpec): Raster {
  const B = cameraBasis(s.az, s.el);
  const place = s.place ?? { t: [0, 0, 0] as V3, turn: false };
  const toLocalP = (p: V3): V3 =>
    place.turn
      ? [-(p[0] - place.t[0]), p[1] - place.t[1], -(p[2] - place.t[2])]
      : [p[0] - place.t[0], p[1] - place.t[1], p[2] - place.t[2]];
  const toLocalD = (d: V3): V3 => (place.turn ? [-d[0], d[1], -d[2]] : d);
  const toWorldD = toLocalD; // a 180-degree turn about Y is its own inverse
  const boxes = BOXES.filter((b) => s.layers === "all" || b.kind === s.layers);
  const inside = (p: V3) =>
    boxes.some((b) =>
      [0, 1, 2].every(
        (k) =>
          (p[k] as number) > (b.lo[k] as number) &&
          (p[k] as number) < (b.hi[k] as number),
      ),
    );
  const rgba = new Uint8Array(s.width * s.height * 4);
  const q = new Int32Array(s.width * s.height).fill(-1);
  let wallFront = 0;
  const D: V3 = toLocalD([-B.C[0], -B.C[1], -B.C[2]]);
  for (let j = 0; j < s.height; j++)
    for (let i = 0; i < s.width; i++) {
      const sx = (s.offset[0] + i + 0.5) / s.ppm;
      const sy = (s.offset[1] + j + 0.5) / s.ppm;
      const a = sx;
      const b = -sy;
      const wo: V3 = [
        a * B.R[0] + b * B.U[0] + 1000 * B.C[0],
        a * B.R[1] + b * B.U[1] + 1000 * B.C[1],
        a * B.R[2] + b * B.U[2] + 1000 * B.C[2],
      ];
      const o = toLocalP(wo);
      let best: {
        t: number;
        axis: number;
        sign: number;
        box: Box;
      } | null = null;
      for (const box of boxes) {
        let tmin = -Infinity;
        let tmax = Infinity;
        let axis = -1;
        let ok = true;
        for (let k = 0; k < 3; k++) {
          const d = D[k] as number;
          const lo = box.lo[k] as number;
          const hi = box.hi[k] as number;
          const ok_ = o[k] as number;
          if (Math.abs(d) < 1e-12) {
            if (ok_ <= lo || ok_ >= hi) ok = false;
            continue;
          }
          const t1 = (lo - ok_) / d;
          const t2 = (hi - ok_) / d;
          const tn = Math.min(t1, t2);
          const tf = Math.max(t1, t2);
          if (tn > tmin) {
            tmin = tn;
            axis = k;
          }
          tmax = Math.min(tmax, tf);
        }
        if (!ok || axis < 0 || !(tmin < tmax) || tmin <= 0) continue;
        const sign = -Math.sign(D[axis] as number);
        const p: V3 = [
          (o[0] as number) + tmin * (D[0] as number),
          (o[1] as number) + tmin * (D[1] as number),
          (o[2] as number) + tmin * (D[2] as number),
        ];
        const out: V3 = [p[0], p[1], p[2]];
        out[axis] = (out[axis] as number) + sign * 1e-6;
        if (inside(out)) continue; // an internal face of the union
        if (!best || tmin < best.t) best = { t: tmin, axis, sign, box };
      }
      if (!best) continue;
      const pl: V3 = [
        (o[0] as number) + best.t * (D[0] as number),
        (o[1] as number) + best.t * (D[1] as number),
        (o[2] as number) + best.t * (D[2] as number),
      ];
      let col: V3 = best.box.kind === "sign" ? SIGN : BASE;
      const front =
        best.box.kind === "wall" && best.axis === 2 && best.sign > 0;
      if (front) {
        wallFront++;
        col = cellColor(
          Math.floor(100 * pl[0]),
          Math.floor(100 * pl[1]),
          s.mode,
          s.order,
        );
      }
      if (s.lit) {
        const n: V3 = [0, 0, 0];
        n[best.axis] = best.sign;
        const nw = toWorldD(n);
        const f = 0.25 + 0.5 * Math.max(0, nw[2]);
        col = col.map((c) => Math.round(255 * toSrgb(toLin(c) * f))) as V3;
      }
      const k = j * s.width + i;
      rgba.set([col[0], col[1], col[2], 255], k * 4);
      // Physical depth along the camera axis from the world position of the hit.
      const pw = place.turn
        ? ([-pl[0] + place.t[0], pl[1] + place.t[1], -pl[2] + place.t[2]] as V3)
        : ([pl[0] + place.t[0], pl[1] + place.t[1], pl[2] + place.t[2]] as V3);
      const d = pw[0] * B.C[0] + pw[1] * B.C[1] + pw[2] * B.C[2];
      q[k] = Math.floor(((d + 16) / 32) * 65535 + 0.5);
    }
  return { rgba, q, hits: { wallFront } };
}

// ---- package reading -----------------------------------------------------------------------------------

interface Sprite {
  layerId: string;
  dir: number;
  width: number;
  height: number;
  offset: [number, number];
  color: Uint8Array | null;
  depth: Uint8Array | null;
  colorPath: string | null;
}
interface Pkg {
  dir: string;
  manifest: Manifest;
  sprites: Sprite[];
}
async function readPkg(dir: string): Promise<Pkg> {
  const manifest = JSON.parse(
    await readFile(join(dir, "manifest.json"), "utf8"),
  ) as Manifest;
  const sprites: Sprite[] = [];
  for (const s of manifest.sprites) {
    sprites.push({
      layerId: s.layerId,
      dir: s.directionIndex,
      width: s.width,
      height: s.height,
      offset: [s.offset[0], s.offset[1]],
      colorPath: s.colorPath ? join(dir, s.colorPath) : null,
      color: s.colorPath
        ? decodePng(new Uint8Array(await readFile(join(dir, s.colorPath)))).data
        : null,
      depth: s.depthPath
        ? decodePng(new Uint8Array(await readFile(join(dir, s.depthPath)))).data
        : null,
    });
  }
  return { dir, manifest, sprites };
}

// ---- comparisons ----------------------------------------------------------------------------------------

const eq = (a: Uint8Array | null, b: Uint8Array | null) =>
  a !== null &&
  b !== null &&
  a.length === b.length &&
  (() => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  })();

interface Mismatch {
  x: number;
  y: number;
  what: string;
  expected: string;
  actual: string;
}
interface Compare {
  pixels: number;
  mismatches: number;
  colorMismatches: number;
  alphaMismatches: number;
  depthMismatches: number;
  first: Mismatch[];
}
const hex = (a: ArrayLike<number>, o: number, n: number) =>
  Array.from({ length: n }, (_, i) =>
    (a[o + i] as number).toString(16).padStart(2, "0"),
  ).join("");

/** Compare an actual sprite with an oracle raster; tolerances in color bytes and depth units. */
function compareToOracle(
  s: Sprite,
  r: Raster,
  tolColor: number,
  tolQ: number,
): Compare {
  const out: Compare = {
    pixels: s.width * s.height,
    mismatches: 0,
    colorMismatches: 0,
    alphaMismatches: 0,
    depthMismatches: 0,
    first: [],
  };
  const note = (m: Mismatch) => {
    out.mismatches++;
    if (out.first.length < 4) out.first.push(m);
  };
  for (let y = 0; y < s.height; y++)
    for (let x = 0; x < s.width; x++) {
      const k = y * s.width + x;
      const ea = r.rgba[k * 4 + 3] as number;
      const aa = (s.color?.[k * 4 + 3] as number) ?? -1;
      if (ea !== aa) {
        out.alphaMismatches++;
        note({
          x,
          y,
          what: "alpha",
          expected: String(ea),
          actual: String(aa),
        });
        continue;
      }
      if (ea === 0) continue;
      let bad = false;
      for (let c = 0; c < 3; c++)
        if (
          Math.abs(
            (r.rgba[k * 4 + c] as number) -
              ((s.color?.[k * 4 + c] as number) ?? -999),
          ) > tolColor
        )
          bad = true;
      if (bad) {
        out.colorMismatches++;
        note({
          x,
          y,
          what: "color",
          expected: hex(r.rgba, k * 4, 3),
          actual: s.color ? hex(s.color, k * 4, 3) : "none",
        });
      }
      if (s.depth) {
        const q =
          ((s.depth[k * 4] as number) << 8) | (s.depth[k * 4 + 1] as number);
        if (
          Math.abs(q - (r.q[k] as number)) > tolQ ||
          s.depth[k * 4 + 2] !== 0
        ) {
          out.depthMismatches++;
          note({
            x,
            y,
            what: "depth",
            expected: String(r.q[k]),
            actual: String(q),
          });
        }
      }
    }
  return out;
}

interface Same {
  sizeAndOffset: boolean;
  alphaBytes: boolean;
  depthBytes: boolean;
  colorBytes: boolean;
}
function sameAs(a: Sprite, base: Sprite): Same {
  const alpha = (s: Sprite) => {
    if (!s.color) return null;
    const o = new Uint8Array(s.width * s.height);
    for (let i = 0; i < o.length; i++) o[i] = s.color[i * 4 + 3] as number;
    return o;
  };
  return {
    sizeAndOffset:
      a.width === base.width &&
      a.height === base.height &&
      a.offset[0] === base.offset[0] &&
      a.offset[1] === base.offset[1],
    alphaBytes: eq(alpha(a), alpha(base)),
    depthBytes: eq(a.depth, base.depth),
    colorBytes: eq(a.color, base.color),
  };
}

// ---- case runner ------------------------------------------------------------------------------------------

interface CallSummary {
  renderViews: number;
  cubes: number;
  targetCubes: number;
  colorPasses: number;
  overlayPasses: number;
  textureGenMs: number;
  textureUploadMs: number;
  submitMs: number;
  readbackMs: number;
  textureRawBytes: number;
  texturesBefore: number[];
  texturesPeak: number[];
  texturesAfter: number[];
  geometriesBeforeAfter: [number, number][];
  frameMaxErrM: number;
  programsAfter: number;
}
interface Run {
  label: string;
  mode: Mode;
  order: Order;
  target: string;
  profile: string;
  ok: boolean;
  error?: string;
  elapsedMs?: number; // product-reported production time
  wallMs?: number; // CDP round trip incl. transport
  pkg?: Pkg;
  calls?: CallSummary;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

function summarize(calls: any[]): CallSummary {
  const sum = (f: (c: any) => number) =>
    r3(calls.reduce((n, c) => n + f(c), 0));
  return {
    renderViews: calls.length,
    cubes: calls.reduce((n, c) => Math.max(n, c.cubes), 0),
    targetCubes: calls.reduce((n, c) => Math.max(n, c.targetCubes), 0),
    colorPasses: sum((c) => c.colorPasses),
    overlayPasses: sum((c) => c.overlayPasses),
    textureGenMs: sum((c) => c.textureGenMs),
    textureUploadMs: sum((c) => c.textureUploadMs),
    submitMs: sum((c) => c.submitMs),
    readbackMs: sum((c) => c.readbackMs),
    textureRawBytes: calls.reduce((n, c) => Math.max(n, c.textureRawBytes), 0),
    texturesBefore: calls.map((c) => c.info.texturesBefore),
    texturesPeak: calls.map((c) => c.info.texturesPeak),
    texturesAfter: calls.map((c) => c.info.texturesAfter),
    geometriesBeforeAfter: calls.map((c) => [
      c.info.geometriesBefore,
      c.info.geometriesAfter,
    ]),
    frameMaxErrM: calls.reduce((n, c) => Math.max(n, c.frameMaxErrM), 0),
    programsAfter: calls.reduce((n, c) => Math.max(n, c.info.programsAfter), 0),
  };
}

export async function surfaceDetailSpike(ctx: GroupContext): Promise<void> {
  const { page } = ctx;
  const outRoot = join(ctx.artifactDir, "m0007");
  const evidence = join(ROOT, "experiments", "surface-detail-spike");
  await mkdir(join(evidence, "previews"), { recursive: true });
  await mkdir(outRoot, { recursive: true });

  const profiles = [
    prod(
      "calibration",
      [
        ["front", 0],
        ["back", 180],
      ],
      0,
      100,
      false,
    ),
    prod("front16", [["front", 0]], 0, 16, false),
    prod("front32", [["front", 0]], 0, 32, false),
    prod("turned100", [["back", 180]], 0, 100, false),
    prod("lit32", [["oblique", 45]], 30, 32, true),
  ].join("");
  const snapshot = { "wall.voxel": WALL, "profiles.voxel": profiles };
  const entries = ["wall.voxel", "profiles.voxel"];

  const results: Record<string, unknown> = {};
  const runs: Run[] = [];
  const previews: { name: string; from: string | null }[] = [];

  await ctx.scenario("surface-detail-spike", "M0007 K1-K6", async () => {
    // ---- environment ---------------------------------------------------------------------------------
    results.environment = await page.evaluate(() => {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") as WebGL2RenderingContext | null;
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return {
        blockbench: (Blockbench as unknown as { version: string }).version,
        three: (globalThis as unknown as { THREE: { REVISION: string } }).THREE
          .REVISION,
        userAgent: navigator.userAgent,
        probeContext: gl ? "webgl2" : "none",
        gpu:
          gl && ext
            ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
            : null,
        maxTextureSize: gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : null,
        seamPresent: typeof (globalThis as any).__surfaceDetailSpike,
      };
    });

    // ---- realize the three targets (source -> native), once ----------------------------------------
    const real = async (kind: "asset" | "composition", id: string) => {
      const r = await realizeOk(page, {
        snapshot,
        entries,
        target: { kind, id },
      });
      return r.summary;
    };
    const combined = await real("asset", "wall.voxel#combined");
    const split = await real("asset", "wall.voxel#split");
    const turned = await real("composition", "wall.voxel#turned");
    const keys = {
      combined: combined.key,
      split: split.key,
      turned: turned.key,
    };
    results.fixture = {
      nativeCubes: {
        combined: combined.counts.cubes,
        split: split.counts.cubes,
        turned: turned.counts.cubes,
      },
    };
    // Native identity: left and right wall remain distinct native parts.
    const desc: any = await op(page, "describe", combined.key);
    const cubeNames: string[] = desc.description.identities
      .filter((i: any) => i.kind === "cube")
      .map((i: any) => i.name);
    (results.fixture as any).combinedCubeNames = cubeNames;
    (results.fixture as any).leftWallCubes = cubeNames.filter((n) =>
      n.includes("left_wall"),
    ).length;
    (results.fixture as any).rightWallCubes = cubeNames.filter((n) =>
      n.includes("right_wall"),
    ).length;
    (results.fixture as any).signCubes = cubeNames.filter((n) =>
      n.includes("sign"),
    ).length;

    let seq = 0;
    const run = async (
      label: string,
      targetName: keyof typeof keys,
      profile: string,
      mode: Mode,
      order: Order = "AB",
      overlayDepthFunc?: number,
    ): Promise<Run> => {
      const rec: Run = {
        label,
        mode,
        order,
        target: targetName,
        profile,
        ok: false,
      };
      const dir = join(outRoot, `${String(++seq).padStart(2, "0")}-${label}`);
      try {
        await page.evaluate(
          ([m, o]) => (globalThis as any).__surfaceDetailSpike.configure(m, o),
          [mode, order] as const,
        );
        if (overlayDepthFunc !== undefined)
          await page.evaluate((f) => {
            (globalThis as any).__surfaceDetailSpike.overlayDepthFunc = f;
          }, overlayDepthFunc);
        const t0 = performance.now();
        const r = await op<ProduceResult>(page, "produce", {
          key: keys[targetName],
          profile,
          outputDir: dir,
        });
        rec.wallMs = r3(performance.now() - t0);
        if (!r.ok) {
          rec.error = `${r.failure.phase} ${r.failure.code}: ${r.failure.message}`;
        } else {
          rec.ok = true;
          rec.elapsedMs = r.production.elapsedMs;
          rec.pkg = await readPkg(dir);
        }
      } catch (e) {
        rec.error = String((e as Error)?.message ?? e).slice(0, 500);
      } finally {
        const calls = await page
          .evaluate(() => {
            const s = (globalThis as any).__surfaceDetailSpike;
            const c = s.take();
            s.reset();
            return c;
          })
          .catch(() => []);
        rec.calls = summarize(calls);
      }
      runs.push(rec);
      return rec;
    };

    const sprite = (r: Run, layerSuffix: string, dir: number) =>
      r.pkg?.sprites.find(
        (s) => s.layerId.endsWith(layerSuffix) && s.dir === dir,
      );
    const q100 = (d: number) => Math.floor(((d + 16) / 32) * 65535 + 0.5);

    /** Oracle + baseline comparison of one candidate sprite. */
    const evaluate = (
      r: Run,
      base: Run | undefined,
      layerSuffix: string,
      dir: number,
      spec: Omit<OracleSpec, "width" | "height" | "offset" | "mode" | "order">,
      tolColor = 0,
      tolQ = 0,
    ) => {
      const sp = sprite(r, layerSuffix, dir);
      if (!sp?.color)
        return { present: false as const, error: r.error ?? "no sprite" };
      const o = oracle({
        ...spec,
        width: sp.width,
        height: sp.height,
        offset: sp.offset,
        mode: r.mode,
        order: r.order,
      });
      const oracleCmp = compareToOracle(sp, o, tolColor, tolQ);
      const b = base ? sprite(base, layerSuffix, dir) : undefined;
      return {
        present: true as const,
        size: [sp.width, sp.height],
        offset: sp.offset,
        vsOracle: oracleCmp,
        vsBaseline: b ? sameAs(sp, b) : null,
        colorPixelsDiffFromBaseline:
          b?.color && sp.color ? diffPixels(sp.color, b.color) : null,
      };
    };
    const diffPixels = (a: Uint8Array, b: Uint8Array) => {
      let n = 0;
      for (let i = 0; i < a.length; i += 4)
        if (
          a[i] !== b[i] ||
          a[i + 1] !== b[i + 1] ||
          a[i + 2] !== b[i + 2] ||
          a[i + 3] !== b[i + 3]
        )
          n++;
      return n;
    };

    // ---- K1: combined / calibration, off, A, B, C normal -------------------------------------------
    const k1: Record<string, Run> = {};
    for (const m of ["off", "A", "B", "C"] as Mode[])
      k1[m] = await run(`K1-${m}`, "combined", "calibration", m);
    const calSpec = {
      az: 0,
      el: 0,
      ppm: 100,
      lit: false,
      layers: "all" as const,
    };
    const k1res: Record<string, unknown> = {};
    for (const m of ["off", "A", "B", "C"] as Mode[]) {
      const r = k1[m] as Run;
      const front = evaluate(r, k1.off, "/body", 0, { ...calSpec, az: 0 });
      const back = sprite(r, "/body", 1);
      const baseBack = sprite(k1.off as Run, "/body", 1);
      k1res[m] = {
        ok: r.ok,
        error: r.error,
        elapsedMs: r.elapsedMs,
        wallMs: r.wallMs,
        front,
        backUnchanged:
          back && baseBack
            ? {
                color: eq(back.color, baseBack.color),
                depth: eq(back.depth, baseBack.depth),
                ...sameAs(back, baseBack),
              }
            : null,
        calls: r.calls,
      };
    }
    results.K1 = k1res;
    // Point table of the seed (compact explicit samples) for each mode.
    const table: [number, number, string][] = [
      [10, 10, "wall"],
      [60, 100, "wall"],
      [60, 150, "wall"],
      [150, 150, "hole"],
      [300, 150, "sign"],
      [225, 150, "wall"],
      [199, 257, "wall"],
      [200, 258, "wall"],
      [200, 257, "wall"],
    ];
    const pt = (r: Run, u: number, v: number) => {
      const s = sprite(r, "/body", 0);
      if (!s?.color || !s.depth) return null;
      const k = (299 - v) * s.width + u;
      const q =
        (s.depth[k * 4] as number) * 256 + (s.depth[k * 4 + 1] as number);
      return `${hex(s.color, k * 4, 4)}/q${q}`;
    };
    results.K1points = {
      cells: table.map(([u, v, w]) => ({
        u,
        v,
        what: w,
        off: pt(k1.off as Run, u, v),
        A: pt(k1.A as Run, u, v),
        B: pt(k1.B as Run, u, v),
        C: pt(k1.C as Run, u, v),
      })),
      expectedDepth: { wallQ: q100(1), signQ: q100(1.4) },
    };
    const keep = (name: string, r: Run, layer = "/body", dir = 0) => {
      const s = sprite(r, layer, dir);
      previews.push({ name, from: s?.colorPath ?? null });
    };
    keep("baseline-calibration-front.png", k1.off as Run);
    keep("A-calibration-front.png", k1.A as Run);
    keep("B-calibration-front.png", k1.B as Run);
    keep("C-calibration-front.png", k1.C as Run);

    // ---- K2: reversed order A, B, C ---------------------------------------------------------------
    const k2res: Record<string, unknown> = {};
    for (const m of ["A", "B", "C"] as Mode[]) {
      const r = await run(
        `K2-${m}-reversed`,
        "combined",
        "calibration",
        m,
        "BA",
      );
      const front = evaluate(r, k1.off, "/body", 0, calSpec);
      const normal = sprite(k1[m] as Run, "/body", 0);
      const rev = sprite(r, "/body", 0);
      const oAB = oracle({
        ...calSpec,
        width: 400,
        height: 300,
        offset: [0, -300],
        mode: m,
        order: "AB",
      });
      const oBA = oracle({
        ...calSpec,
        width: 400,
        height: 300,
        offset: [0, -300],
        mode: m,
        order: "BA",
      });
      let expectedChanged = 0;
      for (let i = 0; i < 400 * 300; i++)
        if (
          oAB.rgba[i * 4] !== oBA.rgba[i * 4] ||
          oAB.rgba[i * 4 + 1] !== oBA.rgba[i * 4 + 1] ||
          oAB.rgba[i * 4 + 2] !== oBA.rgba[i * 4 + 2]
        )
          expectedChanged++;
      k2res[m] = {
        ok: r.ok,
        error: r.error,
        elapsedMs: r.elapsedMs,
        front,
        reverseVsNormalChangedPixels:
          normal?.color && rev?.color
            ? diffPixels(normal.color, rev.color)
            : null,
        oracleExpectedOverlapPixels: expectedChanged,
        depthEqualsNormal: eq(normal?.depth ?? null, rev?.depth ?? null),
        calls: r.calls,
      };
    }
    results.K2 = k2res;

    // ---- oracle / discriminator negative controls ---------------------------------------------------
    const controls: Record<string, unknown> = {};
    {
      const mm = (r: Run, mode: Mode, order: Order) => {
        const sp = sprite(r, "/body", 0);
        if (!sp?.color) return null;
        const o = oracle({
          ...calSpec,
          width: sp.width,
          height: sp.height,
          offset: sp.offset,
          mode,
          order,
        });
        const c = compareToOracle(sp, o, 0, 0);
        return {
          mismatches: c.mismatches,
          color: c.colorMismatches,
          depth: c.depthMismatches,
        };
      };
      controls.baselineVsOracleWithEffects = mm(k1.off as Run, "A", "AB");
      for (const m of ["A", "B", "C"] as Mode[]) {
        controls[`${m}VsOracleWrongOrder`] = mm(k1[m] as Run, m, "BA");
        controls[`${m}VsOracleNoEffects`] = mm(k1[m] as Run, "off", "AB");
      }
      // Forbidden-by-design contrast: candidate C overlays with depth testing disabled (AlwaysDepth = 1).
      const bad = await run(
        "K1-C-control-AlwaysDepth",
        "combined",
        "calibration",
        "C",
        "AB",
        1,
      );
      controls.C_AlwaysDepth_vsOracle = bad.ok
        ? mm(bad, "C", "AB")
        : { error: bad.error };
      const sp = sprite(bad, "/body", 0);
      controls.C_AlwaysDepth_signPixelColor = sp?.color
        ? hex(sp.color, ((299 - 150) * sp.width + 300) * 4, 4)
        : null;
      // How many 1 cm crack cells an ideal pixel-center sampler can see at each resolution.
      const visible: Record<string, unknown> = {};
      for (const ppm of [100, 32, 16]) {
        let crackOnly = 0;
        const crackCols = new Set<number>();
        const W = 4 * ppm;
        const H = 3 * ppm;
        for (let j = 0; j < H; j++)
          for (let i = 0; i < W; i++) {
            const u = Math.floor((100 * (2 * i + 1)) / (2 * ppm));
            const v = Math.floor((100 * (2 * (H - j) - 1)) / (2 * ppm));
            const xm = (100 * (2 * i + 1)) / (2 * ppm);
            const ym = (100 * (2 * (H - j) - 1)) / (2 * ppm);
            const onSign = xm >= 250 && xm < 350 && ym >= 100 && ym < 200;
            const inHole = xm >= 100 && xm < 200 && ym >= 100 && ym < 200;
            const crack =
              u >= 20 && u < 380 && v === 240 + Math.floor((u - 20) / 10);
            if (crack && !onSign && !inHole) {
              crackOnly++;
              crackCols.add(u);
            }
          }
        visible[`${ppm}px/m`] = {
          pixelsHittingACrackCell: crackOnly,
          distinctCrackColumnsHit: crackCols.size,
          crackCellColumns: 360,
        };
      }
      controls.crackSamplingAtResolution = visible;
    }
    results.controls = controls;

    // ---- K3: turned / turned100 -------------------------------------------------------------------
    const k3: Record<string, Run> = {};
    for (const m of ["off", "A", "B", "C"] as Mode[])
      k3[m] = await run(`K3-${m}`, "turned", "turned100", m);
    const k3res: Record<string, unknown> = {};
    const turnSpec = {
      az: 180,
      el: 0,
      ppm: 100,
      lit: false,
      layers: "all" as const,
      place: { t: [5, 0, 3] as V3, turn: true },
    };
    for (const m of ["off", "A", "B", "C"] as Mode[]) {
      const r = k3[m] as Run;
      const ev = evaluate(r, k3.off, "/body", 0, turnSpec);
      // Image equals the unturned front calibration of the same mode (independent of depth).
      const unturned = sprite(k1[m] as Run, "/body", 0);
      const sp = sprite(r, "/body", 0);
      k3res[m] = {
        ok: r.ok,
        error: r.error,
        elapsedMs: r.elapsedMs,
        evaluate: ev,
        colorEqualsUnturnedFront:
          unturned?.color && sp?.color ? eq(unturned.color, sp.color) : null,
        expectedOffset: [-500, -300],
        expectedDepthQ: { wall: q100(-2), sign: q100(-1.6) },
        calls: r.calls,
      };
    }
    results.K3 = k3res;
    keep("A-turned100-back.png", k3.A as Run);

    // ---- K4: combined / lit32 -----------------------------------------------------------------------
    const k4: Record<string, Run> = {};
    for (const m of ["off", "A", "B", "C"] as Mode[])
      k4[m] = await run(`K4-${m}`, "combined", "lit32", m);
    const k4res: Record<string, unknown> = {};
    const litSpec = {
      az: 45,
      el: 30,
      ppm: 32,
      lit: true,
      layers: "all" as const,
    };
    for (const m of ["off", "A", "B", "C"] as Mode[]) {
      const r = k4[m] as Run;
      k4res[m] = {
        ok: r.ok,
        error: r.error,
        elapsedMs: r.elapsedMs,
        evaluate: evaluate(r, k4.off, "/body", 0, litSpec, 1, 1),
        calls: r.calls,
      };
    }
    results.K4 = k4res;
    keep("A-lit32-oblique.png", k4.A as Run);

    // ---- K5: combined / front16 and front32, off, A, B ---------------------------------------------
    const k5: Record<string, Record<string, Run>> = {
      front16: {},
      front32: {},
    };
    for (const p of ["front16", "front32"])
      for (const m of ["off", "A", "B"] as Mode[])
        (k5[p] as Record<string, Run>)[m] = await run(
          `K5-${p}-${m}`,
          "combined",
          p,
          m,
        );
    const k5res: Record<string, unknown> = {};
    for (const [p, ppm] of [
      ["front16", 16],
      ["front32", 32],
    ] as const)
      for (const m of ["off", "A", "B"] as Mode[]) {
        const r = (k5[p] as Record<string, Run>)[m] as Run;
        const spec = { az: 0, el: 0, ppm, lit: false, layers: "all" as const };
        const ev = evaluate(
          r,
          (k5[p] as Record<string, Run>).off,
          "/body",
          0,
          spec,
        );
        const sp = sprite(r, "/body", 0);
        let darkPx = 0;
        let ochrePx = 0;
        if (sp?.color)
          for (let i = 0; i < sp.width * sp.height; i++) {
            const h = hex(sp.color, i * 4, 3);
            if (h === "603020") darkPx++;
            if (h === "d0a040") ochrePx++;
          }
        // Oracle-side counts at this resolution (what an ideal pixel-center sampler would show).
        const o = oracle({
          ...spec,
          width: 4 * ppm,
          height: 3 * ppm,
          offset: [0, -3 * ppm],
          mode: "A",
          order: "AB",
        });
        let oDark = 0;
        for (let i = 0; i < 4 * ppm * 3 * ppm; i++)
          if (hex(o.rgba, i * 4, 3) === "603020") oDark++;
        k5res[`${p}-${m}`] = {
          ok: r.ok,
          error: r.error,
          elapsedMs: r.elapsedMs,
          evaluate: ev,
          darkPixels: darkPx,
          ochrePixels: ochrePx,
          oracleDarkPixelsAtThisResolution: m === "off" ? 0 : oDark,
          crackCellsAt1cm: 360,
          calls: r.calls,
        };
      }
    results.K5 = k5res;
    keep("A-front16.png", (k5.front16 as Record<string, Run>).A as Run);
    keep("B-front16.png", (k5.front16 as Record<string, Run>).B as Run);

    // ---- K6: split / front32, off, A, B, C ---------------------------------------------------------
    const k6: Record<string, Run> = {};
    for (const m of ["off", "A", "B", "C"] as Mode[])
      k6[m] = await run(`K6-${m}`, "split", "front32", m);
    const k6res: Record<string, unknown> = {};
    const spec32 = { az: 0, el: 0, ppm: 32, lit: false };
    for (const m of ["off", "A", "B", "C"] as Mode[]) {
      const r = k6[m] as Run;
      const wall = evaluate(r, k6.off, "/wall", 0, {
        ...spec32,
        layers: "wall",
      });
      const sign = evaluate(r, k6.off, "/sign", 0, {
        ...spec32,
        layers: "sign",
      });
      // Test-only recomposition by decoded depth (higher q wins) at every global pixel of the view.
      let recomposed: unknown = null;
      const w = sprite(r, "/wall", 0);
      const s = sprite(r, "/sign", 0);
      if (w?.color && w.depth && s?.color && s.depth) {
        const W = w.width;
        const H = w.height;
        const img = new Uint8Array(W * H * 4);
        const qs = new Int32Array(W * H).fill(-1);
        for (const sp of [w, s])
          for (let y = 0; y < sp.height; y++)
            for (let x = 0; x < sp.width; x++) {
              const k = y * sp.width + x;
              if (sp.color?.[k * 4 + 3] !== 255 || !sp.depth) continue;
              const gx = sp.offset[0] + x - w.offset[0];
              const gy = sp.offset[1] + y - w.offset[1];
              if (gx < 0 || gy < 0 || gx >= W || gy >= H) continue;
              const q =
                (sp.depth[k * 4] as number) * 256 +
                (sp.depth[k * 4 + 1] as number);
              const g = gy * W + gx;
              if (q > (qs[g] as number)) {
                qs[g] = q;
                img.set(sp.color.subarray(k * 4, k * 4 + 4), g * 4);
              }
            }
        const o = oracle({
          ...spec32,
          layers: "all",
          width: W,
          height: H,
          offset: w.offset,
          mode: m,
          order: "AB",
        });
        let bad = 0;
        for (let i = 0; i < W * H * 4; i++) if (img[i] !== o.rgba[i]) bad++;
        const comb = sprite(
          (k5.front32 as Record<string, Run>)[m] ??
            ((k5.front32 as Record<string, Run>).off as Run),
          "/body",
          0,
        );
        recomposed = {
          vsOracleByteMismatches: bad,
          vsCombinedSameMode: comb?.color
            ? m === "C"
              ? "n/a (no combined C at 32)"
              : diffPixels(img, comb.color)
            : null,
        };
      }
      k6res[m] = {
        ok: r.ok,
        error: r.error,
        elapsedMs: r.elapsedMs,
        layers: r.pkg?.manifest.layers,
        spriteGeometry: r.pkg?.sprites.map((x) => ({
          layer: x.layerId,
          size: [x.width, x.height],
          offset: x.offset,
        })),
        wall,
        sign,
        recomposed,
        calls: r.calls,
      };
    }
    results.K6 = k6res;
    results.K6manifestKeys = k6.off?.pkg
      ? {
          layers: k6.off.pkg.manifest.layers,
          expectedWallSprite: { size: [128, 96], offset: [0, -96] },
          expectedSignSprite: { size: [32, 32], offset: [80, -64] },
        }
      : null;
    keep("A-split-wall-front32.png", k6.A as Run, "/wall", 0);

    // ---- preview smoke: combined front32 with the first viable candidate ------------------------------
    const viable = (["A", "B", "C"] as Mode[]).find((m) => {
      const e: any = (k1res[m] as any)?.front;
      return e?.present && e.vsOracle.mismatches === 0;
    });
    results.previewSmoke = { viableCandidate: viable ?? null } as unknown;
    try {
      const mode: Mode = viable ?? "off";
      await page.evaluate(
        (m) => (globalThis as any).__surfaceDetailSpike.configure(m, "AB"),
        mode,
      );
      const pv = await op<PreviewResult>(page, "preview", {
        key: keys.combined,
        mode: "profile",
        profile: "front32",
        sheet: false,
      });
      await page.evaluate(() =>
        (globalThis as any).__surfaceDetailSpike.reset(),
      );
      if (pv.ok) {
        const v = pv.preview.views[0];
        const dec = decodePng(fromBase64(v?.png as string));
        const prodSprite = sprite(
          (k5.front32 as Record<string, Run>)[mode] as Run,
          "/body",
          0,
        );
        (results.previewSmoke as any).result = {
          mode,
          size: [dec.width, dec.height],
          offset: v?.offset,
          equalsProductionColorSameMode: prodSprite?.color
            ? eq(new Uint8Array(dec.data), prodSprite.color) &&
              dec.width === prodSprite.width
            : null,
        };
      } else (results.previewSmoke as any).error = pv.failure.message;
    } catch (e) {
      (results.previewSmoke as any).error = String((e as Error).message);
    }

    // ---- native face / texture feasibility probe (actual API calls; not viewport visual parity) --------
    try {
      const probeSummary = (
        await realizeOk(page, {
          snapshot,
          entries,
          target: { kind: "asset", id: "wall.voxel#combined" },
          key: "m0007-native-probe",
        })
      ).summary;
      const probe = await page.evaluate(
        async ([uuid]) => {
          const out: Record<string, unknown> = { source: "actual API probe" };
          const proj = ModelProject.all.find((p) => p.uuid === uuid);
          if (!proj) return { error: "project not found" };
          proj.select();
          const bytes = (
            globalThis as any
          ).__surfaceDetailSpike.cellTextureBytes("AB") as Uint8Array;
          const cv = document.createElement("canvas");
          cv.width = 400;
          cv.height = 300;
          // Texture row 0 must be the TOP of the image: flip V (cell v=299 is the top row).
          const img = new ImageData(400, 300);
          for (let v = 0; v < 300; v++)
            img.data.set(
              bytes.subarray(v * 1600, (v + 1) * 1600),
              (299 - v) * 1600,
            );
          (cv.getContext("2d") as CanvasRenderingContext2D).putImageData(
            img,
            0,
            0,
          );
          const before = Texture.all.length;
          const cubes = Cube.all.filter((c: any) =>
            c.name.includes("right_wall"),
          );
          out.rightWallCubes = cubes.length;
          const cube: any = cubes[0];
          const prevFace = {
            texture: cube.faces.south.texture,
            uv: [...cube.faces.south.uv],
          };
          const tex: any = new Texture({
            name: "m0007_cell_probe",
          }).fromDataURL(cv.toDataURL("image/png"));
          const t0 = performance.now();
          while (
            !(tex.width > 0 && tex.img?.complete) &&
            performance.now() - t0 < 3000
          )
            await new Promise((r) => setTimeout(r, 5));
          out.textureLoaded = { width: tex.width, height: tex.height };
          tex.add(false);
          const face = cube.faces.south;
          const pw: number = (globalThis as any).Project.texture_width;
          const ph: number = (globalThis as any).Project.texture_height;
          out.projectUvSpace = {
            width: pw,
            height: ph,
            boxUv: (globalThis as any).Project.box_uv,
          };
          face.texture = tex.uuid;
          // Right wall front spans X in [2,4) of the 4 m region: the right half of the cell texture.
          face.uv = [0.5 * pw, 0, pw, ph];
          out.afterAssign = {
            faceTextureIsProbe: face.texture === tex.uuid,
            getTextureMatches: face.getTexture?.()?.uuid === tex.uuid,
            textureImageSize: [tex.width, tex.height],
            uv: [...face.uv],
            otherFacesUnchanged: Object.entries(cube.faces)
              .filter(([k]) => k !== "south")
              .every(([, f]: any) => f.texture !== tex.uuid),
            texturesAdded: Texture.all.length - before,
            // The native texture is global to the project: one texture spans a whole face's UV, not a
            // shared wall region; one right-wall cuboid covers only part of the wall's front.
            cubeFromTo: [cube.from, cube.to],
          };
          // restore & dispose the probe resources
          face.texture = prevFace.texture;
          face.uv = prevFace.uv;
          tex.remove?.(true);
          out.cleanup = {
            texturesAfter: Texture.all.length,
            restored: face.texture === prevFace.texture,
          };
          return out;
        },
        [probeSummary.projectUuid] as const,
      );
      results.nativeProbe = probe;
    } catch (e) {
      results.nativeProbe = { error: String((e as Error).message ?? e) };
    }
  });

  // ---- retained evidence ------------------------------------------------------------------------------
  const flat = runs.map((r) => ({
    label: r.label,
    target: r.target,
    profile: r.profile,
    mode: r.mode,
    order: r.order,
    ok: r.ok,
    error: r.error,
    productionElapsedMs: r.elapsedMs,
    cdpWallMs: r.wallMs,
    counts: r.calls && {
      renderViews: r.calls.renderViews,
      colorPasses: r.calls.colorPasses,
      overlayPasses: r.calls.overlayPasses,
      cubes: r.calls.cubes,
      targetCubes: r.calls.targetCubes,
      submitMs: r.calls.submitMs,
      readbackMs: r.calls.readbackMs,
      textureGenMs: r.calls.textureGenMs,
      textureUploadMs: r.calls.textureUploadMs,
      textureRawBytes: r.calls.textureRawBytes,
      texturesBeforeAfter: [
        Math.min(
          ...(r.calls.texturesBefore.length ? r.calls.texturesBefore : [0]),
        ),
        Math.max(
          ...(r.calls.texturesAfter.length ? r.calls.texturesAfter : [0]),
        ),
      ],
      frameMaxErrM: r.calls.frameMaxErrM,
    },
  }));
  results.runs = flat;
  results.produceInvocations = runs.length;
  await writeFile(
    join(evidence, "results.json"),
    `${JSON.stringify(results, null, 1)}\n`,
  );
  for (const p of previews)
    if (p.from) await copyFile(p.from, join(evidence, "previews", p.name));
}
