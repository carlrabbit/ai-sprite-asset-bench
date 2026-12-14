import { describe, expect, test } from "bun:test";
import { cellKeys, codes, dedent, fails, geometry, keys, ok } from "./helpers";

const R = "rgb:#FF0000";
const G = "rgb:#00FF00";
const B = "rgb:#0000FF";
const Y = "rgb:#FFFF00";

/** A 3 x 2 x 4 (non-cubic) geometry with palette A=red B=green C=blue D=yellow plus body lines. */
function vol(body: string, size = "3 2 4"): Record<string, string> {
  return {
    "main.voxel": `geometry g\n    size ${size}\n    density 4\n    palette\n        A #FF0000\n        B #00FF00\n        C #0000FF\n        D #FFFF00\n${body}`,
  };
}
const g = (body: string, size?: string) =>
  cellKeys(ok(vol(body, size)), "main.voxel#g");

describe("slice orientation (asymmetric maps distinguish every axis)", () => {
  test("X slice: columns are +Z from 0, rows run from the top Y down", () => {
    // x = 1; width sizeZ = 4, height sizeY = 2. First row is y = 1.
    expect(
      g("    slices x\n        1\n            AB..\n            ..CD\n"),
    ).toEqual(keys([1, 1, 0, R], [1, 1, 1, G], [1, 0, 2, B], [1, 0, 3, Y]));
  });

  test("Y slice: columns are +X, rows are +Z from 0", () => {
    // y = 0; width sizeX = 3, height sizeZ = 4. First row is z = 0.
    expect(
      g(
        "    slices y\n        0\n            ABC\n            ...\n            .D.\n            A..\n",
      ),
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
    expect(
      g("    slices z\n        2\n            A.B\n            .C.\n"),
    ).toEqual(keys([0, 1, 2, R], [2, 1, 2, G], [1, 0, 2, B]));
  });

  test("ranges are inclusive and write every index in the range", () => {
    expect(
      g("    slices z\n        1..2\n            A..\n            ...\n"),
    ).toEqual(keys([0, 1, 1, R], [0, 1, 2, R]));
  });
});

describe("operations in source order", () => {
  test("dots in a slice are empty writes (not no-ops); unspecified cells are untouched", () => {
    const files = {
      "main.voxel": dedent(`
        material r
            color #FF0000
        geometry g
            size 3 1 1
            density 1
            palette
                A #00FF00
            fill r all
            slices z
                0
                    A.A
      `),
    };
    // x=1 becomes empty, x=0 and x=2 become green (overwritten)
    expect(cellKeys(ok(files), "main.voxel#g")).toEqual(
      keys([0, 0, 0, G], [2, 0, 0, G]),
    );
  });

  test("fill/point overwrite, remove empties, replace changes only matching materials", () => {
    const files = {
      "main.voxel": dedent(`
        material red
            color #FF0000
        material green
            color #00FF00
        material blue
            color #0000FF
        geometry g
            size 4 1 1
            density 1
            fill red from 0 0 0 to 1 0 0
            fill green from 2 0 0 to 3 0 0
            point blue at 1 0 0
            replace green with blue from 0 0 0 to 2 0 0
            remove from 3 0 0 to 3 0 0
            remove from 3 0 0 to 3 0 0
      `),
    };
    // x0 red; x1 blue (point); x2 green->blue (inside replace range); x3 green but removed
    expect(cellKeys(ok(files), "main.voxel#g")).toEqual(
      keys(
        [0, 0, 0, "main.voxel#red"],
        [1, 0, 0, "main.voxel#blue"],
        [2, 0, 0, "main.voxel#blue"],
      ),
    );
  });

  test("replace leaves empty cells and nonmatching materials alone, outside its region too", () => {
    const files = {
      "main.voxel": dedent(`
        material red
            color #FF0000
        material blue
            color #0000FF
        geometry g
            size 3 1 1
            density 1
            point red at 0 0 0
            point red at 2 0 0
            replace red with blue from 0 0 0 to 1 0 0
      `),
    };
    expect(cellKeys(ok(files), "main.voxel#g")).toEqual(
      keys([0, 0, 0, "main.voxel#blue"], [2, 0, 0, "main.voxel#red"]),
    );
  });

  test("slice overlap: later dots erase earlier content, later letters overwrite", () => {
    const files = {
      "main.voxel": dedent(`
        geometry g
            size 3 1 1
            density 1
            palette
                A #FF0000
                B #00FF00
            slices z
                0
                    AAA
            slices z
                0
                    .B.
      `),
    };
    expect(cellKeys(ok(files), "main.voxel#g")).toEqual(keys([1, 0, 0, G]));
  });
});

describe("include, repeat and mirror use snapshots and cell indices", () => {
  const MATS = "material a\n    color #FF0000\nmaterial b\n    color #00FF00\n";

  test("include copies occupied cells at a nonzero offset, ignores source origin, keeps existing cells under source empties", () => {
    const files = {
      "main.voxel": `${MATS}${dedent(`
        geometry unit
            size 2 1 1
            density 4
            origin 5 5 5
            point a at 1 0 0
        geometry big
            size 4 3 2
            density 4
            fill b all
            include unit at 1 2 1
      `)}`,
    };
    const model = ok(files);
    const cells = cellKeys(model, "main.voxel#big");
    expect(cells).toHaveLength(24);
    expect(cells).toContain("2,2,1=main.voxel#a"); // unit cell (1,0,0) + offset (1,2,1)
    expect(cells).toContain("1,2,1=main.voxel#b"); // the unit's empty cell leaves the existing cell untouched
    expect(cells.filter((c) => c.endsWith("#a"))).toHaveLength(1);
    // origin of the source did not shift indices, and the destination origin stays its own
    expect(geometry(model, "main.voxel#big").origin).toEqual([0, 0, 0]);
  });

  test("repeat copies from a snapshot of the region, later copies win", () => {
    const files = {
      "main.voxel": `${MATS}${dedent(`
        geometry g
            size 6 1 1
            density 1
            point a at 0 0 0
            point b at 1 0 0
            repeat from 0 0 0 to 1 0 0 offset 1 0 0 count 2
      `)}`,
    };
    // snapshot {a@0, b@1}: copy1 -> a@1,b@2 ; copy2 -> a@2,b@3. In-place copying would give a@3.
    expect(cellKeys(ok(files), "main.voxel#g")).toEqual(
      keys(
        [0, 0, 0, "main.voxel#a"],
        [1, 0, 0, "main.voxel#a"],
        [2, 0, 0, "main.voxel#a"],
        [3, 0, 0, "main.voxel#b"],
      ),
    );
  });

  test("repeat count 0 is a no-op; the source region is not cleared", () => {
    const files = {
      "main.voxel": `${MATS}geometry g\n    size 3 1 1\n    density 1\n    point a at 0 0 0\n    repeat from 0 0 0 to 0 0 0 offset 1 0 0 count 0\n`,
    };
    expect(cellKeys(ok(files), "main.voxel#g")).toEqual(
      keys([0, 0, 0, "main.voxel#a"]),
    );
  });

  test("mirror snapshots the region: destination index = 2p - 1 - source", () => {
    const swap = (at: string) => ({
      "main.voxel": `${MATS}geometry g\n    size 4 1 1\n    density 1\n    point a at 0 0 0\n    point b at 1 0 0\n    mirror from 0 0 0 to 1 0 0 across x at ${at}\n`,
    });
    // p = 1: 0 <-> 1 swap in place. In-place copying would leave a at both cells.
    expect(cellKeys(ok(swap("1")), "main.voxel#g")).toEqual(
      keys([0, 0, 0, "main.voxel#b"], [1, 0, 0, "main.voxel#a"]),
    );
    // p = 2: dest = 3 - src, no overlap; the source is not cleared
    expect(cellKeys(ok(swap("2")), "main.voxel#g")).toEqual(
      keys(
        [0, 0, 0, "main.voxel#a"],
        [1, 0, 0, "main.voxel#b"],
        [2, 0, 0, "main.voxel#b"],
        [3, 0, 0, "main.voxel#a"],
      ),
    );
    // p = 1.5 (half-integer): dest = 2 - src; b maps onto itself, a lands at 2
    expect(cellKeys(ok(swap("1.5")), "main.voxel#g")).toEqual(
      keys(
        [0, 0, 0, "main.voxel#a"],
        [1, 0, 0, "main.voxel#b"],
        [2, 0, 0, "main.voxel#a"],
      ),
    );
  });

  test("mirror works along y and z too", () => {
    const files = {
      "main.voxel": `${MATS}geometry g\n    size 1 3 3\n    density 1\n    point a at 0 0 0\n    mirror from 0 0 0 to 0 0 0 across y at 3\n    mirror from 0 0 0 to 0 0 0 across z at 3\n`,
    };
    // y: 2*3-1-0 = 5 is outside size 3 -> error; use p=2 instead
    expect(codes(fails(files))).toEqual(["geometry.out-of-bounds"]);
    const good = {
      "main.voxel": `${MATS}geometry g\n    size 1 3 3\n    density 1\n    point a at 0 0 0\n    mirror from 0 0 0 to 0 0 0 across y at 1.5\n    mirror from 0 0 0 to 0 2 0 across z at 1.5\n`,
    };
    // y: 0 -> 2 ; then z: (0,0,0)->(0,0,2) and (0,2,0)->(0,2,2)
    expect(cellKeys(ok(good), "main.voxel#g")).toEqual(
      keys(
        [0, 0, 0, "main.voxel#a"],
        [0, 2, 0, "main.voxel#a"],
        [0, 0, 2, "main.voxel#a"],
        [0, 2, 2, "main.voxel#a"],
      ),
    );
  });
});

describe("illegal geometry is rejected, never clipped or resampled", () => {
  const base = (body: string, head = "size 3 2 4\n    density 4") =>
    fails({
      "main.voxel": `material a\n    color #FF0000\ngeometry g\n    ${head}\n    palette\n        A #FF0000\n${body}`,
    });

  test("include with a different density", () => {
    const d = fails({
      "main.voxel":
        "geometry s\n    size 1 1 1\n    density 8\ngeometry g\n    size 2 2 2\n    density 4\n    include s at 0 0 0\n",
    });
    expect(codes(d)).toEqual(["geometry.include-density"]);
    expect(d[0]).toMatchObject({
      phase: "evaluate",
      expected: "4",
      actual: "8",
    });
  });

  test("include that does not fit, including negative offsets", () => {
    const files = (at: string) => ({
      "main.voxel": `geometry s\n    size 2 1 1\n    density 4\ngeometry g\n    size 3 1 1\n    density 4\n    include s at ${at}\n`,
    });
    expect(codes(fails(files("2 0 0")))).toEqual(["geometry.include-fit"]);
    expect(codes(fails(files("-1 0 0")))).toEqual(["geometry.include-fit"]);
    expect(codes(fails(files("0 1 0")))).toEqual(["geometry.include-fit"]);
    expect(compileOk(files("1 0 0"))).toBe(true);
  });

  test("reversed ranges, out-of-volume regions and points", () => {
    expect(codes(base("    fill a from 2 0 0 to 1 0 0\n"))).toEqual([
      "geometry.region-order",
    ]);
    expect(codes(base("    fill a from 0 0 0 to 3 0 0\n"))).toEqual([
      "geometry.out-of-bounds",
    ]);
    expect(codes(base("    fill a from -1 0 0 to 0 0 0\n"))).toEqual([
      "geometry.out-of-bounds",
    ]);
    expect(codes(base("    point a at 0 2 0\n"))).toEqual([
      "geometry.out-of-bounds",
    ]);
    expect(
      codes(
        base("    slices z\n        3..2\n            ...\n            ...\n"),
      ),
    ).toEqual(["geometry.slice-range"]);
    expect(
      codes(
        base("    slices z\n        4\n            ...\n            ...\n"),
      ),
    ).toEqual(["geometry.out-of-bounds"]);
    expect(
      codes(
        base("    slices z\n        -1\n            ...\n            ...\n"),
      ),
    ).toEqual(["geometry.out-of-bounds"]);
  });

  test("wrong map dimensions on every axis; unknown palette symbols", () => {
    expect(codes(base("    slices x\n        0\n            ....\n"))).toEqual([
      "geometry.map-height",
    ]);
    expect(
      codes(
        base("    slices x\n        0\n            ...\n            ...\n"),
      ),
    ).toEqual(["geometry.map-width"]);
    expect(
      codes(
        base("    slices y\n        0\n            ...\n            ...\n"),
      ),
    ).toEqual(["geometry.map-height"]);
    expect(
      codes(
        base("    slices z\n        0\n            ....\n            ....\n"),
      ),
    ).toEqual(["geometry.map-width"]);
    const sym = base(
      "    slices z\n        0\n            .Q.\n            ...\n",
    );
    expect(sym[0]).toMatchObject({
      code: "geometry.unknown-symbol",
      phase: "evaluate",
    });
    expect(sym[0]?.span).toMatchObject({ line: 10, column: 14 });
  });

  test("bad size, density, repeat count and mirror coordinate", () => {
    expect(
      codes(
        fails({ "main.voxel": "geometry g\n    size 0 1 1\n    density 1\n" }),
      ),
    ).toEqual(["geometry.size"]);
    expect(
      codes(
        fails({ "main.voxel": "geometry g\n    size 1 1 1\n    density 0\n" }),
      ),
    ).toEqual(["geometry.density"]);
    expect(
      codes(base("    repeat from 0 0 0 to 0 0 0 offset 1 0 0 count -1\n")),
    ).toEqual(["geometry.repeat-count"]);
    expect(
      codes(base("    repeat from 0 0 0 to 0 0 0 offset 1 0 0 count 3\n")),
    ).toEqual(["geometry.out-of-bounds"]);
    expect(
      codes(base("    mirror from 0 0 0 to 0 0 0 across x at 0.25\n")),
    ).toEqual(["geometry.mirror-coordinate"]);
    expect(
      codes(base("    mirror from 0 0 0 to 1 0 0 across x at 0.5\n")),
    ).toEqual(["geometry.out-of-bounds"]);
  });

  test("geometry failures inside an instantiated template point at the template and the use site", () => {
    const d = fails({
      "main.voxel": dedent(`
        material m
            color #111111
        geometry t
            parameters
                w integer
            size 2 1 1
            density 1
            fill m from 0 0 0 to $w 0 0
        geometry g
            use t
                w 5
      `),
    });
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({
      code: "geometry.out-of-bounds",
      phase: "evaluate",
      declaration: "main.voxel#g",
      member: "fill",
    });
    expect(d[0]?.span?.line).toBe(8);
    expect(d[0]?.related?.[0]?.span?.line).toBe(10);
  });
});

function compileOk(files: Record<string, string>): boolean {
  try {
    ok(files);
    return true;
  } catch {
    return false;
  }
}
