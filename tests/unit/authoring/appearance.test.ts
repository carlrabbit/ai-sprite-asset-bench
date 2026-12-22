import { describe, expect, test } from "bun:test";
import { type ModelSpec, model } from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import {
  applyCell,
  EFFECTS,
  type Grid,
  newGrid,
  type RGB,
} from "../../../src/authoring/effects";
import { resolveFaces } from "../../../src/authoring/faces";
import {
  encodeCells,
  listEntry,
  MAX_EXACT_TABLE_INTEGER,
  type MappedLayer,
  maxFaceSpanCm,
  type Packed,
  packLayers,
  sampleLayers,
} from "../../../src/authoring/regional";
import { cellHash } from "../../../src/authoring/rng";
import {
  fromBase64,
  toBase64,
  toWire,
  validateWire,
} from "../../../src/authoring/wire";
import { compileBundle } from "../../../src/domain";
import { prepareDetail } from "../../../src/plugin/detail";
import { planRealization } from "../../../src/realize/plan";
import { detailAt, must, repoRegistry } from "./helpers";

const BASE: RGB = [100, 100, 100];
function grid(w: number, h: number, step = 1): Grid {
  return newGrid(w, h, step);
}
const marks = (g: Grid): string[] => {
  const out: string[] = [];
  for (let j = 0; j < g.height; j++)
    for (let i = 0; i < g.width; i++)
      if (g.marked[j * g.width + i]) out.push(`${i},${j}`);
  return out;
};
/** The color a surface of BASE shows at the cell after the effect ran on the prepared lattice. */
const colorAt = (g: Grid, i: number, j: number): RGB | null =>
  applyCell(g, j * g.width + i, BASE);
const fx = (g: Grid, name: string, p: Record<string, unknown>) =>
  (
    EFFECTS[name as keyof typeof EFFECTS] as (
      g: Grid,
      p: never,
      at: string,
    ) => unknown
  )(g, p as never, "t");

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
    expect(
      new Set(Array.from({ length: 36 }, (_, k) => applyCell(b, k, BASE)[0]))
        .size,
    ).toBeGreaterThan(1);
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

// ---- localized appearance: independent hand-computed oracles ---------------------------------------

type Effect = NonNullable<ModelSpec["effects"]>[number];
type Color = [number, number, number];
const WALL_BASE: Color = [0xb0, 0xa0, 0x90];
const COARSE: Color = [0xd0, 0xa0, 0x40];
const MARK: Color = [0x60, 0x30, 0x20];
/** Asymmetric "F" in the 20 x 30 cm fine region, cell (i right, j up). */
const isF = (i: number, j: number): boolean =>
  (i >= 2 && i < 4 && j >= 3 && j < 27) ||
  (i >= 4 && i < 16 && j >= 23 && j < 27) ||
  (i >= 4 && i < 10 && j >= 13 && j < 17);
const surface = (
  id: string,
  positionCm: [number, number, number],
  sizeCm: [number, number],
  stepCm: 1 | 10,
  rotation?: [number, number, number],
  targets = ["wall"],
) => ({
  id,
  kind: "planar_region" as const,
  role: "exterior_surface",
  positionCm,
  sizeCm,
  stepCm,
  targets,
  ...(rotation ? { rotation } : {}),
});
const fill = (region: string, color: string, rect?: number[]): Effect => ({
  region,
  use: "detailing.pattern",
  parameters: { kind: "fill", color, ...(rect ? { rect_cm: rect } : {}) },
});
const block = (key: string, size: [number, number, number], x = 0) => ({
  key,
  use: "model.block",
  parameters: { size_cm: size, material: "#B0A090" },
  positionCm: [x, 0, 0] as [number, number, number],
});
const built = async (spec: ModelSpec) =>
  author(await repoRegistry(), {
    use: model({ key: "m", ...spec }),
    name: "m",
  });

/** Coarse 6x6 cells @10 cm, asymmetric mark 20x30 @1 cm, color-dependent wear 10x10 @1 cm. */
const wallSpec = (
  reverse: boolean,
  size: [number, number] = [500, 300],
): ModelSpec => {
  const effects: Effect[] = [
    fill("coarse", "#D0A040", [0, 0, 40, 60]),
    {
      region: "fine",
      use: "detailing.pattern",
      parameters: {
        kind: "rows",
        rows: Array.from({ length: 30 }, (_, row) =>
          Array.from({ length: 20 }, (_, i) =>
            isF(i, 29 - row) ? "#" : ".",
          ).join(""),
        ),
        symbols: { "#": "#603020" },
      },
    },
    {
      region: "shade",
      use: "detailing.wear",
      parameters: {
        seed: 1,
        intensity: 1,
        centers_cm: [[5, 5, 1000000000]],
        darken: 32,
      },
    },
  ];
  return {
    regions: [
      surface("coarse", [150, 110, 10], [60, 60], 10),
      surface("fine", [180, 120, 10], [20, 30], 1),
      surface("shade", [185, 125, 10], [10, 10], 1),
    ],
    children: [block("wall", [size[0], size[1], 10])],
    effects: reverse ? [...effects].reverse() : effects,
  };
};
const wallExpected = (reverse: boolean, U: number, V: number): Color => {
  const inCoarse = U >= 150 && U < 190 && V >= 110 && V < 170;
  const inF =
    U >= 180 &&
    U < 200 &&
    V >= 120 &&
    V < 150 &&
    isF(Math.floor(U - 180), Math.floor(V - 120));
  const inShade = U >= 185 && U < 195 && V >= 125 && V < 135;
  const dark = (c: Color): Color => [c[0] - 32, c[1] - 32, c[2] - 32];
  let c = WALL_BASE;
  if (reverse) {
    if (inShade) c = dark(c);
    if (inF) c = MARK;
    if (inCoarse) c = COARSE;
  } else {
    if (inCoarse) c = COARSE;
    if (inF) c = MARK;
    if (inShade) c = dark(c);
  }
  return c;
};

describe("localized appearance", () => {
  test.each([false, true])(
    "a 5 x 3 m wall stores 736 region cells and folds them in authored order (reverse %p)",
    async (reverse) => {
      for (const size of [
        [500, 300],
        [1000, 600],
      ] as [number, number][]) {
        const a = await built(wallSpec(reverse, size));
        expect(a.appearance.report.totals).toEqual({
          layers: 3,
          cells: 6 * 6 + 20 * 30 + 10 * 10,
          bytes: 736 * 4,
          boundFaces: 1,
        });
        const [face] = a.appearance.bindings;
        expect(face?.face).toBe("south");
        const layers = must(face, "the wall face").layers.map((m) => ({
          ...must(
            a.appearance.layers.find((l) => l.id === m.layer),
            m.layer,
          ),
          ...m,
        }));
        const wrong: string[] = [];
        for (let U = 140.5; U < 215; U += 1)
          for (let V = 105.5; V < 175; V += 1) {
            const got = sampleLayers(layers, [U, V, 10], WALL_BASE);
            const want = wallExpected(reverse, U, V);
            if (got.join() !== want.join()) wrong.push(`${U},${V}`);
          }
        expect(wrong).toEqual([]);
        // Outside every region the base material is inherited.
        expect(sampleLayers(layers, [5, 5, 10], WALL_BASE)).toEqual(WALL_BASE);
      }
    },
  );

  test("signed offsets saturate and unmarked cells inherit", () => {
    const g = newGrid(3, 1, 1);
    g.marked.set([2, 2, 0]);
    g.delta.set([300, -300, 0]);
    const layer = {
      id: "l",
      region: "r",
      origin: [0, 0, 0],
      u: [1, 0, 0],
      v: [0, 1, 0],
      width: 3,
      height: 1,
      stepCm: 1,
      cells: encodeCells(g),
    } as const;
    const at = (x: number) => sampleLayers([layer], [x, 0.5, 0], BASE);
    expect(at(0.5)).toEqual([255, 255, 255]);
    expect(at(1.5)).toEqual([0, 0, 0]);
    expect(at(2.5)).toEqual(BASE);
    expect(at(3)).toEqual(BASE); // half-open
  });

  test("a region crossing a seam binds both faces; a partly covered face keeps its own binding", async () => {
    const a = await built({
      regions: [
        surface("band", [90, 10, 10], [20, 10], 1, undefined, ["a", "b"]),
      ],
      children: [block("a", [100, 50, 10]), block("b", [100, 50, 10], 100)],
      effects: [fill("band", "#603020")],
    });
    expect(a.appearance.report.totals).toMatchObject({
      cells: 200,
      boundFaces: 2,
    });
    const parts = a.appearance.bindings.map((b) => b.part);
    expect(new Set(parts).size).toBe(2);
    const sample = (x: number) =>
      parts.map((p) => detailAt(a, p, "south", [x, 15, 10])).filter(Boolean);
    expect(sample(95)).toEqual(["603020"]);
    expect(sample(105)).toEqual(["603020"]);
    expect(sample(115)).toEqual([]);
  });

  test("a turned region maps U along its own signed axis", async () => {
    const a = await built({
      regions: [
        surface("side", [10, 0, 100], [100, 50], 10, [0, 90, 0], ["post"]),
      ],
      children: [block("post", [10, 50, 100])],
      effects: [fill("side", "#603020", [0, 0, 20, 10])],
    });
    const part = must(a.appearance.bindings[0], "binding").part;
    // U runs toward -z from z = 100: cm 80..100 are marked, cm 0..80 inherit.
    expect(detailAt(a, part, "east", [10, 5, 95])).toBe("603020");
    expect(detailAt(a, part, "east", [10, 5, 75])).toBeNull();
    expect(detailAt(a, part, "east", [10, 15, 95])).toBeNull();
  });

  test("bindings resolve on every instance with exact rest corners and are refused when invalid", async () => {
    const a = await built(wallSpec(false));
    const v = validateWire(must(a.wire, "wire"));
    if (!v.ok) throw new Error(v.error);
    const inst = must(a.plan.instances[0], "instance");
    const two = {
      ...a.plan,
      instances: [inst, { ...inst, name: "second" }],
    };
    const r = resolveFaces(v.value, two);
    if (!r.ok) throw new Error(r.error);
    expect(r.faces.map((f) => f.instance)).toEqual([inst.name, "second"]);
    expect([...must(r.faces[0], "face").rect.corners.values()].sort()).toEqual([
      [0, 0, 10],
      [0, 300, 10],
      [500, 0, 10],
      [500, 300, 10],
    ]);
    const binding = must(v.value.bindings[0], "binding");
    const bad = (change: object) =>
      resolveFaces(
        { ...v.value, bindings: [{ ...binding, ...change }] },
        a.plan,
      );
    for (const [change, re] of [
      [{ asset: "nope" }, /not part of the realized target/],
      [{ part: "nope" }, /has no part/],
      [{ box: 9 }, /has no box/],
      [{ face: "north" }, /not on the plane/],
    ] as const) {
      const refused = bad(change);
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.error).toMatch(re);
    }
  });

  test("an effect that touches no targeted face is refused", async () => {
    await expect(
      built({
        regions: [surface("off", [0, 0, 500], [10, 10], 1, undefined, ["a"])],
        children: [block("a", [10, 10, 10])],
        effects: [fill("off", "#FF0000")],
      }),
    ).rejects.toThrow(/covers no face/);
  });

  test("pools hold each layer's own cells and each face list in order", () => {
    const layer = (id: string, width: number) => ({
      id,
      region: id,
      origin: [7, 0, 0] as const,
      u: [1, 0, 0] as const,
      v: [0, 1, 0] as const,
      width,
      height: 1,
      stepCm: 1,
      cells: new Uint8Array(width * 4).fill(width),
    });
    const layers = [layer("a", 3), layer("b", 2)];
    const packed = packLayers(
      layers,
      [
        [
          listEntry(0, layers[0] as MappedLayer, [6, 0, 0]),
          listEntry(1, layers[1] as MappedLayer, [9, 0, 0]),
        ],
      ],
      64,
    );
    if (!packed.ok) throw new Error(packed.error);
    const pool = must(packed.value.pools[0], "pool");
    expect([...pool.cells.slice(0, 20)]).toEqual([
      ...new Array(12).fill(3),
      ...new Array(8).fill(2),
    ]);
    expect(packed.value.lists).toEqual([{ pool: 0, start: 4, count: 2 }]);
    // entries: layer, the face anchor in the layer's U and V, then the axis codes (+x, +y)
    expect([...pool.table.slice(16, 24)]).toEqual([0, -1, 0, 12, 1, 2, 0, 12]);
    expect([...pool.table.slice(0, 4)]).toEqual([3, 1, 1, 0]);
  });
});

/** The detail shader's addressing over a packed pool, with 32-bit face-local coordinates. */
function samplePool(
  packed: Packed,
  list: number,
  local: readonly [number, number, number],
  base: RGB,
): RGB {
  const ref = must(packed.lists[list], "list");
  const pool = must(packed.pools[ref.pool], "pool");
  const texel = (i: number) => [...pool.table.slice(i * 4, i * 4 + 4)];
  const at = local.map(Math.fround);
  const along = (code: number) =>
    (code % 2 === 0 ? 1 : -1) * (at[Math.floor(code / 2)] as number);
  let color = base;
  for (let n = 0; n < ref.count; n++) {
    const [layer, su, sv, axes] = texel(ref.start + n) as [
      number,
      number,
      number,
      number,
    ];
    const [w, h, size] = texel(layer * 2) as [number, number, number];
    const [x, y] = texel(layer * 2 + 1) as [number, number];
    const iu = su + Math.floor(along(axes % 6));
    const iv = sv + Math.floor(along(Math.floor(axes / 6)));
    if (iu < 0 || iv < 0 || iu >= w * size || iv >= h * size) continue;
    const index = x + Math.floor(iv / size) * w + Math.floor(iu / size);
    const o =
      ((y + Math.floor(index / pool.cellsWidth)) * pool.cellsWidth +
        (index % pool.cellsWidth)) *
      4;
    if (pool.cells[o + 3] === 255)
      color = [...pool.cells.slice(o, o + 3)] as unknown as RGB;
  }
  return color;
}

describe("face-local addressing", () => {
  const RED: RGB = [200, 0, 0];
  const GREEN: RGB = [0, 200, 0];
  /** 2 x 2 cm: red column then green column along U. */
  const two = (
    origin: [number, number, number],
    u: [number, number, number],
  ): MappedLayer => ({
    id: "l",
    region: "r",
    origin,
    u,
    v: [0, 1, 0],
    width: 2,
    height: 2,
    stepCm: 1,
    cells: new Uint8Array([RED, GREEN, RED, GREEN].flatMap((c) => [...c, 255])),
  });
  const FAR = 2 ** 23 + 17;
  test.each([
    ["at the origin", 0, 1],
    ["far from the origin", FAR, 1],
    ["with the face reaching past 2^23", 2 ** 23 - 1, 1],
    ["far on the negative side", -FAR, 1],
    ["along a reversed axis", FAR, -1],
  ])("samples %s like the reference fold", (_n, x, sign) => {
    const layer = two([sign > 0 ? x : x + 2, 0, 0], [sign, 0, 0]);
    const packed = packLayers([layer], [[listEntry(0, layer, [x, 0, 0])]], 64);
    if (!packed.ok) throw new Error(packed.error);
    for (const at of [0.5, 1.5]) {
      const want = at < 1 === sign > 0 ? RED : GREEN;
      expect(sampleLayers([layer], [x + at, 0.5, 0], BASE)).toEqual(want);
      expect(samplePool(packed.value, 0, [at, 0.5, 0], BASE)).toEqual(want);
    }
    expect(samplePool(packed.value, 0, [2.5, 0.5, 0], BASE)).toEqual(BASE);
  });

  test("cell rows wrap inside the cell texture", () => {
    const layers = [two([0, 0, 0], [1, 0, 0]), two([0, 0, 0], [1, 0, 0])];
    const packed = packLayers(
      layers,
      [
        [
          listEntry(0, layers[0] as MappedLayer, [0, 0, 0]),
          listEntry(1, layers[1] as MappedLayer, [-2, 0, 0]),
        ],
      ],
      5,
    );
    if (!packed.ok) throw new Error(packed.error);
    expect(packed.value.pools[0]?.cellsWidth).toBe(3);
    // the second list entry starts 2 cm left of the layer, its cells straddle a texture row
    expect(samplePool(packed.value, 0, [3.5, 1.5, 0], BASE)).toEqual(GREEN);
    expect(samplePool(packed.value, 0, [2.5, 1.5, 0], BASE)).toEqual(RED);
  });

  test("only integers a float texel holds exactly are encoded", () => {
    expect(Math.fround(MAX_EXACT_TABLE_INTEGER)).toBe(MAX_EXACT_TABLE_INTEGER);
    expect(Math.fround(MAX_EXACT_TABLE_INTEGER + 1)).not.toBe(
      MAX_EXACT_TABLE_INTEGER + 1,
    );
    const layer = two([0, 0, 0], [1, 0, 0]);
    const pack = (l: MappedLayer, anchorX: number) =>
      packLayers([l], [[listEntry(0, l, [anchorX, 0, 0])]], 64);
    expect(pack(layer, MAX_EXACT_TABLE_INTEGER).ok).toBe(true);
    const off = pack(layer, MAX_EXACT_TABLE_INTEGER + 1);
    expect(off.ok ? "" : off.error).toMatch(/addresses exactly/);
    const wide = pack({ ...layer, stepCm: 2 ** 23 + 1 }, 0);
    expect(wide.ok ? "" : wide.error).toMatch(/spans/);
    expect([maxFaceSpanCm(1), maxFaceSpanCm(100)]).toEqual([2 ** 21, 2 ** 24]);
  });

  test("a translated model binds and samples its faces like the one at the origin", async () => {
    const reg = await repoRegistry();
    for (const x of [0, FAR]) {
      const a = author(reg, {
        use: model({
          key: "t",
          regions: [
            {
              id: "f",
              kind: "planar_region",
              role: "exterior_surface",
              positionCm: [x, 0, 2],
              sizeCm: [2, 2],
              stepCm: 1,
              targets: ["b"],
            },
          ],
          children: [
            {
              key: "b",
              use: "model.block",
              parameters: { size_cm: [2, 2, 2], material: "#808080" },
              positionCm: [x, 0, 0],
            },
          ],
          effects: [
            {
              region: "f",
              use: "detailing.pattern",
              parameters: {
                kind: "fill",
                rect_cm: [1, 0, 2, 2],
                color: "#00C800",
              },
            },
          ],
        }),
        name: "t",
      });
      const compiled = compileBundle(a.lowered.bundle);
      if (!compiled.ok) throw new Error("setup");
      const plan = planRealization(compiled.model, {
        kind: "asset",
        id: a.lowered.assetId,
      });
      if (!plan.ok) throw new Error("setup");
      const prepared = prepareDetail(a.wire, plan.plan, {
        maxDimension: 16384,
      });
      if (!prepared.ok) throw new Error(prepared.error);
      const { state } = prepared;
      const [face] = [...state.cubes.values()].flat();
      expect(face?.anchor).toEqual([0, 0, 2]);
      const sample = (at: number) =>
        samplePool(state.packed, face?.list ?? -1, [at, 0.5, 0], BASE);
      expect([sample(0.5), sample(1.5)]).toEqual([BASE, GREEN]);
    }
  });
});

describe("wire contract", () => {
  const good = () => ({
    version: 3,
    layers: [
      {
        id: "l0",
        region: "r",
        width: 2,
        height: 2,
        stepCm: 1,
        data: toBase64(new Uint8Array(16)),
      },
    ],
    bindings: [
      {
        asset: "a",
        part: "p0",
        box: 0,
        face: "south",
        layers: [mapping()],
      },
    ],
  });
  const mapping = () => ({
    layer: "l0",
    origin: [0, 0, 0],
    u: [1, 0, 0],
    v: [0, 1, 0],
  });
  const mappedWith = (w: Good, change: object) =>
    bindingWith(w, { layers: [{ ...mapping(), ...change }] });
  type Good = ReturnType<typeof good>;
  const layerWith = (w: Good, change: object) => ({
    ...w,
    layers: [{ ...(w.layers[0] as object), ...change }],
  });
  const bindingWith = (w: Good, change: object) => ({
    ...w,
    bindings: [{ ...(w.bindings[0] as object), ...change }],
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
      "the previous protocol",
      (w: Good) => ({ ...w, version: 1 }),
      /unsupported version/,
    ],
    ["extra field", (w: Good) => ({ ...w, extra: 1 }), /unknown field/],
    [
      "short data",
      (w: Good) => layerWith(w, { data: "AAAA" }),
      /not 16 bytes|not valid base64/,
    ],
    [
      "bad base64",
      (w: Good) => layerWith(w, { data: `${"!".repeat(23)}=` }),
      /not 16 bytes/,
    ],
    [
      "duplicate id",
      (w: Good) => ({ ...w, layers: [w.layers[0], w.layers[0]] }),
      /duplicate layer id/,
    ],
    [
      "bad axis",
      (w: Good) => mappedWith(w, { u: [1, 1, 0] }),
      /orthogonal signed axes/,
    ],
    [
      "parallel axes",
      (w: Good) => mappedWith(w, { v: [1, 0, 0] }),
      /orthogonal/,
    ],
    [
      "huge",
      (w: Good) => layerWith(w, { width: 100000, height: 100000 }),
      /not a representable cell grid/,
    ],
    [
      "unknown layer",
      (w: Good) => mappedWith(w, { layer: "zz" }),
      /unknown layer/,
    ],
    [
      "repeated layer",
      (w: Good) => bindingWith(w, { layers: [mapping(), mapping()] }),
      /layer order/,
    ],
    [
      "fractional origin",
      (w: Good) => mappedWith(w, { origin: [0.5, 0, 0] }),
      /integer triples/,
    ],
    [
      "unsafe origin",
      (w: Good) => mappedWith(w, { origin: [2 ** 60, 0, 0] }),
      /integer triples/,
    ],
    [
      "extra mapping field",
      (w: Good) => mappedWith(w, { scale: 2 }),
      /unknown field/,
    ],
    [
      "bad face",
      (w: Good) => bindingWith(w, { face: "front" }),
      /face must be one of/,
    ],
    [
      "double binding",
      (w: Good) => ({ ...w, bindings: [w.bindings[0], w.bindings[0]] }),
      /twice/,
    ],
  ])("refuses %s", (_n, mutate, re) => {
    const r = validateWire(mutate(good()) as never);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(re as RegExp);
  });
  test("toWire round-trips layer cells and bindings", async () => {
    const a = author(await repoRegistry(), {
      use: "assembly.shop.miniature",
      name: "shop",
    });
    const w = toWire(a.appearance, a.lowered.assetId);
    const v = validateWire(JSON.parse(JSON.stringify(w)));
    if (!v.ok) throw new Error(v.error);
    expect(v.value.layers).toEqual([...a.appearance.layers]);
    expect(v.value.bindings.length).toBe(a.appearance.bindings.length);
    // The shop wall is merged boxes around a window: only real faces are bound.
    const r = resolveFaces(v.value, a.plan);
    if (!r.ok) throw new Error(r.error);
    expect(r.faces.length).toBe(a.appearance.bindings.length);
    expect(r.faces.every((f) => f.face === "south")).toBe(true);
  });
});
