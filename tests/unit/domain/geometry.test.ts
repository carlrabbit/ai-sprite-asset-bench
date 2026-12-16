import { describe, expect, test } from "bun:test";
import {
  fill,
  type GeometryDef,
  geometry,
  include,
  material,
  mirror,
  type Operation,
  point,
  remove,
  repeat,
  replace,
  slices,
} from "../../../src/author/index";
import {
  bundle,
  cellKeys,
  codes,
  fails,
  geometryIn,
  keys,
  mutate,
  ok,
} from "./helpers";

const R = "rgb:#FF0000";
const G = "rgb:#00FF00";
const B = "rgb:#0000FF";
const Y = "rgb:#FFFF00";

type Size = [number, number, number];
const PALETTE = { A: "#FF0000", B: "#00FF00", C: "#0000FF", D: "#FFFF00" };

/** A 3 x 2 x 4 (non-cubic) geometry with palette A=red B=green C=blue D=yellow. */
const vol = (operations: Operation[], size: Size = [3, 2, 4]) =>
  geometry({ key: "g", size, cellCm: 10, palette: PALETTE, operations });
const g = (operations: Operation[], size?: Size) =>
  cellKeys(ok(bundle(vol(operations, size))), "g");

const a = material("a", "#FF0000");
const b = material("b", "#00FF00");
const ID_A = "main.ts#a";
const ID_B = "main.ts#b";
const box = (from: Size, to: Size) => ({ from, to });
const cm = (
  key: string,
  size: Size,
  operations: Operation[],
  extra: Partial<GeometryDef> = {},
) => geometry({ key, size, cellCm: 10, ...extra, operations });
const bad = (...operations: Operation[]) =>
  codes(fails(bundle(vol(operations))));

describe("slice orientation (asymmetric maps distinguish every axis)", () => {
  test("X slice: columns are +Z from 0, rows run from the top Y down", () => {
    // x = 1; width sizeZ = 4, height sizeY = 2. First row is y = 1.
    expect(g([slices("x", 1, "AB..\n..CD")])).toEqual(
      keys([1, 1, 0, R], [1, 1, 1, G], [1, 0, 2, B], [1, 0, 3, Y]),
    );
  });

  test("Y slice: columns are +X, rows are +Z from 0", () => {
    // y = 0; width sizeX = 3, height sizeZ = 4. First row is z = 0.
    expect(
      g([
        slices(
          "y",
          0,
          `
            ABC
            ...
            .D.
            A..
          `,
        ),
      ]),
    ).toEqual(
      keys(
        [0, 0, 0, R],
        [1, 0, 0, G],
        [2, 0, 0, B],
        [1, 0, 2, Y],
        [0, 0, 3, R],
      ),
    );
  });

  test("Z slice: columns are +X, rows run from the top Y down", () => {
    // z = 2; width sizeX = 3, height sizeY = 2.
    expect(g([slices("z", 2, "A.B\n.C.")])).toEqual(
      keys([0, 1, 2, R], [2, 1, 2, G], [1, 0, 2, B]),
    );
  });

  test("ranges are inclusive and write every index in the range", () => {
    expect(g([slices("z", [1, 2], "A..\n...")])).toEqual(
      keys([0, 1, 1, R], [0, 1, 2, R]),
    );
  });

  test("line endings and template indentation do not change the map", () => {
    const lf = "\n      A.B\n      .C.\n    ";
    const crlf = lf.replace(/\n/g, "\r\n");
    expect(g([slices("z", 2, crlf)])).toEqual(g([slices("z", 2, lf)]));
    expect(g([slices("z", 2, ["A.B", ".C."])])).toEqual(
      g([slices("z", 2, lf)]),
    );
  });
});

describe("operations in source order", () => {
  test("dots in a slice are empty writes (not no-ops); unspecified cells are untouched", () => {
    const r = material("r", "#FF0000");
    const geo = cm("g", [3, 1, 1], [fill(r), slices("z", 0, "A.A")], {
      palette: { A: "#00FF00" },
    });
    // x=1 becomes empty, x=0 and x=2 become green (overwritten)
    expect(cellKeys(ok(bundle(geo)), "g")).toEqual(
      keys([0, 0, 0, G], [2, 0, 0, G]),
    );
  });

  test("fill/point overwrite, remove empties, replace changes only matching materials", () => {
    const red = material("red", "#FF0000");
    const green = material("green", "#00FF00");
    const blue = material("blue", "#0000FF");
    const geo = cm(
      "g",
      [4, 1, 1],
      [
        fill(red, box([0, 0, 0], [1, 0, 0])),
        fill(green, box([2, 0, 0], [3, 0, 0])),
        point(blue, [1, 0, 0]),
        replace(green, blue, box([0, 0, 0], [2, 0, 0])),
        remove(box([3, 0, 0], [3, 0, 0])),
        remove(box([3, 0, 0], [3, 0, 0])),
      ],
    );
    // x0 red; x1 blue (point); x2 green->blue (inside replace range); x3 green but removed
    expect(cellKeys(ok(bundle(geo)), "g")).toEqual(
      keys(
        [0, 0, 0, "main.ts#red"],
        [1, 0, 0, "main.ts#blue"],
        [2, 0, 0, "main.ts#blue"],
      ),
    );
  });

  test("replace leaves empty cells and nonmatching materials alone, outside its region too", () => {
    const red = material("red", "#FF0000");
    const blue = material("blue", "#0000FF");
    const geo = cm(
      "g",
      [3, 1, 1],
      [
        point(red, [0, 0, 0]),
        point(red, [2, 0, 0]),
        replace(red, blue, box([0, 0, 0], [1, 0, 0])),
      ],
    );
    expect(cellKeys(ok(bundle(geo)), "g")).toEqual(
      keys([0, 0, 0, "main.ts#blue"], [2, 0, 0, "main.ts#red"]),
    );
  });

  test("slice overlap: later dots erase earlier content, later letters overwrite", () => {
    expect(
      g([slices("z", 0, "AAA"), slices("z", 0, ".B.")], [3, 1, 1]),
    ).toEqual(keys([1, 0, 0, G]));
  });
});

describe("include, repeat and mirror use snapshots and cell indices", () => {
  test("include copies occupied cells at a nonzero offset, ignores source origin, keeps existing cells under source empties", () => {
    const unit = cm("unit", [2, 1, 1], [point(a, [1, 0, 0])], {
      originCm: [500, 500, 500],
    });
    const big = cm("big", [4, 3, 2], [fill(b), include(unit, [1, 2, 1])]);
    const model = ok(bundle(big));
    const cells = cellKeys(model, "big");
    expect(cells).toHaveLength(24);
    expect(cells).toContain(`2,2,1=${ID_A}`); // unit cell (1,0,0) + offset (1,2,1)
    expect(cells).toContain(`1,2,1=${ID_B}`); // the unit's empty cell leaves the existing cell untouched
    expect(cells.filter((c) => c.endsWith("#a"))).toHaveLength(1);
    // origin of the source did not shift indices, and the destination origin stays its own
    expect(geometryIn(model, "big").origin).toEqual([0, 0, 0]);
  });

  test("repeat copies from a snapshot of the region, later copies win", () => {
    const geo = cm(
      "g",
      [6, 1, 1],
      [
        point(a, [0, 0, 0]),
        point(b, [1, 0, 0]),
        repeat(box([0, 0, 0], [1, 0, 0]), [1, 0, 0], 2),
      ],
    );
    // snapshot {a@0, b@1}: copy1 -> a@1,b@2 ; copy2 -> a@2,b@3. In-place copying would give a@3.
    expect(cellKeys(ok(bundle(geo)), "g")).toEqual(
      keys([0, 0, 0, ID_A], [1, 0, 0, ID_A], [2, 0, 0, ID_A], [3, 0, 0, ID_B]),
    );
  });

  test("repeat count 0 is a no-op; the source region is not cleared", () => {
    const geo = cm(
      "g",
      [3, 1, 1],
      [point(a, [0, 0, 0]), repeat(box([0, 0, 0], [0, 0, 0]), [1, 0, 0], 0)],
    );
    expect(cellKeys(ok(bundle(geo)), "g")).toEqual(keys([0, 0, 0, ID_A]));
  });

  test("mirror snapshots the region: destination index = 2p - 1 - source", () => {
    const swap = (at: number) =>
      cellKeys(
        ok(
          bundle(
            cm(
              "g",
              [4, 1, 1],
              [
                point(a, [0, 0, 0]),
                point(b, [1, 0, 0]),
                mirror(box([0, 0, 0], [1, 0, 0]), "x", at),
              ],
            ),
          ),
        ),
        "g",
      );
    // p = 1: 0 <-> 1 swap in place. In-place copying would leave a at both cells.
    expect(swap(1)).toEqual(keys([0, 0, 0, ID_B], [1, 0, 0, ID_A]));
    // p = 2: dest = 3 - src, no overlap; the source is not cleared
    expect(swap(2)).toEqual(
      keys([0, 0, 0, ID_A], [1, 0, 0, ID_B], [2, 0, 0, ID_B], [3, 0, 0, ID_A]),
    );
    // p = 1.5 (half-integer): dest = 2 - src; b maps onto itself, a lands at 2
    expect(swap(1.5)).toEqual(
      keys([0, 0, 0, ID_A], [1, 0, 0, ID_B], [2, 0, 0, ID_A]),
    );
  });

  test("mirror works along y and z too", () => {
    const cell = box([0, 0, 0], [0, 0, 0]);
    const make = (...ops: Operation[]) =>
      cm("g", [1, 3, 3], [point(a, [0, 0, 0]), ...ops]);
    // y: 2*3-1-0 = 5 is outside size 3 -> error; use p=1.5 instead
    expect(
      codes(fails(bundle(make(mirror(cell, "y", 3), mirror(cell, "z", 3))))),
    ).toEqual(["geometry.out-of-bounds"]);
    const good = make(
      mirror(cell, "y", 1.5),
      mirror(box([0, 0, 0], [0, 2, 0]), "z", 1.5),
    );
    // y: 0 -> 2 ; then z: (0,0,0)->(0,0,2) and (0,2,0)->(0,2,2)
    expect(cellKeys(ok(bundle(good)), "g")).toEqual(
      keys([0, 0, 0, ID_A], [0, 2, 0, ID_A], [0, 0, 2, ID_A], [0, 2, 2, ID_A]),
    );
  });
});

describe("materials and metric grids", () => {
  test("distinct materials with equal colors keep distinct identities; equal literals share one", () => {
    const one = material("one", "#AA00BB");
    const two = material("two", "#aa00bb");
    const geo = cm("g", [4, 1, 1], [slices("z", 0, "ABCD")], {
      palette: { A: one, B: two, C: "#aa00bb", D: "#AA00BB" },
    });
    expect(geometryIn(ok(bundle(geo)), "g").volume?.materialCounts()).toEqual(
      new Map([
        ["main.ts#one", 1],
        ["main.ts#two", 1],
        ["rgb:#AA00BB", 2],
      ]),
    );
  });

  test("cell size, dimensions and origin are independent of each other", () => {
    const geo = cm("g", [4, 2, 1], [fill(a)], { originCm: [25, -50, 100] });
    const resolved = geometryIn(ok(bundle(geo)), "g");
    expect(resolved.size).toEqual([4, 2, 1]);
    expect(resolved.physicalSize).toEqual([0.4, 0.2, 0.1]);
    expect(resolved.origin).toEqual([0.25, -0.5, 1]);
    const bounds = resolved.volume?.cellBounds(1, 0, 0);
    for (const [got, want] of [
      [bounds?.min, [0.1 - 0.25, 0.5, -1]],
      [bounds?.max, [0.2 - 0.25, 0.1 + 0.5, -1 + 0.1]],
    ] as const)
      for (let i = 0; i < 3; i++)
        expect(got?.[i] as number).toBeCloseTo(want[i] as number, 12);
  });

  test("only 1, 10 and 100 cm cells and integer origins are representable", () => {
    const base = bundle(cm("g", [1, 1, 1], [fill(a)]));
    for (const patch of [
      { cellCm: 25 },
      { cellCm: 0 },
      { originCm: [0.5, 0, 0] },
    ])
      expect(
        codes(
          fails(mutate(base, (d) => Object.assign(d<"geometry">("g"), patch))),
        ),
      ).toEqual(["bundle.invalid"]);
  });

  test("palettes reserve the dot", () => {
    const geo = cm("g", [1, 1, 1], [], { palette: { ".": "#FFFFFF" } });
    expect(codes(fails(bundle(geo)))).toEqual(["geometry.palette-dot"]);
  });
});

describe("illegal geometry is rejected, never clipped or resampled", () => {
  test("include with a different cell size", () => {
    const s = geometry({
      key: "s",
      size: [1, 1, 1],
      cellCm: 1,
      operations: [],
    });
    const d = fails(bundle(cm("g", [2, 2, 2], [include(s)])));
    expect(codes(d)).toEqual(["geometry.include-density"]);
    expect(d[0]).toMatchObject({ phase: "evaluate", declaration: "main.ts#g" });
    expect(d[0]?.expected).not.toBe(d[0]?.actual);
  });

  test("include that does not fit, including negative offsets", () => {
    const s = cm("s", [2, 1, 1], []);
    const at = (p: Size) => bundle(cm("g", [3, 1, 1], [include(s, p)]));
    expect(codes(fails(at([2, 0, 0])))).toEqual(["geometry.include-fit"]);
    expect(codes(fails(at([-1, 0, 0])))).toEqual(["geometry.include-fit"]);
    expect(codes(fails(at([0, 1, 0])))).toEqual(["geometry.include-fit"]);
    expect(ok(at([1, 0, 0]))).toBeDefined();
  });

  test("reversed ranges, out-of-volume regions and points", () => {
    expect(bad(fill(a, box([2, 0, 0], [1, 0, 0])))).toEqual([
      "geometry.region-order",
    ]);
    expect(bad(fill(a, box([0, 0, 0], [3, 0, 0])))).toEqual([
      "geometry.out-of-bounds",
    ]);
    expect(bad(fill(a, box([-1, 0, 0], [0, 0, 0])))).toEqual([
      "geometry.out-of-bounds",
    ]);
    expect(bad(point(a, [0, 2, 0]))).toEqual(["geometry.out-of-bounds"]);
    expect(bad(slices("z", [3, 2], "...\n..."))).toEqual([
      "geometry.slice-range",
    ]);
    expect(bad(slices("z", 4, "...\n..."))).toEqual(["geometry.out-of-bounds"]);
    expect(bad(slices("z", -1, "...\n..."))).toEqual([
      "geometry.out-of-bounds",
    ]);
  });

  test("wrong map dimensions on every axis; unknown palette symbols", () => {
    expect(bad(slices("x", 0, "...."))).toEqual(["geometry.map-height"]);
    expect(bad(slices("x", 0, "...\n..."))).toEqual(["geometry.map-width"]);
    expect(bad(slices("y", 0, "...\n..."))).toEqual(["geometry.map-height"]);
    expect(bad(slices("z", 0, "....\n...."))).toEqual(["geometry.map-width"]);
    const sym = fails(bundle(vol([slices("z", 0, ".Q.\n...")])));
    expect(sym[0]).toMatchObject({
      code: "geometry.unknown-symbol",
      phase: "evaluate",
      declaration: "main.ts#g",
    });
  });

  test("bad size, repeat count and mirror coordinate", () => {
    expect(codes(fails(bundle(cm("g", [0, 1, 1], []))))).toEqual([
      "geometry.size",
    ]);
    const cell = box([0, 0, 0], [0, 0, 0]);
    expect(bad(repeat(cell, [1, 0, 0], -1))).toEqual(["geometry.repeat-count"]);
    expect(bad(repeat(cell, [1, 0, 0], 3))).toEqual(["geometry.out-of-bounds"]);
    expect(bad(mirror(cell, "x", 0.25))).toEqual([
      "geometry.mirror-coordinate",
    ]);
    expect(bad(mirror(box([0, 0, 0], [1, 0, 0]), "x", 0.5))).toEqual([
      "geometry.out-of-bounds",
    ]);
  });

  test("a failing operation reports its declaration, member and expected/actual ranges", () => {
    const d = fails(
      bundle(cm("g", [1, 1, 1], [fill(a, box([0, 0, 0], [5, 0, 0]))])),
    );
    expect(d[0]).toMatchObject({
      phase: "evaluate",
      code: "geometry.out-of-bounds",
      declaration: "main.ts#g",
      member: "fill",
      expected: "0..0",
      actual: "0..5",
    });
  });
});
