import { describe, expect, test } from "bun:test";
import { author } from "../../../src/authoring/asset";
import { EFFECTS, type Grid, type RGB } from "../../../src/authoring/effects";
import { resolveFaces } from "../../../src/authoring/faces";
import { cellHash } from "../../../src/authoring/rng";
import {
  fromBase64,
  toBase64,
  toWire,
  validateWire,
} from "../../../src/authoring/wire";
import { compile } from "../../../src/dsl";
import { planRealization } from "../../../src/realize/plan";
import { repoRegistry } from "./helpers";

const BASE: RGB = [100, 100, 100];
function grid(w: number, h: number, step = 1): Grid {
  const base: (RGB | null)[] = new Array(w * h).fill(BASE);
  return {
    width: w,
    height: h,
    stepCm: step,
    base,
    cur: [...base],
    marked: new Uint8Array(w * h),
  };
}
const marks = (g: Grid): string[] => {
  const out: string[] = [];
  for (let j = 0; j < g.height; j++)
    for (let i = 0; i < g.width; i++)
      if (g.marked[j * g.width + i]) out.push(`${i},${j}`);
  return out;
};
const colorAt = (g: Grid, i: number, j: number): RGB | null =>
  g.cur[j * g.width + i] ?? null;
const fx = (g: Grid, name: string, p: Record<string, unknown>) =>
  (EFFECTS[name] as (g: Grid, p: never, at: string) => unknown)(
    g,
    p as never,
    "t",
  );

describe("pattern effects", () => {
  test("checker parity uses Euclidean floor (tile 2x2: (0,0)=A (2,0)=B (2,2)=A)", () => {
    const g = grid(8, 8);
    fx(g, "detailing.pattern", {
      kind: "checker",
      tile_cm: [2, 2],
      colors: ["#FF0000", "#00FF00"],
    });
    expect(colorAt(g, 0, 0)).toEqual([255, 0, 0]);
    expect(colorAt(g, 2, 0)).toEqual([0, 255, 0]);
    expect(colorAt(g, 2, 2)).toEqual([255, 0, 0]);
    expect(colorAt(g, 1, 1)).toEqual([255, 0, 0]);
  });
  test("checker with a negative phase origin stays periodic", () => {
    const g = grid(6, 2);
    fx(g, "detailing.pattern", {
      kind: "checker",
      tile_cm: [2, 1],
      colors: ["#FF0000", "#00FF00"],
      origin_cm: [-1, 0],
    });
    // floor((i+1)/2): i=0 -> 0 (A), i=1 -> 1 (B), i=2 -> 1 (B), i=3 -> 2 (A)
    expect([0, 1, 2, 3].map((i) => (colorAt(g, i, 0) as RGB)[0])).toEqual([
      255, 0, 0, 255,
    ]);
  });
  test("stripes: width/period/phase", () => {
    const g = grid(10, 1);
    fx(g, "detailing.pattern", {
      kind: "stripes",
      axis: "u",
      width_cm: 2,
      period_cm: 5,
      phase_cm: 1,
      color: "#FFFFFF",
    });
    expect(marks(g)).toEqual(["1,0", "2,0", "6,0", "7,0"]);
  });
  test("brick: odd rows are offset by half a brick, mortar marks its own color", () => {
    const g = grid(8, 4);
    fx(g, "detailing.pattern", {
      kind: "brick",
      brick_cm: [4, 2],
      mortar_cm: 1,
      colors: ["#FF0000", "#FFFFFF"],
    });
    const row = (j: number) =>
      [0, 1, 2, 3, 4, 5, 6, 7]
        .map((i) => ((colorAt(g, i, j) as RGB)[1] === 255 ? "m" : "b"))
        .join("");
    // Mortar line at the bottom of every course (y = 0) and a joint at the left of every brick (x = 0).
    expect(row(0)).toBe("mmmmmmmm");
    expect(row(1)).toBe("mbbbmbbb");
    expect(row(2)).toBe("mmmmmmmm");
    expect(row(3)).toBe("bbmbbbmb"); // odd course shifted by half a brick (2 cells)
  });
  test("rows pattern: top-down rows map to V up; dot inherits; unequal rows are rejected", () => {
    const g = grid(4, 3);
    fx(g, "detailing.pattern", {
      kind: "rows",
      rows: ["#..#", ".##."],
      symbols: { "#": "#FF0000" },
    });
    expect(marks(g)).toEqual(
      ["0,1", "3,1", "1,0", "2,0"].sort(
        (a, b) =>
          Number(a.split(",")[1]) - Number(b.split(",")[1]) ||
          Number(a.split(",")[0]) - Number(b.split(",")[0]),
      ),
    );
    expect(() =>
      fx(grid(4, 3), "detailing.pattern", {
        kind: "rows",
        rows: ["##", "#"],
        symbols: { "#": "#FF0000" },
      }),
    ).toThrow(/same length/);
  });
  test("non-cell-aligned lengths are refused, never rounded", () => {
    const g = grid(10, 10, 10);
    expect(() =>
      fx(g, "detailing.pattern", {
        kind: "fill",
        rect_cm: [5, 0, 20, 20],
        color: "#FFFFFF",
      }),
    ).toThrow(/not a whole number/);
  });
});

describe("variation, wear, crack and text", () => {
  test("hash variation: zero amplitude is identity; coordinate hash is order independent", () => {
    const a = grid(6, 6);
    fx(a, "detailing.variation", { seed: 3, amplitude: 0 });
    expect(marks(a)).toEqual([]);
    const forward: number[] = [];
    const reverse: number[] = [];
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) forward.push(cellHash(9, i, j));
    for (let j = 3; j >= 0; j--)
      for (let i = 3; i >= 0; i--) reverse.unshift(cellHash(9, i, j));
    expect(reverse).toEqual(forward);
    const b = grid(6, 6);
    fx(b, "detailing.variation", { seed: 3, amplitude: 40 });
    expect(new Set(b.cur.map((c) => (c as RGB)[0])).size).toBeGreaterThan(1);
  });
  test("wear: zero intensity and cells outside the radius are unchanged; center with intensity 1 is marked", () => {
    const g = grid(20, 20);
    fx(g, "detailing.wear", {
      seed: 1,
      intensity: 0,
      centers_cm: [[10, 10, 5]],
      darken: 50,
    });
    expect(marks(g)).toEqual([]);
    fx(g, "detailing.wear", {
      seed: 1,
      intensity: 1,
      centers_cm: [[10.5, 10.5, 5]],
      darken: 50,
    });
    expect(marks(g)).toContain("10,10");
    for (const m of marks(g)) {
      const [i, j] = m.split(",").map(Number) as [number, number];
      expect(Math.hypot(i + 0.5 - 10.5, j + 0.5 - 10.5)).toBeLessThan(5);
    }
  });
  test("crack: straight 4-move path is exactly [2,2]..[6,2]; width 3 gives 21 cells", () => {
    const base = {
      start: [2, 2],
      direction: "+u",
      length: 4,
      turn_probability: 0,
      branch_probability: 0,
      seed: 1,
      color: "#000000",
    };
    const g = grid(10, 10);
    fx(g, "detailing.crack", { ...base, width: 1 });
    expect(marks(g)).toEqual(["2,2", "3,2", "4,2", "5,2", "6,2"]);
    const w = grid(10, 10);
    fx(w, "detailing.crack", { ...base, width: 3 });
    expect(marks(w).length).toBe(21);
    const cols = new Set(marks(w).map((m) => Number(m.split(",")[0])));
    const rows = new Set(marks(w).map((m) => Number(m.split(",")[1])));
    expect([...cols].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([...rows].sort()).toEqual([1, 2, 3]);
  });
  test("crack: seeded branches repeat, stay in bounds, stay 4-connected and attach to the main path", () => {
    const p = {
      start: [5, 5],
      direction: "+u",
      length: 20,
      turn_probability: 0.3,
      branch_probability: 1,
      branch_max_length: 6,
      max_branches: 4,
      seed: 11,
      width: 1,
      color: "#000000",
    };
    const a = grid(16, 16);
    fx(a, "detailing.crack", p);
    const b = grid(16, 16);
    fx(b, "detailing.crack", p);
    expect(marks(a)).toEqual(marks(b));
    const cells = new Set(marks(a));
    expect(cells.size).toBeGreaterThan(6);
    // 4-connected: flood fill from the start reaches every mark.
    const seen = new Set<string>(["5,5"]);
    const todo = ["5,5"];
    while (todo.length) {
      const [i, j] = (todo.pop() as string).split(",").map(Number) as [
        number,
        number,
      ];
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const k = `${i + di},${j + dj}`;
        if (cells.has(k) && !seen.has(k)) {
          seen.add(k);
          todo.push(k);
        }
      }
    }
    expect(seen.size).toBe(cells.size);
    // Branches exist: more cells than the main path alone could cover.
    expect(cells.size).toBeGreaterThan(21);
  });
  test('text "A0" is 11x7: A top U1..3 at V6, bottom U0,4 at V0, gap at U5, 0 top U7..9', () => {
    const g = grid(16, 8);
    fx(g, "detailing.text", { text: "A0", color: "#FFFFFF" });
    const m = new Set(marks(g));
    for (const u of [1, 2, 3]) expect(m.has(`${u},6`)).toBe(true);
    for (const u of [0, 4]) expect(m.has(`${u},0`)).toBe(true);
    for (let j = 0; j < 7; j++) expect(m.has(`5,${j}`)).toBe(false);
    for (const u of [7, 8, 9]) {
      expect(m.has(`${u},6`)).toBe(true);
      expect(m.has(`${u},0`)).toBe(true);
    }
    expect(Math.max(...[...m].map((k) => Number(k.split(",")[0])))).toBe(10);
    expect(() =>
      fx(grid(16, 8), "detailing.text", { text: "a~", color: "#FFFFFF" }),
    ).toThrow(/no glyph/);
  });
});

describe("prepared appearance of the shop", () => {
  test("the wall patch covers only wall faces; opening cells stay uncovered; sign text lands inside the sign", async () => {
    const a = author(await repoRegistry(), {
      use: "assembly.shop.miniature",
      name: "shop",
    });
    expect(a.appearance.patches.length).toBe(2);
    const wall = a.appearance.report.find((r) =>
      r.region.endsWith("wall:front_surface"),
    );
    // 300x150 cells minus the 100x60 window (cm), per-cell coverage.
    expect(wall?.covered).toBe(300 * 150 - 100 * 60);
    expect(wall?.marked).toBe(wall?.covered);
    const sign = a.appearance.report.find((r) =>
      r.region.endsWith("sign_front"),
    );
    expect(sign?.covered).toBe(60 * 16);
    expect(sign?.marked).toBeGreaterThan(0);
    expect(a.appearance.bindings.every((b) => b.face === "south")).toBe(true);
  });
  test("faces resolve against the actual plan with exact corner coordinates", async () => {
    const a = author(await repoRegistry(), {
      use: "assembly.shop.miniature",
      name: "shop",
    });
    const c = compile(a.lowered.snapshot, { entries: a.lowered.entries });
    if (!c.ok || !a.wire) throw new Error("setup");
    const p = planRealization(c.model, {
      kind: "asset",
      id: a.lowered.assetId,
    });
    if (!p.ok) throw new Error("plan");
    const v = validateWire(a.wire);
    if (!v.ok) throw new Error(v.error);
    const r = resolveFaces(v.value, p.plan);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.faces.length).toBe(a.appearance.bindings.length);
    for (const f of r.faces) {
      expect(f.corners.size).toBe(4);
      for (const [s, t] of f.corners.values()) {
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(1);
      }
    }
    // The leftmost wall tile spans u=[0,100) cm of the 300 cm wide patch.
    const wallPatch = a.appearance.patches[0]?.id;
    const tiles = r.faces.filter((f) => f.patch === wallPatch);
    const ss = tiles.flatMap((f) => [...f.corners.values()].map((x) => x[0]));
    expect(Math.min(...ss)).toBe(0);
    expect(Math.max(...ss)).toBe(1);
  });
});

describe("wire contract", () => {
  const good = () => ({
    version: 1,
    patches: [
      {
        id: "p0",
        origin: [0, 0, 0],
        u: [1, 0, 0],
        v: [0, 1, 0],
        width: 2,
        height: 2,
        stepCm: 1,
        data: toBase64(new Uint8Array(16)),
      },
    ],
    bindings: [{ asset: "a", part: "p0", face: "south", patch: "p0" }],
  });
  test("a well-formed extension decodes to exact bytes", () => {
    const r = validateWire(good());
    expect(r.ok).toBe(true);
    expect(fromBase64(toBase64(new Uint8Array([1, 2, 3, 250])))).toEqual(
      new Uint8Array([1, 2, 3, 250]),
    );
  });
  test.each([
    [
      "version",
      (w: ReturnType<typeof good>) => ({ ...w, version: 2 }),
      /unsupported version/,
    ],
    [
      "extra field",
      (w: ReturnType<typeof good>) => ({ ...w, extra: 1 }),
      /unknown field/,
    ],
    [
      "short data",
      (w: ReturnType<typeof good>) => ({
        ...w,
        patches: [{ ...(w.patches[0] as object), data: "AAAA" }],
      }),
      /not 16 bytes/,
    ],
    [
      "bad base64",
      (w: ReturnType<typeof good>) => ({
        ...w,
        patches: [{ ...(w.patches[0] as object), data: `${"!".repeat(23)}=` }],
      }),
      /not 16 bytes/,
    ],
    [
      "duplicate id",
      (w: ReturnType<typeof good>) => ({
        ...w,
        patches: [w.patches[0], w.patches[0]],
      }),
      /duplicate patch id/,
    ],
    [
      "bad axis",
      (w: ReturnType<typeof good>) => ({
        ...w,
        patches: [{ ...(w.patches[0] as object), u: [1, 1, 0] }],
      }),
      /orthogonal signed axes/,
    ],
    [
      "parallel axes",
      (w: ReturnType<typeof good>) => ({
        ...w,
        patches: [{ ...(w.patches[0] as object), v: [1, 0, 0] }],
      }),
      /orthogonal/,
    ],
    [
      "huge",
      (w: ReturnType<typeof good>) => ({
        ...w,
        patches: [
          { ...(w.patches[0] as object), width: 100000, height: 100000 },
        ],
      }),
      /not within/,
    ],
    [
      "unknown patch",
      (w: ReturnType<typeof good>) => ({
        ...w,
        bindings: [{ asset: "a", part: "p0", face: "south", patch: "zz" }],
      }),
      /unknown patch/,
    ],
    [
      "bad face",
      (w: ReturnType<typeof good>) => ({
        ...w,
        bindings: [{ asset: "a", part: "p0", face: "front", patch: "p0" }],
      }),
      /face must be one of/,
    ],
    [
      "double binding",
      (w: ReturnType<typeof good>) => ({
        ...w,
        bindings: [w.bindings[0], w.bindings[0]],
      }),
      /twice/,
    ],
  ])("refuses %s", (_n, mutate, re) => {
    const r = validateWire(mutate(good()) as never);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(re as RegExp);
  });
  test("toWire round-trips patch data", async () => {
    const a = author(await repoRegistry(), {
      use: "assembly.shop.miniature",
      name: "shop",
    });
    const w = toWire(a.appearance, a.lowered.assetId);
    const v = validateWire(w);
    expect(v.ok).toBe(true);
    if (v.ok)
      expect(v.value.patches[0]?.rgba).toEqual(
        a.appearance.patches[0]?.rgba as Uint8Array,
      );
  });
});
