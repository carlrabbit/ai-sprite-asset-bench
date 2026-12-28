// Native comparison of M0028-A3: real and lab content, colour and depth packages, the repository's
// composition rule unchanged ('depth') and the experimental class priority ('class').
//
//   bun productions/raster_lab/conservative/real.ts --lab <A2 productions> --captured <dir>
//     --timings <timings.json of a capture> --out <new dir>
//
// Metrics of textured content are RGB and depth metrics, not surface identity. Every composite is
// compared with the native production render of the combined model (`ordinary`) and, for
// conservative variants, also with the conservative capture of the combined model (`own`).

import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  cameraBasis,
  dot,
  project,
  type Vec3,
} from "../../../src/preview/camera";
import type { Rgba } from "../../../src/preview/sheet";
import { enlarge, loadPackage, sheet } from "../../landscape/compose";
import { readPng, writePng } from "../../landscape/png";
import { CANDIDATES, type Candidate } from "../lattice";
import { PLAN, REFERENCES, type Reference } from "../plan";
import { SCENES } from "../scenes";
import { boxTriangles, rasterize } from "./semantics";

const NONE = -1;

interface Variant {
  readonly key: string;
  readonly profile: string;
  /** Directory of the parts' packages: 'lab' is the native production output. */
  readonly source: "lab" | "cp" | "near" | "shift";
  readonly compose: "depth" | "class";
}

const v = (
  profile: string,
  source: Variant["source"],
  compose: "depth" | "class" = "depth",
): Variant => ({
  key: `${profile}-${source === "lab" ? "ordinary" : source}${compose === "class" ? "-class" : ""}`,
  profile,
  source,
  compose,
});

const VARIANTS: readonly Variant[] = [
  v("base", "lab"),
  v("tf50", "lab"),
  v("hv05", "lab"),
  v("hv05", "shift"),
  v("base", "cp"),
  v("base", "near"),
  v("base", "cp", "class"),
  v("tf50", "cp"),
  v("tf50", "cp", "class"),
  v("hv05", "cp"),
  v("hv05", "cp", "class"),
];

const rgbAt = (data: ArrayLike<number>, i: number) =>
  ((data[i] as number) << 16) |
  ((data[i + 1] as number) << 8) |
  (data[i + 2] as number);

const candidate = (key: string): Candidate => {
  const c = CANDIDATES.find((x) => x.key === key);
  if (!c) throw new Error(key);
  return c;
};

interface Sprite {
  readonly color: Rgba;
  readonly depth: Rgba;
  readonly offset: readonly [number, number];
  readonly min: number;
  readonly max: number;
  readonly boundary: Rgba | null;
}

const boundaries = new Map<string, Rgba>();
function load(root: string, asset: string, classed: boolean): Sprite {
  const sprite = loadPackage(root, asset);
  if (!classed) return { ...sprite, boundary: null };
  const file = join(root, asset, "boundary.png");
  let boundary = boundaries.get(file);
  if (!boundary) {
    boundary = readPng(file);
    boundaries.set(file, boundary);
  }
  return { ...sprite, boundary };
}

interface Placed {
  readonly sprite: Sprite;
  readonly left: number;
  readonly top: number;
  readonly lift: number;
}

function place(c: Candidate, sprite: Sprite, at: Vec3): Placed {
  const basis = cameraBasis(315, c.elevation);
  const p = project(at, [0, 0, 0], basis, c.pixelsPerUnit);
  return {
    sprite,
    left: Math.round(p.x) + sprite.offset[0],
    top: Math.round(p.y) + sprite.offset[1],
    lift: dot(at, basis.C),
  };
}

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function frameOf(placed: readonly Placed[]): Frame {
  const x = Math.min(...placed.map((p) => p.left)) - 2;
  const y = Math.min(...placed.map((p) => p.top)) - 2;
  return {
    x,
    y,
    width:
      Math.max(...placed.map((p) => p.left + p.sprite.color.width)) + 2 - x,
    height:
      Math.max(...placed.map((p) => p.top + p.sprite.color.height)) + 2 - y,
  };
}

interface Image {
  readonly colour: Int32Array;
  readonly depth: Float64Array;
  readonly offered: (number[] | undefined)[];
}

function draw(
  placed: readonly Placed[],
  frame: Frame,
  classed: boolean,
): Image {
  const size = frame.width * frame.height;
  const colour = new Int32Array(size).fill(NONE);
  const depth = new Float64Array(size).fill(-Infinity);
  const boundary = new Uint8Array(size);
  const offered: (number[] | undefined)[] = new Array(size);
  for (const { sprite, left, top, lift } of placed) {
    const { color, depth: z, min, max } = sprite;
    for (let y = 0; y < color.height; y++)
      for (let x = 0; x < color.width; x++) {
        const i = (y * color.width + x) * 4;
        if (!color.data[i + 3]) continue;
        const to = (top - frame.y + y) * frame.width + (left - frame.x + x);
        const q = (z.data[i] as number) * 256 + (z.data[i + 1] as number);
        const d = min + (q * (max - min)) / 65535 + lift;
        const rgb = rgbAt(color.data, i);
        let list = offered[to];
        if (!list) {
          list = [];
          offered[to] = list;
        }
        list.push(rgb);
        const b = classed && sprite.boundary?.data[i] ? 1 : 0;
        if (classed && colour[to] !== NONE && b !== boundary[to]) {
          if (b) continue;
        } else if (d <= (depth[to] as number)) continue;
        depth[to] = d;
        colour[to] = rgb;
        boundary[to] = b;
      }
  }
  return { colour, depth, offered };
}

export interface Counts {
  covered: number;
  hole: number;
  excess: number;
  differing: number;
  /** Different colour although some sprite offered the reference colour there. */
  selection: number;
  gross: number;
  depth1cm: number;
  depth10cm: number;
}

function near(colour: Int32Array, width: number, at: number, rgb: number) {
  const [x0, y0] = [at % width, Math.floor(at / width)];
  for (let y = y0 - 1; y <= y0 + 1; y++)
    for (let x = x0 - 1; x <= x0 + 1; x++) {
      const inside = x >= 0 && x < width && y >= 0 && y * width < colour.length;
      if (inside && colour[y * width + x] === rgb) return true;
    }
  return false;
}

function compare(reference: Image, composite: Image, width: number) {
  const t: Counts = {
    covered: 0,
    hole: 0,
    excess: 0,
    differing: 0,
    selection: 0,
    gross: 0,
    depth1cm: 0,
    depth10cm: 0,
  };
  const marks: (readonly [number, number])[] = [];
  for (let i = 0; i < reference.colour.length; i++) {
    const want = reference.colour[i] as number;
    const got = composite.colour[i] as number;
    if (want !== NONE) t.covered++;
    if (want !== NONE && got !== NONE) {
      const e = Math.abs(
        (reference.depth[i] as number) - (composite.depth[i] as number),
      );
      if (e > 0.01) t.depth1cm++;
      if (e > 0.1) {
        t.depth10cm++;
        if (want === got) marks.push([i, 0xff8000]);
      }
    }
    if (want === got) continue;
    t.differing++;
    let mark = 0x00ffff;
    if (got === NONE) {
      t.hole++;
      mark = 0xff00ff;
    } else if (want === NONE) {
      t.excess++;
      mark = 0xffffff;
    } else if (composite.offered[i]?.includes(want)) {
      t.selection++;
      mark = 0xffe600;
    }
    if (
      !near(composite.colour, width, i, want) ||
      !near(reference.colour, width, i, got)
    )
      t.gross++;
    marks.push([i, mark]);
  }
  return { counts: t, marks };
}

const BACKDROP = 0x1e242c;
function rgba(colour: Int32Array, width: number, height: number): Rgba {
  const data = new Uint8Array(width * height * 4);
  colour.forEach((c, i) => {
    const value = c === NONE ? BACKDROP : c;
    data.set([value >> 16, (value >> 8) & 255, value & 255, 255], i * 4);
  });
  return { width, height, data };
}

function crop(image: Rgba, x: number, y: number, w: number, h: number): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    data.set(
      image.data.subarray(
        ((y + j) * image.width + x) * 4,
        ((y + j) * image.width + x + w) * 4,
      ),
      j * w * 4,
    );
  return { width: w, height: h, data };
}

/** The window of the given size holding most marks of the chosen kinds. */
function busiest(
  marks: readonly (readonly [number, number])[],
  frame: Frame,
  w: number,
  h: number,
): [number, number] {
  let best: [number, number] = [0, 0];
  let most = -1;
  for (let y = 0; y + h <= frame.height; y += h >> 1)
    for (let x = 0; x + w <= frame.width; x += w >> 1) {
      let n = 0;
      for (const [i] of marks) {
        const px = i % frame.width;
        const py = Math.floor(i / frame.width);
        if (px >= x && px < x + w && py >= y && py < y + h) n++;
      }
      if (n > most) {
        most = n;
        best = [x, y];
      }
    }
  return best;
}

// ---- main ---------------------------------------------------------------------------------------

if (import.meta.main) {
  const arg = (name: string): string => {
    const i = process.argv.indexOf(`--${name}`);
    const value = i < 0 ? undefined : process.argv[i + 1];
    if (!value) throw new Error(`--${name} is required`);
    return value;
  };
  const lab = arg("lab");
  const captured = arg("captured");
  const out = arg("out");
  mkdirSync(out, { recursive: true });
  const dirOf = (variant: Variant, source = variant.source) =>
    source === "lab"
      ? join(lab, variant.profile)
      : source === "shift"
        ? join(captured, "hv05-shift")
        : join(captured, `${variant.profile}-${source}`);

  // 1. The experimental renderer against production: point sampling must reproduce the packages.
  const assets = new Set<string>();
  for (const scene of PLAN) for (const p of scene.parts) assets.add(p.asset);
  const validation: Record<string, unknown>[] = [];
  for (const profile of ["base", "tf50", "hv05"]) {
    const total = {
      profile,
      assets: 0,
      sizeMismatch: 0,
      pixels: 0,
      coverage: 0,
      colour: 0,
      depth: 0,
    };
    for (const asset of assets) {
      const a = load(join(lab, profile), asset, false);
      const b = load(join(captured, `${profile}-centre`), asset, false);
      total.assets++;
      if (
        a.color.width !== b.color.width ||
        a.color.height !== b.color.height ||
        a.offset[0] !== b.offset[0] ||
        a.offset[1] !== b.offset[1]
      ) {
        total.sizeMismatch++;
        continue;
      }
      for (let i = 0; i < a.color.data.length; i += 4) {
        const [ia, ib] = [a.color.data[i + 3], b.color.data[i + 3]];
        if (!ia && !ib) continue;
        total.pixels++;
        if (!ia !== !ib) total.coverage++;
        else {
          if (rgbAt(a.color.data, i) !== rgbAt(b.color.data, i)) total.colour++;
          const q = (s: Sprite) =>
            (s.depth.data[i] as number) * 256 + (s.depth.data[i + 1] as number);
          if (Math.abs(q(a) - q(b)) > 2) total.depth++;
        }
      }
    }
    validation.push(total);
  }

  // 2. The CPU reference against the native conservative captures (flat analytic parts).
  const agreement: Record<string, unknown>[] = [];
  for (const variant of [
    "base-cp",
    "base-near",
    "hv05-cp",
    "tf50-cp",
    "base-yaw-cp",
  ]) {
    const [profile] = variant.split("-") as [string];
    const c = candidate(profile);
    const mode = variant.endsWith("near") ? "near" : "cp";
    const yaw = variant.includes("yaw") ? 17 : 0;
    const total = {
      variant,
      parts: 0,
      pixels: 0,
      onlyCpu: 0,
      onlyNative: 0,
      depth: 0,
      boundary: 0,
    };
    for (const [scene, parts] of Object.entries(SCENES))
      for (const [n, part] of parts.entries()) {
        if (yaw && scene !== "raised") continue;
        const root = join(captured, variant);
        const s = load(root, `part_${scene}_${n}`, true);
        const cpu = rasterize(
          part.boxes.flatMap((b, k) =>
            boxTriangles(
              {
                min: b.minCm.map((x) => x / 100) as unknown as Vec3,
                size: b.sizeCm.map((x) => x / 100) as unknown as Vec3,
                yaw,
              },
              k,
            ),
          ),
          c,
          mode,
        );
        total.parts++;
        for (let y = -2; y < s.color.height + 2; y++)
          for (let x = -2; x < s.color.width + 2; x++) {
            const inNative =
              x >= 0 && y >= 0 && x < s.color.width && y < s.color.height;
            const i = (y * s.color.width + x) * 4;
            const native = inNative && s.color.data[i + 3] !== 0;
            const cx = x + s.offset[0] - cpu.x;
            const cy = y + s.offset[1] - cpu.y;
            const k = cy * cpu.width + cx;
            const own =
              cx >= 0 &&
              cy >= 0 &&
              cx < cpu.width &&
              cy < cpu.height &&
              cpu.id[k] !== -1;
            if (native && own) {
              total.pixels++;
              const q =
                (s.depth.data[i] as number) * 256 +
                (s.depth.data[i + 1] as number);
              const d = s.min + (q * (s.max - s.min)) / 65535;
              if (Math.abs(d - (cpu.depth[k] as number)) > 0.005) total.depth++;
              if (!!s.boundary?.data[i] !== !!cpu.boundary[k]) total.boundary++;
            } else if (native) total.onlyNative++;
            else if (own) total.onlyCpu++;
          }
      }
    agreement.push(total);
  }

  // 3. Composites of every scene against combined references.
  const results: Record<string, unknown>[] = [];
  const crops = new Map<string, { label: string; image: Rgba }[]>();
  const native = new Map<string, { label: string; image: Rgba }[]>();
  const windows = new Map<string, [number, number]>();
  for (const ref of REFERENCES as readonly Reference[]) {
    const profile = ref.profile.key;
    if (!["base", "tf50", "hv05"].includes(profile)) continue;
    const c = candidate(profile);
    for (const variant of VARIANTS) {
      if (variant.profile !== profile) continue;
      const classed = variant.compose === "class";
      const origin: Vec3 = [0, 0, 0];
      const combined = (source: Variant["source"]) =>
        place(
          c,
          load(dirOf(variant, source), ref.asset, classed && source !== "lab"),
          origin,
        );
      const items = ref.parts.map((p) =>
        place(c, load(dirOf(variant), p.asset, classed), p.at),
      );
      const ordinaryRef = combined(
        variant.source === "shift" ? "shift" : "lab",
      );
      const conservative =
        variant.source === "cp" || variant.source === "near"
          ? combined(variant.source)
          : null;
      const frame = frameOf([
        ...items,
        ordinaryRef,
        ...(conservative ? [conservative] : []),
      ]);
      const composite = draw(items, frame, classed);
      const truth = draw([ordinaryRef], frame, false);
      const ordinary = compare(truth, composite, frame.width);
      results.push({
        scene: ref.scene.key,
        variant: variant.key,
        phase: ref.variant,
        ordinary: ordinary.counts,
        ...(conservative
          ? {
              own: compare(
                draw([conservative], frame, false),
                composite,
                frame.width,
              ).counts,
            }
          : {}),
      });
      if (ref.variant !== "p0") continue;
      // Images: the same world window for every variant of one profile.
      const scene = ref.scene.key;
      const image = rgba(composite.colour, frame.width, frame.height);
      const [w, h] = [96, 72];
      const windowKey = `${scene}|${profile}`;
      let at = windows.get(windowKey);
      if (!at) {
        const [x, y] = busiest(ordinary.marks, frame, w, h);
        at = [x + frame.x, y + frame.y];
        windows.set(windowKey, at);
      }
      const clamp = (value: number, max: number) =>
        Math.max(0, Math.min(max, value));
      const x = clamp(at[0] - frame.x, frame.width - w);
      const y = clamp(at[1] - frame.y, frame.height - h);
      const marked = new Int32Array(composite.colour);
      for (const [i, m] of ordinary.marks) marked[i] = m;
      const list = crops.get(scene) ?? [];
      crops.set(scene, list);
      for (const [kind, colour] of [
        ["reference", truth.colour],
        ["composite", composite.colour],
        ["marked", marked],
      ] as const)
        list.push({
          label: `${variant.key} ${kind}`,
          image: enlarge(
            crop(rgba(colour, frame.width, frame.height), x, y, w, h),
            5,
          ),
        });
      if (["cliffs", "hii", "objects"].includes(scene)) {
        const all = native.get(scene) ?? [];
        native.set(scene, all);
        all.push({ label: `${scene} ${variant.key}`, image });
      }
    }
  }

  // 4. Cost: sprites and bytes of the packages the Hii composition uses, capture times.
  const hii = PLAN.find((s) => s.key === "hii");
  if (!hii) throw new Error("no hii scene");
  const used = [...new Set(hii.parts.map((p) => p.asset))];
  const timings = JSON.parse(readFileSync(arg("timings"), "utf8")) as {
    totalMs: number;
    assets: number;
    timings: {
      asset: string;
      variant: string;
      milliseconds: number;
      heap: number | null;
    }[];
  };
  const cost = [
    ["base-ordinary", join(lab, "base"), null],
    ["tf50-ordinary", join(lab, "tf50"), null],
    ["hv05-ordinary", join(lab, "hv05"), null],
    ["base-centre(lab renderer)", join(captured, "base-centre"), "base-centre"],
    ["base-cp", join(captured, "base-cp"), "base-cp"],
    ["base-near", join(captured, "base-near"), "base-near"],
    ["tf50-cp", join(captured, "tf50-cp"), "tf50-cp"],
    ["hv05-cp", join(captured, "hv05-cp"), "hv05-cp"],
  ].map(([key, root, timed]) => {
    let covered = 0;
    let boundaryPixels = 0;
    let bytes = 0;
    let classBytes = 0;
    for (const asset of used) {
      const sprite = loadPackage(root as string, asset);
      for (let i = 3; i < sprite.color.data.length; i += 4)
        if (sprite.color.data[i]) covered++;
      const m = sprite.manifest.sprites[0];
      if (!m) throw new Error(asset);
      for (const file of [m.colorPath, m.depthPath])
        bytes += statSync(join(root as string, asset, file)).size;
      if (timed) {
        classBytes += statSync(
          join(root as string, asset, "boundary.png"),
        ).size;
        const b = load(root as string, asset, true).boundary as Rgba;
        for (let i = 0; i < b.data.length; i += 4)
          if (b.data[i] && b.data[i + 3]) boundaryPixels++;
      }
    }
    const ms = timings.timings
      .filter((t) => t.variant === timed)
      .map((t) => t.milliseconds)
      .sort((a, b) => a - b);
    return {
      key,
      assets: used.length,
      covered,
      boundaryPixels,
      imageBytes: bytes,
      boundaryBytes: classBytes,
      captureMsMedian: ms.length ? ms[ms.length >> 1] : null,
      captureMsTotal: ms.length ? ms.reduce((a, b) => a + b, 0) : null,
    };
  });
  const heap = Math.max(...timings.timings.map((t) => t.heap ?? 0));

  for (const [scene, list] of crops)
    writePng(join(out, `crops_${scene}.png`), sheet(list, 3));
  for (const [scene, list] of native)
    writePng(join(out, `scene_${scene}.png`), sheet(list, 2));
  writeFileSync(
    join(out, "native.json"),
    `${JSON.stringify({ validation, agreement, cost, capture: { totalMs: timings.totalMs, assets: timings.assets, peakJsHeap: heap }, results }, null, 1)}\n`,
  );
  console.log(JSON.stringify({ validation, agreement, cost }));
}
