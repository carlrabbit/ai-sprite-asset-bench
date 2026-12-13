import { describe, expect, test } from "bun:test";
import { compile, formatDiagnostic } from "../../../src/dsl";
import { codes, compileEntry, dedent, fails, geometry, ok } from "./helpers";

const GOOD = dedent(`
  material m
      color #102030
  geometry g
      size 2 2 2
      density 4
      fill m all
`);

describe("no partial success", () => {
  test("any invalid document in the closure fails the whole request, with no model", () => {
    const files = {
      "good.voxel": GOOD,
      "main.voxel":
        'import "good.voxel" as g\ngeometry bad\n    size 1 1 1\n    density 1\n    fill g.nope all\n',
    };
    const r = compileEntry(files);
    expect(r.ok).toBe(false);
    expect("model" in r).toBe(false);
    // the valid entry alone succeeds
    expect(compile(files, { entries: ["good.voxel"] }).ok).toBe(true);
    // one invalid entry among several fails the request
    expect(compile(files, { entries: ["good.voxel", "main.voxel"] }).ok).toBe(
      false,
    );
  });

  test("an imported document's invalid declaration fails the importing entry", () => {
    const d = fails({
      "lib.voxel":
        "geometry g\n    size 1 1 1\n    density 1\n    point nothing at 0 0 0\n",
      "main.voxel": 'import "lib.voxel" as l\n',
    });
    expect(d).toHaveLength(1);
    expect(d[0]?.span?.document).toBe("lib.voxel");
  });
});

describe("diagnostics distinguish parse, resolve and evaluate failures with source context", () => {
  test("phases and families", () => {
    const syntax = fails({ "main.voxel": "geometry g\n    size 1 1\n" });
    expect(syntax[0]).toMatchObject({ phase: "parse", severity: "error" });
    expect(syntax[0]?.code.startsWith("syntax.")).toBe(true);

    const reference = fails({
      "main.voxel": `${GOOD}geometry h\n    size 1 1 1\n    density 1\n    fill ghost all\n`,
    });
    expect(reference[0]).toMatchObject({
      phase: "resolve",
      code: "ref.unknown",
      declaration: "main.voxel#h",
    });

    const geom = fails({
      "main.voxel": `${GOOD}geometry h\n    size 1 1 1\n    density 1\n    fill m from 0 0 0 to 5 0 0\n`,
    });
    expect(geom[0]).toMatchObject({
      phase: "evaluate",
      code: "geometry.out-of-bounds",
      declaration: "main.voxel#h",
      member: "fill",
      expected: "0..0",
      actual: "0..5",
    });
    expect(geom[0]?.span).toMatchObject({ document: "main.voxel", line: 10 });
  });

  test("diagnostics render for agents with location, declaration and expected/actual", () => {
    const d = fails({
      "main.voxel": `${GOOD}geometry h\n    size 1 1 1\n    density 1\n    fill m from 0 0 0 to 5 0 0\n`,
    });
    const text = formatDiagnostic(d[0] as (typeof d)[number]);
    expect(text).toContain("main.voxel:10:");
    expect(text).toContain("error[geometry.out-of-bounds] (evaluate)");
    expect(text).toContain("in main.voxel#h / fill");
    expect(text).toContain("expected: 0..0; actual: 0..5");
  });

  test("independent errors are collected across declarations without cascades", () => {
    const d = fails({
      "main.voxel": dedent(`
        material m
            color #102030
        geometry a
            size 1 1 1
            density 1
            fill missing_one all
        geometry b
            size 1 1 1
            density 1
            fill missing_two all
        geometry c
            size 1 1 1
            density 1
            include a at 0 0 0
        geometry bad_use
            use nothing
                w 1
      `),
    });
    // a and b each report their own missing material; c (which includes the failed a) adds nothing
    expect(codes(d)).toEqual(["ref.unknown", "ref.unknown", "ref.unknown"]);
    expect(d.map((x) => x.span?.line)).toEqual([6, 10, 16]);
  });
});

describe("host independence and immutability", () => {
  test("snapshots may be a Map or a plain object and are copied at the start", () => {
    const files = new Map([["main.voxel", GOOD]]);
    const r = compile(files, { entries: ["main.voxel"] });
    expect(r.ok).toBe(true);
    files.set("main.voxel", "garbage");
    if (r.ok)
      expect(geometry(r.model, "main.voxel#g").volume?.occupiedCount).toBe(8);
  });

  test("results are deterministic", () => {
    const a = ok({ "main.voxel": GOOD });
    const b = ok({ "main.voxel": GOOD });
    expect(a.declarations.map((d) => d.id)).toEqual(
      b.declarations.map((d) => d.id),
    );
    expect(geometry(a, "main.voxel#g").volume?.cellKeys()).toEqual(
      geometry(b, "main.voxel#g").volume?.cellKeys(),
    );
  });

  test("resolved declarations are immutable, so appearances and templates cannot alias", () => {
    const model = ok({ "main.voxel": GOOD });
    const m = model.find("material", "main.voxel#m");
    expect(() => {
      (m as unknown as { color: string }).color = "#000000";
    }).toThrow();
    expect(() => {
      (model.declarations as unknown as unknown[]).push(1);
    }).toThrow();
    expect(model.find("material", "main.voxel#m")?.color).toBe("#102030");
    expect(model.find("geometry", "main.voxel#m")).toBeUndefined(); // typed lookup honours the kind
  });

  test("volumes expose indices and identities, not host objects", () => {
    const v = geometry(ok({ "main.voxel": GOOD }), "main.voxel#g").volume;
    expect(v?.get(1, 1, 1)?.id).toBe("main.voxel#m");
    expect(v?.get(2, 0, 0)).toBeNull();
    expect(v?.get(-1, 0, 0)).toBeNull();
    expect(v?.isOccupied(0, 0, 0)).toBe(true);
    expect(v?.cellBounds(1, 0, 0)).toEqual({
      min: [0.25, 0, 0],
      max: [0.5, 0.25, 0.25],
    });
    expect(v?.cells()[0]).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(v?.cells()[1]).toMatchObject({ x: 1, y: 0, z: 0 });
    expect(v?.cells()[2]).toMatchObject({ x: 0, y: 1, z: 0 });
  });
});
