// Reference resolution, the data-only boundary, determinism and read-only models (the A1
// robustness requirements).

import { describe, expect, test } from "bun:test";
import { bundleOf, mergeBundles } from "../../../src/author/bundle";
import {
  fill,
  geometry,
  include,
  material,
  point,
  repeat,
} from "../../../src/author/index";
import { compileBundle, formatDiagnostic } from "../../../src/domain";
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

function first<T>(xs: readonly T[] | undefined): T {
  const x = xs?.[0];
  if (x === undefined) throw new Error("empty list");
  return x;
}

const m = material("m", "#102030");
const cube = (key: string, ops = [fill(m)]) =>
  geometry({ key, size: [1, 1, 1], cellCm: 10, operations: ops });
const good = () =>
  bundle(
    geometry({
      key: "g",
      size: [2, 2, 2],
      cellCm: 10,
      operations: [fill(m)],
    }),
  );
const op = (b: ReturnType<typeof good>, patch: object) =>
  mutate(b, (d) => Object.assign(first(d<"geometry">("g").operations), patch));

describe("references are qualified by source", () => {
  test("equal local names from different sources keep distinct identities", () => {
    const a = material("stone", "#111111");
    const b = material("stone", "#222222");
    const one = bundleOf("a.ts", [a]);
    const two = bundleOf("b.ts", [b]);
    const main = bundleOf("main.ts", [cube("x", [fill("a.ts#stone")])]);
    const model = ok(mergeBundles([one, two, main]));
    expect(cellKeys(model, "x")).toEqual(keys([0, 0, 0, "a.ts#stone"]));
    expect(model.find("material", "b.ts#stone")?.color).toBe("#222222");
  });

  test("declaration order does not matter: forward references resolve", () => {
    const later = material("later", "#123456");
    const second = cube("second", [fill(later)]);
    const first = cube("first", [include(second)]);
    const b = bundle(first);
    b.declarations.reverse();
    expect(cellKeys(ok(b), "first")).toEqual(keys([0, 0, 0, "main.ts#later"]));
  });

  test("unknown and wrong-kind references are located resolve errors", () => {
    const d = fails(op(good(), { material: "main.ts#stoen" }));
    expect(d[0]).toMatchObject({
      code: "ref.unknown",
      phase: "resolve",
      declaration: "main.ts#g",
    });
    const wrong = fails(op(good(), { material: "main.ts#g" }));
    expect(wrong[0]).toMatchObject({
      code: "ref.wrong-kind",
      expected: "material",
      actual: "geometry",
    });
  });

  test("duplicate ids are rejected", () => {
    const b = good();
    b.declarations.push(structuredClone(first(b.declarations)));
    expect(codes(fails(b))).toEqual(["decl.duplicate"]);
  });

  test("include cycles are detected, not evaluated", () => {
    const b = mutate(bundle(cube("a"), cube("b")), (d) => {
      d<"geometry">("a").operations = [
        { op: "include", geometry: "main.ts#b", at: [0, 0, 0] },
      ];
      d<"geometry">("b").operations = [
        { op: "include", geometry: "main.ts#a", at: [0, 0, 0] },
      ];
    });
    const d = fails(b);
    expect(codes(d)).toEqual(["ref.cycle"]);
    expect(d[0]?.message).toContain("main.ts#a");
    expect(d[0]?.message).toContain("main.ts#b");
  });

  test("independent errors are collected without cascades", () => {
    const a = cube("a");
    const b = cube("b");
    const c = cube("c", [include(a)]);
    const d = fails(
      mutate(bundle(a, b, c), (get) => {
        get<"geometry">("a").operations = [
          { op: "fill", material: "main.ts#missing_one" },
        ];
        get<"geometry">("b").operations = [
          { op: "fill", material: "main.ts#missing_two" },
        ];
      }),
    );
    // c, which includes the failed a, adds nothing
    expect(codes(d)).toEqual(["ref.unknown", "ref.unknown"]);
    expect(d.map((x) => x.declaration).sort()).toEqual([
      "main.ts#a",
      "main.ts#b",
    ]);
  });

  test("diagnostics render with declaration, member and expected/actual", () => {
    const d = fails(op(good(), { box: { from: [0, 0, 0], to: [5, 0, 0] } }));
    const text = formatDiagnostic(d[0] as (typeof d)[number]);
    expect(text).toContain("main.ts#g / fill");
    expect(text).toContain("error[geometry.out-of-bounds] (evaluate)");
    expect(text).toContain("expected: 0..1; actual: 0..5");
  });
});

describe("the data boundary is strict", () => {
  test("unknown fields, kinds, versions and non-data are refused before compiling", () => {
    const b = good();
    for (const bad of [
      { ...b, version: 2 },
      { ...b, extra: 1 },
      { ...b, declarations: [{ kind: "script", id: "main.ts#x" }] },
      { ...b, declarations: [{ ...b.declarations[0], run: "x" }] },
      "material m",
      null,
    ])
      expect(codes(fails(bad))[0]).toBe("bundle.invalid");
  });

  test("non-finite numbers and unsafe integers are rejected", () => {
    const b = good();
    for (const n of [Number.POSITIVE_INFINITY, Number.NaN]) {
      expect(
        codes(
          fails(
            mutate(b, (d) => {
              d<"geometry">("g").originCm = [n, 0, 0];
            }),
          ),
        ),
      ).toEqual(["bundle.invalid"]);
    }
    const rep = bundle(
      cube("g", [repeat({ from: [0, 0, 0], to: [0, 0, 0] }, [0, 0, 0], 1)]),
    );
    expect(codes(fails(op(rep, { count: 2 ** 53 + 1 })))).toEqual([
      "bundle.invalid",
    ]);
  });

  test("a zero-offset repeat with a huge safe count needs no iteration", () => {
    const g = geometry({
      key: "g",
      size: [3, 1, 1],
      cellCm: 10,
      operations: [
        fill(m),
        repeat(
          { from: [0, 0, 0], to: [0, 0, 0] },
          [0, 0, 0],
          Number.MAX_SAFE_INTEGER,
        ),
      ],
    });
    expect(geometryIn(ok(bundle(g)), "g").volume?.occupiedCount).toBe(3);
  });

  test("a huge safe-integer volume is a structured diagnostic, not a crash", () => {
    const g = geometry({
      key: "g",
      size: [4_000_000, 4_000_000, 4_000_000],
      cellCm: 1,
      operations: [point(m, [0, 0, 0])],
    });
    expect(codes(fails(bundle(g)))).toEqual(["geometry.too-large"]);
  });

  test("no partial success: one bad declaration fails the whole bundle", () => {
    const r = compileBundle(
      mutate(bundle(cube("a"), cube("b")), (d) => {
        d<"geometry">("b").operations = [
          { op: "point", material: "main.ts#nothing", at: [0, 0, 0] },
        ];
      }),
    );
    expect(r.ok).toBe(false);
    expect("model" in r).toBe(false);
  });
});

describe("determinism and immutability", () => {
  test("results are deterministic and independent of later input changes", () => {
    const input = good();
    const a = ok(input);
    const b = ok(good());
    input.declarations.length = 0;
    expect(a.declarations.map((d) => d.id)).toEqual(
      b.declarations.map((d) => d.id),
    );
    expect(cellKeys(a, "g")).toEqual(cellKeys(b, "g"));
  });

  test("resolved declarations are immutable and typed lookup honours the kind", () => {
    const model = ok(good());
    const found = model.find("material", "main.ts#m");
    expect(() => {
      (found as unknown as { color: string }).color = "#000000";
    }).toThrow();
    expect(() => {
      (model.declarations as unknown as unknown[]).push(1);
    }).toThrow();
    expect(model.find("material", "main.ts#m")?.color).toBe("#102030");
    expect(model.find("geometry", "main.ts#m")).toBeUndefined();
  });

  test("volumes expose indices and identities, not host objects", () => {
    const v = geometryIn(ok(good()), "g").volume;
    expect(v?.get(1, 1, 1)?.id).toBe("main.ts#m");
    expect(v?.get(2, 0, 0)).toBeNull();
    expect(v?.get(-1, 0, 0)).toBeNull();
    expect(v?.isOccupied(0, 0, 0)).toBe(true);
    expect(v?.cellBounds(1, 0, 0)).toEqual({
      min: [0.1, 0, 0],
      max: [0.2, 0.1, 0.1],
    });
    expect(v?.cells()[0]).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(v?.cells()[1]).toMatchObject({ x: 1, y: 0, z: 0 });
    expect(v?.cells()[2]).toMatchObject({ x: 0, y: 1, z: 0 });
  });

  test("volume fields and returned collections are copies or frozen", () => {
    const v = geometryIn(ok(good()), "g").volume;
    expect(Object.isFrozen(v)).toBe(true);
    expect(() => {
      (v?.size as unknown as number[])[0] = 99;
    }).toThrow();
    expect(() => {
      (v?.origin as unknown as number[])[0] = 99;
    }).toThrow();
    expect(() => {
      (v as unknown as { occupiedCount: number }).occupiedCount = 0;
    }).toThrow();
    const cellMaterial = v?.get(0, 0, 0);
    expect(() => {
      (cellMaterial as unknown as { color: string }).color = "#FFFFFF";
    }).toThrow();
    // returned collections are fresh: clearing them leaves the volume intact
    v?.cells().splice(0);
    v?.materialCounts().clear();
    expect(v?.occupiedCount).toBe(8);
    expect(v?.cells()).toHaveLength(8);
    expect(v?.materialCounts().get("main.ts#m")).toBe(8);
    // the cell storage is not reachable as a property
    const raw = v as unknown as Record<string, unknown>;
    expect(raw.cellData).toBeUndefined();
    expect(raw.table).toBeUndefined();
  });
});
