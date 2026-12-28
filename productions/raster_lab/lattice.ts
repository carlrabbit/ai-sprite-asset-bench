// Lattice arithmetic of the orthographic profiles at camera azimuth 315 (M0028-A2). For a
// horizontal placement step g and a vertical step v, one step projects to
//   a = g * ppm / sqrt(2) px sideways, b = a * sin(e) px down, c = v * ppm * cos(e) px of height.
// All grid-aligned origins share one pixel lattice exactly when a, b and c are integers.
//
//   bun productions/raster_lab/lattice.ts        prints the candidates and the search

export interface Candidate {
  readonly key: string;
  readonly label: string;
  readonly pixelsPerUnit: number;
  readonly elevation: number;
}

const degrees = (sine: number) => (Math.asin(sine) * 180) / Math.PI;

export const CANDIDATES: readonly Candidate[] = [
  {
    key: "base",
    label: "current 32 px/m, 35 deg",
    pixelsPerUnit: 32,
    elevation: 35,
  },
  {
    key: "h1",
    label: "1 m horizontal",
    pixelsPerUnit: 23 * Math.SQRT2,
    elevation: degrees(13 / 23),
  },
  {
    key: "h05",
    label: "50 cm horizontal",
    pixelsPerUnit: 22 * Math.SQRT2,
    elevation: degrees(12 / 22),
  },
  {
    key: "hv05",
    label: "50 cm horizontal and vertical",
    pixelsPerUnit: 22 * Math.SQRT2,
    elevation: degrees(7 / 11),
  },
  {
    key: "v10",
    label: "1 m horizontal and 10 cm vertical",
    pixelsPerUnit: 33 * Math.SQRT2,
    elevation: degrees(17 / 33),
  },
  // Tie free (see `tieFree`) and close to the current look, found by the search below.
  {
    key: "tf50",
    label: "50 cm horizontal, tie free, near current",
    pixelsPerUnit: 24 * Math.SQRT2,
    elevation: degrees(7 / 12),
  },
  {
    key: "tf100",
    label: "1 m horizontal, tie free, near current elevation",
    pixelsPerUnit: 21 * Math.SQRT2,
    elevation: degrees(4 / 7),
  },
  {
    key: "base64",
    label: "64 px/m, 35 deg",
    pixelsPerUnit: 64,
    elevation: 35,
  },
];

/** Projected step in pixels of a placement step (metres). */
export function steps(
  p: { pixelsPerUnit: number; elevation: number },
  g: number,
  v = g,
) {
  const e = (p.elevation * Math.PI) / 180;
  const a = (g * p.pixelsPerUnit) / Math.SQRT2;
  return { a, b: a * Math.sin(e), c: v * p.pixelsPerUnit * Math.cos(e) };
}

/** Largest distance from an integer, in pixels. */
export const off = (...values: readonly number[]) =>
  Math.max(...values.map((v) => Math.abs(v - Math.round(v))));

export const isLattice = (
  p: { pixelsPerUnit: number; elevation: number },
  g: number,
  v?: number,
) => {
  const s = steps(p, g, v);
  return v === undefined ? off(s.a, s.b) < 1e-9 : off(s.a, s.b, s.c) < 1e-9;
};

const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);

/**
 * With a lattice, shared edges project to lines of slope b / a through lattice points. Such a line
 * passes through a pixel centre exactly when the reduced a and b are both odd; separately rendered
 * sprites then break the tie on their own. Exact vertical steps force both odd (c^2 =
 * 2 (a^2 - b^2) has no solution with one of them even), so only horizontal lattices can be tie free.
 */
export function tieFree(
  p: { pixelsPerUnit: number; elevation: number },
  g: number,
): boolean {
  const s = steps(p, g);
  if (off(s.a, s.b) >= 1e-9) return false;
  const [a, b] = [Math.round(s.a), Math.round(s.b)];
  const d = divisor(a, b);
  return (a / d) % 2 === 0 || (b / d) % 2 === 0;
}

/** Every exact profile in a pixel-scale and elevation window for steps g and v. */
export function search(
  g: number,
  v: number,
  ppu: readonly [number, number],
  elevation: readonly [number, number],
) {
  const found: { a: number; b: number; c: number; ppu: number; e: number }[] =
    [];
  const from = Math.ceil((ppu[0] * g) / Math.SQRT2);
  const to = Math.floor((ppu[1] * g) / Math.SQRT2);
  for (let a = from; a <= to; a++)
    for (let b = 1; b < a; b++) {
      const e = degrees(b / a);
      if (e < elevation[0] || e > elevation[1]) continue;
      const c = (v / g) * Math.sqrt(2 * (a * a - b * b));
      if (off(c) < 1e-9)
        found.push({
          a,
          b,
          c: Math.round(c),
          ppu: (a * Math.SQRT2) / g,
          e,
        });
    }
  return found;
}

if (import.meta.main) {
  for (const p of CANDIDATES)
    for (const g of [2, 1, 0.5, 0.1]) {
      const s = steps(p, g);
      console.log(
        `${p.key.padEnd(7)} step ${g} m: a ${s.a.toFixed(4)} b ${s.b.toFixed(4)} c ${s.c.toFixed(4)}  horizontal ${isLattice(p, g)}  with vertical ${isLattice(p, g, g)}  tie free ${tieFree(p, g)}`,
      );
    }
  for (const [g, v] of [
    [1, 1],
    [0.5, 0.5],
    [1, 0.5],
    [1, 0.1],
    [0.1, 0.1],
  ] as const) {
    console.log(
      `search horizontal ${g} m, vertical ${v} m, 24..50 px/m, 28..42 deg`,
    );
    for (const f of search(g, v, [24, 50], [28, 42]))
      console.log(
        `  a ${f.a} b ${f.b} c ${f.c}  ppu ${f.ppu.toFixed(4)}  elevation ${f.e.toFixed(4)}`,
      );
  }
}
