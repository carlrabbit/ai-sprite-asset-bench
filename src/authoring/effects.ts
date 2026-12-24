// Surface appearance effects over one planar discrete cell grid. Cell (i, j): i along region U,
// j along region V (up), both from the region origin. Effects are ordered and operate on the
// current cell color; "inherit" is the absence of a mark. Pure integer/RGB arithmetic.
//
// Continuity: the continuous kinds (checker, stripes, brick, variation) evaluate their field at the
// pattern cell q = (i, j) + sample_offset_cm / step, never at the region's placement. A patch with
// an offset therefore shows exactly the window of the field that a larger region shows there, given
// the same step, lattice alignment, parameters, base material and layer order. Nothing looks at a
// neighbor and only the region's own cells are evaluated. `rect_cm` stays in region coordinates.
// Variation hashes feature indices modulo 2^32 (and the seed modulo 2^32): features or seeds that
// far apart alias, so the field is periodic at that scale rather than unique.

import {
  GLYPH_ADVANCE,
  GLYPH_HEIGHT,
  GLYPH_WIDTH,
  glyphRows,
} from "../preview/font";
import { cellHash } from "./rng";
import { AuthoringError, type Json } from "./types";

export type RGB = readonly [number, number, number];

/**
 * The prepared lattice of one effect over its own region: every cell is a sample slot and an effect
 * records what it does there, independent of the surface colors it will later meet. `marked` is 0
 * (untouched), 1 (replace with `cur`) or 2 (add `delta` to every channel of the current color,
 * clamped); evaluation against the actual current color happens per sampled surface cell.
 */
export interface Grid {
  readonly width: number;
  readonly height: number;
  readonly stepCm: number;
  /** Replacement color where `marked` is 1. */
  readonly cur: RGB[];
  readonly marked: Uint8Array;
  /** Channel offset where `marked` is 2. */
  readonly delta: Int16Array;
}

export const PROBE: RGB = [0, 0, 0];
export function newGrid(width: number, height: number, stepCm: number): Grid {
  return {
    width,
    height,
    stepCm,
    cur: new Array<RGB>(width * height).fill(PROBE),
    marked: new Uint8Array(width * height),
    delta: new Int16Array(width * height),
  };
}
/** Apply a prepared cell to the current color of a surface sample. */
export function applyCell(g: Grid, k: number, current: RGB): RGB {
  if (g.marked[k] === 1) return g.cur[k] as RGB;
  if (g.marked[k] === 2) {
    const d = g.delta[k] as number;
    return [
      clamp(current[0] + d),
      clamp(current[1] + d),
      clamp(current[2] + d),
    ];
  }
  return current;
}

export const parseColor = (v: unknown, at: string): RGB => {
  if (typeof v !== "string" || !/^#[0-9A-Fa-f]{6}$/.test(v))
    throw new AuthoringError(
      "effect.bad-color",
      `expected #RRGGBB color; got ${JSON.stringify(v)}`,
      at,
    );
  return [
    parseInt(v.slice(1, 3), 16),
    parseInt(v.slice(3, 5), 16),
    parseInt(v.slice(5, 7), 16),
  ];
};
const clamp = (n: number): number => Math.max(0, Math.min(255, n));
const idx = (g: Grid, i: number, j: number): number => j * g.width + i;
const inside = (g: Grid, i: number, j: number): boolean =>
  i >= 0 && j >= 0 && i < g.width && j < g.height;

/** Record "replace with c" for one cell (cells outside the lattice are ignored). */
export function put(g: Grid, i: number, j: number, c: RGB): void {
  if (!inside(g, i, j)) return;
  const k = idx(g, i, j);
  g.cur[k] = c;
  g.marked[k] = 1;
}
/** Record "add d to every channel of the current color" for one cell. */
export function putDelta(g: Grid, i: number, j: number, d: number): void {
  if (!inside(g, i, j)) return;
  const k = idx(g, i, j);
  g.delta[k] = d;
  g.marked[k] = 2;
}

/** cm -> integer cells; a value that is not a whole number of cells is a diagnostic, never rounded. */
export function cells(
  cm: unknown,
  step: number,
  what: string,
  at: string,
): number {
  if (typeof cm !== "number" || !Number.isFinite(cm))
    throw new AuthoringError(
      "effect.bad-number",
      `${what} must be a number of cm`,
      at,
    );
  const c = cm / step;
  if (!Number.isInteger(c))
    throw new AuthoringError(
      "effect.not-cell-aligned",
      `${what} = ${cm} cm is not a whole number of ${step} cm cells`,
      at,
    );
  if (!Number.isSafeInteger(c))
    throw new AuthoringError(
      "effect.unrepresentable",
      `${what} = ${cm} cm is too large to count ${step} cm cells exactly`,
      at,
    );
  return c;
}
const pair = (v: unknown, what: string, at: string): [number, number] => {
  if (!Array.isArray(v) || v.length !== 2)
    throw new AuthoringError("effect.bad-vector", `${what} must be [u, v]`, at);
  return [v[0] as number, v[1] as number];
};
type P = Record<string, Json>;
/** A [u, v] pair of centimeter values converted to whole cells of the grid (each optionally validated). */
const cellPair = (
  v: unknown,
  what: string,
  g: Grid,
  at: string,
  positive = false,
): [number, number] => {
  const [a, b] = pair(v, what, at);
  const one = (x: number): number => {
    const n = cells(x, g.stepCm, what, at);
    return positive ? posInt(n, what, at) : n;
  };
  return [one(a), one(b)];
};
const rectOf = (
  g: Grid,
  p: P,
  at: string,
): [number, number, number, number] => {
  if (p.rect_cm === undefined) return [0, 0, g.width, g.height];
  const r = p.rect_cm;
  if (!Array.isArray(r) || r.length !== 4)
    throw new AuthoringError(
      "effect.bad-rect",
      "rect_cm must be [u0, v0, u1, v1]",
      at,
    );
  const [a, b, c, d] = r.map((x, n) =>
    cells(x, g.stepCm, `rect_cm[${n}]`, at),
  ) as [number, number, number, number];
  if (c < a || d < b)
    throw new AuthoringError(
      "effect.bad-rect",
      "rect_cm must have u1>=u0 and v1>=v0",
      at,
    );
  return [
    Math.max(0, a),
    Math.max(0, b),
    Math.min(g.width, c),
    Math.min(g.height, d),
  ];
};
const posInt = (v: unknown, what: string, at: string): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1)
    throw new AuthoringError(
      "effect.bad-number",
      `${what} must be a positive integer`,
      at,
    );
  return v;
};
/** Euclidean remainder in [0, b) of a safe integer by a positive safe integer. */
const mod = (a: number, b: number): number => {
  const r = a % b;
  return r < 0 ? r + b : r;
};
/**
 * Floor quotient, exact for every safe integer a and positive safe integer b. `a % b` is exact and
 * has the sign of a, so `a - r` lies between 0 and a: a representable exact multiple of b, whose
 * division is exact. (Subtracting the Euclidean remainder instead would leave the safe range.)
 */
const fdiv = (a: number, b: number): number => {
  const r = a % b;
  const q = (a - r) / b;
  return r < 0 ? q - 1 : q;
};

/**
 * The pattern cell of region cell (0, 0): `sample_offset_cm` in whole cells. Every pattern cell of
 * the lattice, also relative to the pattern origin or phase, must stay an exact integer.
 */
function sampleOffset(
  g: Grid,
  p: P,
  at: string,
  anchor: readonly [number, number] = [0, 0],
): [number, number] {
  const off: [number, number] =
    p.sample_offset_cm === undefined
      ? [0, 0]
      : cellPair(p.sample_offset_cm, "sample_offset_cm", g, at);
  const extent = [g.width, g.height];
  if (
    off.some(
      (o, n) =>
        !Number.isSafeInteger(
          Math.abs(o) + Math.abs(anchor[n] as number) + (extent[n] as number),
        ),
    )
  )
    throw new AuthoringError(
      "effect.unrepresentable",
      "sample_offset_cm and the pattern origin leave no exact integer pattern cells",
      at,
    );
  return off;
}

function pattern(g: Grid, p: P, at: string): void {
  const kind = p.kind;
  const [u0, v0, u1, v1] = rectOf(g, p, at);
  const each = (f: (i: number, j: number) => RGB | null): void => {
    for (let j = v0; j < v1; j++)
      for (let i = u0; i < u1; i++) {
        const c = f(i, j);
        if (c) put(g, i, j, c);
      }
  };
  const col = (k: string): RGB => parseColor(p[k], `${at}.${k}`);
  const colors = (): [RGB | null, RGB | null] => {
    const c = p.colors;
    if (!Array.isArray(c) || c.length !== 2)
      throw new AuthoringError(
        "effect.bad-colors",
        "colors must be two entries (#RRGGBB or null for inherit)",
        at,
      );
    return [
      c[0] === null ? null : parseColor(c[0], at),
      c[1] === null ? null : parseColor(c[1], at),
    ];
  };
  const oc =
    p.origin_cm === undefined
      ? ([0, 0] as const)
      : cellPair(p.origin_cm, "origin_cm", g, at);
  if (kind === "rows" && p.sample_offset_cm !== undefined)
    throw new AuthoringError(
      "effect.unsupported-option",
      "sample_offset_cm does not apply to 'rows': its rows are placed once, at origin_cm",
      at,
    );
  switch (kind) {
    case "fill": {
      const c = col("color");
      each(() => c);
      break;
    }
    case "checker": {
      const t = cellPair(p.tile_cm, "tile_cm", g, at, true);
      const [a, b] = colors();
      const off = sampleOffset(g, p, at, oc);
      each((i, j) =>
        // Parity of the two tile indices, without adding two possibly large quotients.
        mod(fdiv(i + off[0] - oc[0], t[0]), 2) ===
        mod(fdiv(j + off[1] - oc[1], t[1]), 2)
          ? a
          : b,
      );
      break;
    }
    case "stripes": {
      const axis = p.axis === "v" ? 1 : 0;
      const width = posInt(
        cells(p.width_cm, g.stepCm, "width_cm", at),
        "width_cm",
        at,
      );
      const period = posInt(
        cells(p.period_cm, g.stepCm, "period_cm", at),
        "period_cm",
        at,
      );
      if (width > period)
        throw new AuthoringError(
          "effect.bad-stripe",
          "stripe width exceeds its period",
          at,
        );
      const phase =
        p.phase_cm === undefined
          ? 0
          : cells(p.phase_cm, g.stepCm, "phase_cm", at);
      const c = col("color");
      const off = sampleOffset(g, p, at, [phase, phase]);
      each((i, j) =>
        mod((axis === 0 ? i + off[0] : j + off[1]) - phase, period) < width
          ? c
          : null,
      );
      break;
    }
    case "brick": {
      const b = cellPair(p.brick_cm, "brick_cm", g, at, true);
      const m = cells(p.mortar_cm ?? 0, g.stepCm, "mortar_cm", at);
      const [bc, mc] = colors();
      if (m < 0 || m >= b[0] || m >= b[1])
        throw new AuthoringError(
          "effect.bad-brick",
          "mortar must be nonnegative and thinner than the brick",
          at,
        );
      const off = sampleOffset(g, p, at, oc);
      each((i, j) => {
        const v = j + off[1] - oc[1];
        const row = fdiv(v, b[1]);
        const x = mod(
          mod(i + off[0] - oc[0], b[0]) -
            (mod(row, 2) === 1 ? Math.floor(b[0] / 2) : 0),
          b[0],
        );
        const y = mod(v, b[1]);
        return x < m || y < m ? mc : bc;
      });
      break;
    }
    case "rows": {
      const rows = p.rows;
      if (
        !Array.isArray(rows) ||
        rows.length === 0 ||
        rows.some((r) => typeof r !== "string")
      )
        throw new AuthoringError(
          "effect.bad-rows",
          "rows must be a non-empty list of strings",
          at,
        );
      const w = (rows[0] as string).length;
      if (rows.some((r) => (r as string).length !== w))
        throw new AuthoringError(
          "effect.unequal-rows",
          "all rows must have the same length",
          at,
        );
      const sym = (p.symbols ?? {}) as Record<string, Json>;
      const table = new Map<string, RGB>();
      for (const [k, v] of Object.entries(sym)) {
        if ([...k].length !== 1 || k === ".")
          throw new AuthoringError(
            "effect.bad-symbol",
            `symbol '${k}' must be one character other than '.'`,
            at,
          );
        table.set(k, parseColor(v, `${at}.symbols.${k}`));
      }
      const ou = p.origin_cm === undefined ? 0 : oc[0];
      const ov = p.origin_cm === undefined ? 0 : oc[1];
      const h = rows.length;
      let clipped = 0;
      for (let r = 0; r < h; r++)
        for (let x = 0; x < w; x++) {
          const ch = (rows[r] as string)[x] as string;
          if (ch === ".") continue;
          const c = table.get(ch);
          if (!c)
            throw new AuthoringError(
              "effect.unknown-symbol",
              `row symbol '${ch}' has no color`,
              at,
            );
          const i = ou + x;
          const j = ov + (h - 1 - r);
          if (!inside(g, i, j)) clipped++;
          else put(g, i, j, c);
        }
      if (clipped > 0)
        (g as unknown as { clipped?: number }).clipped =
          ((g as unknown as { clipped?: number }).clipped ?? 0) + clipped;
      break;
    }
    default:
      throw new AuthoringError(
        "effect.unknown-pattern",
        `unknown pattern kind '${String(kind)}' (fill, checker, stripes, brick, rows)`,
        at,
      );
  }
}

function variation(g: Grid, p: P, at: string): void {
  const seed = p.seed;
  if (typeof seed !== "number" || !Number.isSafeInteger(seed))
    throw new AuthoringError(
      "effect.no-seed",
      "variation needs an explicit integer seed",
      at,
    );
  const amp = p.amplitude ?? 0;
  if (typeof amp !== "number" || !Number.isInteger(amp) || amp < 0 || amp > 255)
    throw new AuthoringError(
      "effect.bad-amplitude",
      "amplitude must be an integer 0..255",
      at,
    );
  const f =
    p.feature_cm === undefined
      ? ([1, 1] as const)
      : cellPair(p.feature_cm, "feature_cm", g, at, true);
  if (p.palette !== undefined && !Array.isArray(p.palette))
    throw new AuthoringError(
      "effect.bad-palette",
      "palette must be a list",
      at,
    );
  const palette = Array.isArray(p.palette)
    ? (p.palette as Json[]).map((c) => parseColor(c, at))
    : null;
  if (palette && palette.length === 0)
    throw new AuthoringError(
      "effect.bad-palette",
      "palette must hold at least one color",
      at,
    );
  const [u0, v0, u1, v1] = rectOf(g, p, at);
  const off = sampleOffset(g, p, at);
  if (amp === 0 && !palette) return;
  for (let j = v0; j < v1; j++)
    for (let i = u0; i < u1; i++) {
      const h = cellHash(seed, fdiv(i + off[0], f[0]), fdiv(j + off[1], f[1]));
      if (palette) {
        put(g, i, j, palette[h % palette.length] as RGB);
        continue;
      }
      const d = Math.round(((2 * h) / 4294967296 - 1) * amp);
      putDelta(g, i, j, d);
    }
}

/** Wear: probability = intensity * max(0, 1 - distance/radius); several centers use the maximum falloff. */
function wear(g: Grid, p: P, at: string): void {
  const seed = p.seed;
  if (typeof seed !== "number" || !Number.isInteger(seed))
    throw new AuthoringError(
      "effect.no-seed",
      "wear needs an explicit integer seed",
      at,
    );
  const intensity = p.intensity;
  if (typeof intensity !== "number" || !(intensity >= 0 && intensity <= 1))
    throw new AuthoringError(
      "effect.bad-intensity",
      "intensity must be within [0, 1]",
      at,
    );
  const centers = p.centers_cm;
  if (!Array.isArray(centers) || centers.length === 0)
    throw new AuthoringError(
      "effect.no-centers",
      "wear needs centers_cm: [[u, v, radius], ...]",
      at,
    );
  const cs = centers.map((c, n) => {
    if (
      !Array.isArray(c) ||
      c.length !== 3 ||
      c.some((x) => typeof x !== "number")
    )
      throw new AuthoringError(
        "effect.bad-center",
        `centers_cm[${n}] must be [u, v, radius]`,
        at,
      );
    const r = (c[2] as number) / g.stepCm;
    if (!(r > 0))
      throw new AuthoringError(
        "effect.bad-center",
        `centers_cm[${n}] radius must be positive`,
        at,
      );
    return {
      u: (c[0] as number) / g.stepCm,
      v: (c[1] as number) / g.stepCm,
      r,
    };
  });
  const repl = p.color === undefined ? null : parseColor(p.color, at);
  const dark = p.darken === undefined ? 0 : (p.darken as number);
  if (!repl && !(typeof dark === "number" && dark > 0 && dark <= 255))
    throw new AuthoringError(
      "effect.no-wear-result",
      "wear needs a replacement color or darken 1..255",
      at,
    );
  if (intensity === 0) return;
  for (let j = 0; j < g.height; j++)
    for (let i = 0; i < g.width; i++) {
      let falloff = 0;
      for (const c of cs)
        falloff = Math.max(
          falloff,
          1 - Math.hypot(i + 0.5 - c.u, j + 0.5 - c.v) / c.r,
        );
      if (falloff <= 0) continue;
      if (cellHash(seed, i, j) / 4294967296 >= intensity * falloff) continue;
      if (repl) put(g, i, j, repl);
      else putDelta(g, i, j, -dark);
    }
}

const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]; // +U, +V, -U, -V

class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 0x6d2b79f5;
  }
  next(): number {
    let x = this.s;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    this.s = x;
    return x / 4294967296;
  }
}

/** Branching crack. Returns the marked centerline length actually reached (for shortening reports). */
export function crack(
  g: Grid,
  p: P,
  at: string,
): { marked: number; reached: number } {
  const num = (k: string, d: number | undefined): number => {
    const v = p[k] ?? d;
    if (typeof v !== "number" || !Number.isFinite(v))
      throw new AuthoringError(
        "effect.bad-number",
        `crack '${k}' must be a number`,
        at,
      );
    return v;
  };
  const start = p.start;
  if (
    !Array.isArray(start) ||
    start.length !== 2 ||
    start.some((x) => !Number.isInteger(x))
  )
    throw new AuthoringError(
      "effect.bad-start",
      "crack start must be [i, j] cell indices",
      at,
    );
  const dir = ["+u", "+v", "-u", "-v"].indexOf(p.direction as string);
  if (dir < 0)
    throw new AuthoringError(
      "effect.bad-direction",
      "direction must be +u, +v, -u or -v",
      at,
    );
  const steps = num("length", undefined);
  const width = num("width", 1);
  const turn = num("turn_probability", 0);
  const branchP = num("branch_probability", 0);
  const branchMax = num("branch_max_length", 0);
  const maxBranches = num("max_branches", 0);
  const seed = num("seed", 0);
  if (!(Number.isSafeInteger(steps) && steps >= 0))
    throw new AuthoringError(
      "effect.bad-length",
      "length must be a nonnegative integer",
      at,
    );
  if (!(Number.isSafeInteger(width) && width >= 1))
    throw new AuthoringError(
      "effect.bad-width",
      "width must be a positive integer number of cells",
      at,
    );
  if (!(Number.isSafeInteger(maxBranches) && maxBranches >= 0))
    throw new AuthoringError(
      "effect.bad-branches",
      "max_branches must be a nonnegative integer",
      at,
    );
  for (const [k, v] of [
    ["turn_probability", turn],
    ["branch_probability", branchP],
  ] as const)
    if (!(v >= 0 && v <= 1))
      throw new AuthoringError(
        "effect.bad-probability",
        `${k} must be within [0, 1]`,
        at,
      );
  const color = parseColor(p.color, `${at}.color`);
  const rng = new Rng(seed);
  const visited = new Set<number>();
  const key = (i: number, j: number): number => j * 65536 + i;
  const path: [number, number][] = [];
  const mark = (i: number, j: number): void => {
    visited.add(key(i, j));
    path.push([i, j]);
  };
  const walk = (
    i: number,
    j: number,
    heading: number,
    n: number,
    spawn: boolean,
  ): { i: number; j: number; h: number; len: number }[] => {
    const branches: { i: number; j: number; h: number; len: number }[] = [];
    let ci = i,
      cj = j,
      h = heading;
    for (let s = 0; s < n; s++) {
      if (rng.next() < turn) h = (h + (rng.next() < 0.5 ? 1 : 3)) % 4;
      const order = [h, (h + 1) % 4, (h + 3) % 4];
      let moved = false;
      for (const d of order) {
        const ni = ci + (DIRS[d] as readonly [number, number])[0];
        const nj = cj + (DIRS[d] as readonly [number, number])[1];
        if (inside(g, ni, nj) && !visited.has(key(ni, nj))) {
          ci = ni;
          cj = nj;
          h = d;
          mark(ci, cj);
          moved = true;
          break;
        }
      }
      if (!moved) break;
      if (spawn && branches.length < maxBranches && rng.next() < branchP) {
        const side = rng.next() < 0.5 ? 1 : 3;
        branches.push({ i: ci, j: cj, h: (h + side) % 4, len: branchMax });
      }
    }
    return branches;
  };
  const [si, sj] = start as [number, number];
  if (!inside(g, si, sj))
    throw new AuthoringError(
      "effect.start-outside",
      `crack start [${si}, ${sj}] is outside the ${g.width}x${g.height} cell region`,
      at,
    );
  mark(si, sj);
  const before = path.length;
  const branches = walk(si, sj, dir, steps, true);
  const reached = path.length - before;
  for (const b of branches) walk(b.i, b.j, b.h, b.len, false);
  const lo = -Math.floor((width - 1) / 2);
  const hi = Math.ceil((width - 1) / 2);
  const seen = new Set<number>();
  for (const [i, j] of path)
    for (let dj = lo; dj <= hi; dj++)
      for (let di = lo; di <= hi; di++) {
        const a = i + di,
          b = j + dj;
        if (inside(g, a, b) && !seen.has(key(a, b))) {
          seen.add(key(a, b));
          put(g, a, b, color);
        }
      }
  return { marked: seen.size, reached };
}

function text(g: Grid, p: P, at: string): void {
  const t = p.text;
  if (typeof t !== "string" || t.length === 0)
    throw new AuthoringError(
      "effect.bad-text",
      "text must be a non-empty string",
      at,
    );
  const scale = p.scale === undefined ? 1 : posInt(p.scale, "scale", at);
  const spacing = p.spacing === undefined ? 1 * scale : (p.spacing as number);
  if (!Number.isInteger(spacing) || spacing < 0)
    throw new AuthoringError(
      "effect.bad-spacing",
      "spacing must be a non-negative integer number of cells",
      at,
    );
  const o =
    p.origin_cm === undefined
      ? ([0, 0] as const)
      : cellPair(p.origin_cm, "origin_cm", g, at);
  const c = parseColor(p.color, `${at}.color`);
  let x0 = o[0];
  let clipped = 0;
  for (const ch of t) {
    const rows = glyphRows(ch);
    if (!rows)
      throw new AuthoringError(
        "effect.unsupported-glyph",
        `character '${ch}' has no glyph in the built-in 5x7 font; use '?' explicitly if intended`,
        at,
      );
    for (let r = 0; r < GLYPH_HEIGHT; r++)
      for (let x = 0; x < GLYPH_WIDTH; x++) {
        if ((rows[r] as string)[x] !== "#") continue;
        for (let sy = 0; sy < scale; sy++)
          for (let sx = 0; sx < scale; sx++) {
            const i = x0 + x * scale + sx;
            const j = o[1] + (GLYPH_HEIGHT - 1 - r) * scale + sy;
            if (!inside(g, i, j)) clipped++;
            else put(g, i, j, c);
          }
      }
    x0 += GLYPH_WIDTH * scale + spacing;
  }
  void GLYPH_ADVANCE;
  if (clipped > 0)
    (g as unknown as { clipped?: number }).clipped =
      ((g as unknown as { clipped?: number }).clipped ?? 0) + clipped;
}

export const EFFECTS: Readonly<
  Record<
    | "detailing.pattern"
    | "detailing.variation"
    | "detailing.wear"
    | "detailing.crack"
    | "detailing.text",
    (g: Grid, p: P, at: string) => unknown
  >
> = {
  "detailing.pattern": pattern,
  "detailing.variation": variation,
  "detailing.wear": wear,
  "detailing.crack": crack,
  "detailing.text": text,
};
