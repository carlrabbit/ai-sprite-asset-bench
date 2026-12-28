// Controlled comparison of M0028-A3 on analytic cuboid scenes with exact surface identity.
//
//   bun productions/raster_lab/conservative/sweep.ts --out <file.json> [--trials 24]
//
// Parts are rasterized at their own origin (the sprite), placed with the repository rule (rounded
// origin, larger absolute depth wins) and compared with the combined geometry rasterized directly
// at the same screen phase, once with point sampling and once with the variant's own conservative
// rule. Every pixel is compared by surface identity (part, box, face).

import { writeFileSync } from "node:fs";
import { cameraBasis, dot, type Vec3 } from "../../../src/preview/camera";
import { CANDIDATES } from "../lattice";
import { SCENES } from "../scenes";
import {
  boxTriangles,
  FACES,
  type Mode,
  type Point,
  type Raster,
  rasterize,
  type Triangle,
} from "./semantics";

interface Item {
  readonly boxes: readonly {
    readonly min: Vec3;
    readonly size: Vec3;
    readonly yaw?: number;
  }[];
  readonly at: Vec3;
}

export interface Variant {
  readonly key: string;
  readonly profile: string;
  readonly mode: Mode;
  /** Composer: larger depth only, or centre hits before boundary-only hits. */
  readonly compose: "depth" | "class";
  readonly shift?: Point;
  readonly snapped?: boolean;
}

const v = (
  profile: string,
  mode: Mode,
  compose: "depth" | "class" = "depth",
  more: Partial<Variant> = {},
): Variant => ({
  key: `${profile}-${more.shift ? "shift" : mode}${compose === "class" ? "-class" : ""}${more.snapped ? "-snapped" : ""}`,
  profile,
  mode,
  compose,
  ...more,
});

export const VARIANTS: readonly Variant[] = [
  v("base", "centre"),
  v("tf50", "centre"),
  v("hv05", "centre"),
  v("hv05", "centre", "depth", { shift: [0.17, 0.11] }),
  v("base", "cp"),
  v("base", "near"),
  v("base", "cp", "class"),
  v("base", "cp", "class", { snapped: true }),
  v("tf50", "cp"),
  v("tf50", "cp", "class"),
  v("hv05", "cp"),
  v("hv05", "cp", "class"),
];

const camera = (key: string) => {
  const c = CANDIDATES.find((x) => x.key === key);
  if (!c) throw new Error(key);
  return { pixelsPerUnit: c.pixelsPerUnit, elevation: c.elevation };
};

// ---- scenes ------------------------------------------------------------------------------------

const cm = (
  minCm: readonly number[],
  sizeCm: readonly number[],
  yaw?: number,
) => ({
  min: minCm.map((x) => x / 100) as unknown as Vec3,
  size: sizeCm.map((x) => x / 100) as unknown as Vec3,
  ...(yaw === undefined ? {} : { yaw }),
});
const slab = (at: Vec3, size = 200, thick = 50): Item => ({
  boxes: [cm([-size / 2, -thick, -size / 2], [size, thick, size])],
  at,
});

const scenes = new Map<string, readonly Item[]>(
  Object.entries(SCENES).map(([key, parts]) => [
    key,
    parts.map((p) => ({
      boxes: p.boxes.map((b) => cm(b.minCm, b.sizeCm)),
      at: p.at,
    })),
  ]),
);
// Surfaces 1 cm apart, overlapping in plan: close but not intersecting.
scenes.set("close", [
  slab([-1, 0, 0]),
  slab([1, 0, 0]),
  { boxes: [cm([-50, 1, -50], [100, 1, 100])], at: [0, 0, 0] },
  { boxes: [cm([-20, 3, -20], [40, 1, 40])], at: [0.2, 0, -0.1] },
]);
// 5 cm and 10 cm slots between slabs, and a 20 cm hole inside one.
scenes.set("slots", [
  { boxes: [cm([-100, -5, -100], [95, 5, 200])], at: [0, 0, 0] },
  { boxes: [cm([0, -5, -100], [90, 5, 200])], at: [0, 0, 0] },
  {
    boxes: [
      cm([100, -5, -100], [100, 5, 90]),
      cm([100, -5, 10], [100, 5, 90]),
      cm([100, -5, -10], [40, 5, 20]),
      cm([160, -5, -10], [40, 5, 20]),
    ],
    at: [0, 0, 0],
  },
]);
// Rotated (diagonal faced) boxes across a join, silhouettes against the background.
scenes.set("rotated", [
  slab([-1, 0, 0]),
  slab([1, 0, 0]),
  { boxes: [cm([-40, 0, -15], [80, 40, 30], 17)], at: [0, 0, 0.2] },
  { boxes: [cm([-30, 0, -30], [60, 80, 60], 45)], at: [-1.1, 0, -0.4] },
  { boxes: [cm([-60, 0, -5], [120, 15, 10], 63)], at: [0.9, 0, -0.6] },
  { boxes: [cm([-3, 0, -3], [6, 150, 6], 30)], at: [0.1, 0, -0.9] },
]);
// Near geometry that clips pixel corners over a farther surface that holds their centres.
scenes.set("corners", [
  slab([0, 0, 0], 400),
  ...Array.from(
    { length: 24 },
    (_, n): Item => ({
      boxes: [cm([-2, 0, -2], [4, 30, 4], (n * 37) % 90)],
      at: [((n % 6) - 2.5) * 0.53, 0, (Math.floor(n / 6) - 1.5) * 0.61],
    }),
  ),
]);

// ---- composition -------------------------------------------------------------------------------

const triangles = (item: Item, part: number, at: Vec3): Triangle[] =>
  item.boxes.flatMap((b, n) => boxTriangles({ ...b, at }, part * 64 + n));
const faceOf = (id: number) => FACES[id % 6] as string;

/**
 * Surface identity is the physical surface: faces of unrotated boxes that lie in one plane and
 * face the same way are one surface, so two coplanar tile tops are not told apart. Maps a
 * sprite's local id (part, box, face) to that identity.
 */
function surfaces(
  items: readonly Item[],
  positions: readonly Vec3[],
): Map<number, number> {
  const planes = new Map<string, number>();
  const out = new Map<number, number>();
  items.forEach((item, part) => {
    const at = positions[part] as Vec3;
    item.boxes.forEach((b, n) => {
      for (let face = 0; face < 6; face++) {
        const local = (part * 64 + n) * 6 + face;
        const axis = face >> 1;
        const plane =
          (b.min[axis] as number) +
          (face % 2 ? (b.size[axis] as number) : 0) +
          (at[axis] as number);
        const key = b.yaw ? `${local}` : `${face}:${Math.round(plane * 1000)}`;
        let found = planes.get(key);
        if (found === undefined) {
          found = planes.size;
          planes.set(key, found);
        }
        out.set(local, found * 6 + face);
      }
    });
  });
  return out;
}

const sprites = new Map<string, Raster>();
function sprite(
  scene: string,
  part: number,
  item: Item,
  variant: Variant,
): Raster {
  const key = `${scene}|${part}|${variant.profile}|${variant.mode}|${variant.shift}`;
  let made = sprites.get(key);
  if (!made) {
    made = rasterize(
      triangles(item, part, [0, 0, 0]),
      camera(variant.profile),
      variant.mode,
      [0, 0],
      variant.shift,
    );
    sprites.set(key, made);
  }
  return made;
}

interface Composite {
  readonly id: Int32Array;
  readonly depth: Float64Array;
  readonly offered: (number[] | undefined)[];
}

function compose(
  frame: Raster,
  scene: string,
  items: readonly Item[],
  positions: readonly Vec3[],
  variant: Variant,
  phase: Point,
  identity: ReadonlyMap<number, number>,
  reverse = false,
): Composite {
  const c = camera(variant.profile);
  const basis = cameraBasis(315, c.elevation);
  const size = frame.width * frame.height;
  const id = new Int32Array(size).fill(-1);
  const depth = new Float64Array(size).fill(-Infinity);
  const boundary = new Uint8Array(size);
  const offered: (number[] | undefined)[] = new Array(size);
  const order = items.map((_, i) => i);
  if (reverse) order.reverse();
  for (const part of order) {
    const at = positions[part] as Vec3;
    const s = sprite(scene, part, items[part] as Item, variant);
    const px = dot(at, basis.R) * c.pixelsPerUnit + phase[0];
    const py = -dot(at, basis.U) * c.pixelsPerUnit + phase[1];
    const left = Math.round(px) + s.x;
    const top = Math.round(py) + s.y;
    const lift =
      dot(at, basis.C) +
      (variant.snapped
        ? (((Math.round(py) - py) / c.pixelsPerUnit) * basis.U[1]) / basis.C[1]
        : 0);
    for (let j = 0; j < s.height; j++)
      for (let i = 0; i < s.width; i++) {
        const from = j * s.width + i;
        const local = s.id[from] as number;
        if (local === -1) continue;
        const surface = identity.get(local) as number;
        const x = left + i - frame.x;
        const y = top + j - frame.y;
        if (x < 0 || y < 0 || x >= frame.width || y >= frame.height)
          throw new Error("a sprite left the comparison frame");
        const to = y * frame.width + x;
        let list = offered[to];
        if (!list) {
          list = [];
          offered[to] = list;
        }
        list.push(surface);
        const d = (s.depth[from] as number) + lift;
        const b = s.boundary[from] as number;
        if (
          variant.compose === "class" &&
          id[to] !== -1 &&
          b !== boundary[to]
        ) {
          if (b) continue;
        } else if (d <= (depth[to] as number)) continue;
        id[to] = surface;
        depth[to] = d;
        boundary[to] = b;
      }
  }
  return { id, depth, offered };
}

/** Re-sample a raster into a frame. */
function into(
  frame: Raster,
  r: Raster,
  identity: ReadonlyMap<number, number>,
): { id: Int32Array; depth: Float64Array } {
  const id = new Int32Array(frame.width * frame.height).fill(-1);
  const depth = new Float64Array(id.length).fill(-Infinity);
  for (let j = 0; j < r.height; j++)
    for (let i = 0; i < r.width; i++) {
      const x = i + r.x - frame.x;
      const y = j + r.y - frame.y;
      if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) continue;
      const local = r.id[j * r.width + i] as number;
      id[y * frame.width + x] =
        local === -1 ? -1 : (identity.get(local) as number);
      depth[y * frame.width + x] = r.depth[j * r.width + i] as number;
    }
  return { id, depth };
}

export interface Counts {
  covered: number;
  hole: number;
  excess: number;
  wrong: number;
  /** Wrong surface although no sprite offered the right one. */
  unavailable: number;
  /** A vertical face showing where a top face belongs. */
  exposedSide: number;
  /** Not explainable by a one pixel displacement. */
  gross: number;
  /** Same coverage, depth differs by more than 1 cm / 10 cm. */
  depth1cm: number;
  depth10cm: number;
  /** Background pixels enclosed by the reference (holes and slots), and those the composite fills. */
  opening: number;
  openingFilled: number;
}

const zero = (): Counts => ({
  covered: 0,
  hole: 0,
  excess: 0,
  wrong: 0,
  unavailable: 0,
  exposedSide: 0,
  gross: 0,
  depth1cm: 0,
  depth10cm: 0,
  opening: 0,
  openingFilled: 0,
});

function near(
  id: Int32Array,
  width: number,
  at: number,
  wanted: number,
): boolean {
  const [x0, y0] = [at % width, Math.floor(at / width)];
  for (let y = y0 - 1; y <= y0 + 1; y++)
    for (let x = x0 - 1; x <= x0 + 1; x++) {
      const inside = x >= 0 && x < width && y >= 0 && y * width < id.length;
      if (inside && id[y * width + x] === wanted) return true;
    }
  return false;
}

/** Background pixels of the reference that no path of background reaches from the frame border. */
function enclosed(id: Int32Array, width: number): Uint8Array {
  const height = id.length / width;
  const out = Uint8Array.from(id, (v) => (v === -1 ? 1 : 0));
  const queue: number[] = [];
  const visit = (i: number) => {
    if (!out[i]) return;
    out[i] = 0;
    queue.push(i);
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n] as number;
    const x = i % width;
    if (x > 0) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i + width < id.length) visit(i + width);
  }
  return out;
}

function compare(
  truth: { id: Int32Array; depth: Float64Array },
  got: Composite,
  width: number,
  total: Counts,
  errors: number[],
): void {
  const openings = enclosed(truth.id, width);
  for (let i = 0; i < truth.id.length; i++) {
    if (openings[i]) {
      total.opening++;
      if (got.id[i] !== -1) total.openingFilled++;
    }
    const want = truth.id[i] as number;
    const have = got.id[i] as number;
    if (want !== -1) total.covered++;
    if (want !== -1 && have !== -1) {
      const e = Math.abs((truth.depth[i] as number) - (got.depth[i] as number));
      if (e > 0.01) total.depth1cm++;
      if (e > 0.1) total.depth10cm++;
      if (errors.length < 400_000 && i % 7 === 0) errors.push(e);
    }
    if (want === have) continue;
    if (have === -1) total.hole++;
    else if (want === -1) total.excess++;
    else {
      total.wrong++;
      if (!got.offered[i]?.includes(want)) total.unavailable++;
      if (faceOf(want) === "+y" && !faceOf(have).endsWith("y"))
        total.exposedSide++;
    }
    if (!near(got.id, width, i, want) || !near(truth.id, width, i, have))
      total.gross++;
  }
}

// ---- trials ------------------------------------------------------------------------------------

/** Deterministic generator (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `registered` is the authored scene at screen phase zero (one trial). `aligned` keeps the
 * authored positions at random screen phases. `arbitrary` moves the whole scene by an arbitrary
 * translation (negative and positive) and every part independently by up to +-30 cm in plan, at
 * random phases; the reference is made from the moved geometry, so the scene stays exact.
 */
const PLACEMENTS = ["registered", "aligned", "arbitrary"] as const;

if (import.meta.main) {
  const arg = (name: string, fallback?: string): string => {
    const i = process.argv.indexOf(`--${name}`);
    const value = i < 0 ? fallback : process.argv[i + 1];
    if (!value) throw new Error(`--${name} is required`);
    return value;
  };
  const trials = Number(arg("trials", "24"));
  const rows: Record<string, unknown>[] = [];
  let seed = 1;
  for (const [name, items] of scenes) {
    for (const placement of PLACEMENTS) {
      const next = random(seed++);
      const count = placement === "registered" ? 1 : trials;
      const draws = Array.from({ length: count }, () => {
        // negative and positive common translations, whole centimetres not required
        const common: Vec3 = [next() * 8 - 4, 0, next() * 8 - 4];
        return {
          phase: (placement === "registered"
            ? [0, 0]
            : [next(), next()]) as Point,
          positions: items.map((item): Vec3 => {
            const jitter =
              placement === "arbitrary"
                ? [next() * 0.6 - 0.3, next() * 0.6 - 0.3]
                : [0, 0];
            return [
              item.at[0] +
                (jitter[0] as number) +
                (placement === "arbitrary" ? common[0] : 0),
              item.at[1],
              item.at[2] +
                (jitter[1] as number) +
                (placement === "arbitrary" ? common[2] : 0),
            ];
          }),
        };
      });
      for (const variant of VARIANTS) {
        const ordinary = zero();
        const conservative = zero();
        const errors: number[] = [];
        let worst = 0;
        let order = 0;
        for (const trial of draws) {
          const c = camera(variant.profile);
          const identity = surfaces(items, trial.positions);
          const all = items.flatMap((item, part) =>
            triangles(item, part, trial.positions[part] as Vec3),
          );
          const exact = rasterize(all, c, "centre", trial.phase, variant.shift);
          const wide: Raster = {
            ...exact,
            x: exact.x - 4,
            y: exact.y - 4,
            width: exact.width + 8,
            height: exact.height + 8,
          };
          const got = compose(
            wide,
            name,
            items,
            trial.positions,
            variant,
            trial.phase,
            identity,
          );
          const reversed = compose(
            wide,
            name,
            items,
            trial.positions,
            variant,
            trial.phase,
            identity,
            true,
          );
          for (let i = 0; i < got.id.length; i++)
            if (got.id[i] !== reversed.id[i]) order++;
          const before = ordinary.wrong + ordinary.hole + ordinary.excess;
          const covered = ordinary.covered;
          compare(
            into(wide, exact, identity),
            got,
            wide.width,
            ordinary,
            errors,
          );
          worst = Math.max(
            worst,
            (ordinary.wrong + ordinary.hole + ordinary.excess - before) /
              (ordinary.covered - covered),
          );
          const own =
            variant.mode === "centre"
              ? exact
              : rasterize(all, c, variant.mode, trial.phase, variant.shift);
          compare(into(wide, own, identity), got, wide.width, conservative, []);
        }
        errors.sort((a, b) => a - b);
        const q = (p: number) =>
          +(errors[Math.floor((errors.length - 1) * p)] ?? 0).toFixed(5);
        rows.push({
          scene: name,
          placement,
          variant: variant.key,
          trials: count,
          ordinary,
          conservative,
          worstTrialRate: +worst.toFixed(5),
          orderDependent: order,
          depthError: { p50: q(0.5), p99: q(0.99), max: q(1) },
        });
      }
      console.log(`${name} ${placement}`);
    }
  }
  writeFileSync(arg("out"), `${JSON.stringify(rows)}\n`);
}
