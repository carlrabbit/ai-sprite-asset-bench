import { describe, expect, test } from "bun:test";
import { compile } from "../../../src/dsl";
import {
  cellKeys,
  codes,
  compileEntry,
  dedent,
  fails,
  geometry,
  keys,
  ok,
} from "./helpers";

describe("documents, imports and references", () => {
  test("distinct imported materials with the same local name keep distinct identities", () => {
    const model = ok({
      "a.voxel": "material stone\n    color #111111\n",
      "b.voxel": "material stone\n    color #222222\n",
      "main.voxel": dedent(`
        import "a.voxel" as a
        import "b.voxel" as b
        geometry g
            size 2 1 1
            density 4
            fill a.stone all
            point b.stone at 1 0 0
      `),
    });
    expect(cellKeys(model, "main.voxel#g")).toEqual(
      keys([0, 0, 0, "a.voxel#stone"], [1, 0, 0, "b.voxel#stone"]),
    );
    expect(model.find("material", "a.voxel#stone")?.color).toBe("#111111");
    expect(model.find("material", "b.voxel#stone")?.color).toBe("#222222");
  });

  test("equivalent relative import paths normalize to one document", () => {
    const model = ok({
      "lib/x.voxel": "material m\n    color #111111\n",
      "lib/y.voxel":
        'import "x.voxel" as x\ngeometry g\n    size 1 1 1\n    density 1\n    fill x.m all\n',
      "main.voxel": dedent(`
        import "./lib/../lib/./x.voxel" as one
        import "lib/y.voxel" as y
        geometry h
            size 1 1 1
            density 1
            fill one.m all
            include y.g at 0 0 0
      `),
    });
    expect(model.documents).toEqual([
      "main.voxel",
      "lib/x.voxel",
      "lib/y.voxel",
    ]);
    expect(cellKeys(model, "main.voxel#h")).toEqual(
      keys([0, 0, 0, "lib/x.voxel#m"]),
    );
  });

  test("forward references are legal across and within documents", () => {
    const model = ok({
      "main.voxel": dedent(`
        geometry first
            size 1 1 1
            density 1
            include second at 0 0 0
        geometry second
            size 1 1 1
            density 1
            fill later all
        material later
            color #123456
        import "other.voxel" as o
      `),
      "other.voxel": "material unused\n    color #000000\n",
    });
    expect(cellKeys(model, "main.voxel#first")).toEqual(
      keys([0, 0, 0, "main.voxel#later"]),
    );
  });

  test("a reference carries a precise span; unknown names are suggested", () => {
    const d = fails({
      "m.voxel": "material stone\n    color #111111\n",
      "main.voxel": dedent(`
        import "m.voxel" as m
        geometry g
            size 1 1 1
            density 1
            fill m.stoen all
      `),
    });
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({
      code: "ref.unknown",
      phase: "resolve",
      declaration: "main.voxel#g",
    });
    expect(d[0]?.span).toMatchObject({
      document: "main.voxel",
      line: 5,
      column: 10,
      endColumn: 17,
    });
    expect(d[0]?.message).toContain("did you mean 'stone'");
  });

  test("a wrong-kind reference reports expected and actual kinds", () => {
    const d = fails({
      "main.voxel": dedent(`
        material m
            color #111111
        geometry g
            size 1 1 1
            density 1
            fill g all
        palette p
            A m
        asset a
            appearance p
      `),
    });
    const wrong = d.filter((x) => x.code === "ref.wrong-kind");
    expect(wrong).toHaveLength(2);
    expect(wrong[0]).toMatchObject({
      expected: "material",
      actual: "geometry",
    });
    expect(wrong[1]).toMatchObject({
      expected: "appearance",
      actual: "palette",
    });
  });

  test("there is no implicit transitive export and no implicit directory discovery", () => {
    const d = fails({
      "c.voxel": "material deep\n    color #111111\n",
      "b.voxel": 'import "c.voxel" as c\nmaterial mid\n    color #222222\n',
      "main.voxel": dedent(`
        import "b.voxel" as b
        geometry g
            size 1 1 1
            density 1
            fill c.deep all
            point b.c at 0 0 0
            point b.mid at 0 0 0
      `),
    });
    expect(codes(d)).toEqual(["ref.unknown-alias", "ref.unknown"]);
  });

  test("missing import targets and entries are reported", () => {
    expect(
      codes(fails({ "main.voxel": 'import "nope.voxel" as n\n' })),
    ).toEqual(["import.missing"]);
    expect(codes(fails({ "main.voxel": "" }, "other.voxel"))).toEqual([
      "workspace.entry-missing",
    ]);
    expect(
      codes(fails({ "main.voxel": 'import "../up.voxel" as n\n' })),
    ).toEqual(["import.invalid-path"]);
    expect(codes(fails({}, "../x.voxel"))).toContain("workspace.invalid-path");
    expect(compile({}, { entries: [] }).ok).toBe(false);
  });

  test("import cycles, duplicate names and alias collisions are errors", () => {
    expect(
      codes(
        fails({
          "a.voxel": 'import "b.voxel" as b\n',
          "b.voxel": 'import "a.voxel" as a\n',
          "main.voxel": 'import "a.voxel" as a\n',
        }),
      ),
    ).toEqual(["import.cycle"]);
    const dup = fails({
      "main.voxel":
        "material m\n    color #111111\ngeometry m\n    size 1 1 1\n    density 1\n",
    });
    expect(codes(dup)).toEqual(["decl.duplicate"]);
    const clash = fails({
      "x.voxel": "",
      "main.voxel": 'import "x.voxel" as m\nmaterial m\n    color #111111\n',
    });
    expect(codes(clash)).toEqual(["decl.alias-collision"]);
  });

  test("geometry expansion cycles through include are detected, not evaluated", () => {
    const d = fails({
      "main.voxel": dedent(`
        geometry a
            size 1 1 1
            density 1
            include b at 0 0 0
        geometry b
            size 1 1 1
            density 1
            include a at 0 0 0
      `),
    });
    expect(codes(d)).toEqual(["ref.cycle"]);
    expect(d[0]?.message).toContain(
      "main.voxel#a -> main.voxel#b -> main.voxel#a",
    );
  });

  test("only the import closure of the entry is read", () => {
    const r = compileEntry({
      "main.voxel": "material m\n    color #111111\n",
      "unrelated.voxel": "this is not even valid\n",
    });
    expect(r.ok).toBe(true);
  });
});

describe("materials, palettes and templates", () => {
  const LIB = dedent(`
    material stone
        color #111111
    geometry slab
        parameters
            w integer
            surface material
            scale number
        size $w 1 1
        density $scale
        fill $surface all
        point stone at 0 0 0
  `);

  test("caller bindings and template-local names resolve in their own documents", () => {
    const model = ok({
      "lib.voxel": LIB,
      "main.voxel": dedent(`
        import "lib.voxel" as l
        material stone
            color #222222
        material gold
            color #FFD700
        geometry plain
            use l.slab
                w 3
                surface stone
                scale 4
        geometry fancy
            use l.slab
                w 2
                surface gold
                scale 8
      `),
    });
    expect(cellKeys(model, "main.voxel#plain")).toEqual(
      keys(
        [0, 0, 0, "lib.voxel#stone"],
        [1, 0, 0, "main.voxel#stone"],
        [2, 0, 0, "main.voxel#stone"],
      ),
    );
    expect(cellKeys(model, "main.voxel#fancy")).toEqual(
      keys([0, 0, 0, "lib.voxel#stone"], [1, 0, 0, "main.voxel#gold"]),
    );
    // the template itself is untouched and still unbound
    const tpl = geometry(model, "lib.voxel#slab");
    expect(tpl.form).toBe("template");
    expect(tpl.volume).toBeNull();
    expect(tpl.parameters.map((p) => p.name)).toEqual([
      "w",
      "surface",
      "scale",
    ]);
    // independent density per instance
    expect(geometry(model, "main.voxel#plain").density).toBe(4);
    expect(geometry(model, "main.voxel#fancy").density).toBe(8);
    expect(
      geometry(model, "main.voxel#fancy").bindings.map((b) => b.name),
    ).toEqual(["w", "surface", "scale"]);
  });

  test("density, dimensions and origin are independent of each other", () => {
    const model = ok({
      "main.voxel": dedent(`
        material m
            color #111111
        geometry g
            size 4 2 1
            density 8
            origin 0.25 -0.5 1
            fill m all
      `),
    });
    const g = geometry(model, "main.voxel#g");
    expect(g.size).toEqual([4, 2, 1]);
    expect(g.physicalSize).toEqual([0.5, 0.25, 0.125]);
    expect(g.origin).toEqual([0.25, -0.5, 1]);
    expect(g.volume?.cellBounds(1, 0, 0)).toEqual({
      min: [1 / 8 - 0.25, 0.5, -1],
      max: [2 / 8 - 0.25, 1 / 8 + 0.5, -1 + 1 / 8],
    });
  });

  test("binding validation: unknown, missing, duplicate and mistyped bindings", () => {
    const use = (body: string) =>
      fails({
        "lib.voxel": LIB,
        "main.voxel": `import "lib.voxel" as l\nmaterial m\n    color #111111\ngeometry g\n    use l.slab\n${body}`,
      });
    expect(
      codes(
        use(
          "        w 1\n        surface m\n        scale 1\n        extra 3\n",
        ),
      ),
    ).toEqual(["param.unknown-binding"]);
    expect(codes(use("        w 1\n        surface m\n"))).toEqual([
      "param.missing",
    ]);
    expect(
      codes(
        use("        w 1\n        w 2\n        surface m\n        scale 1\n"),
      ),
    ).toEqual(["param.duplicate-binding"]);
    expect(
      codes(use("        w 1.5\n        surface m\n        scale 1\n")),
    ).toEqual(["param.type"]);
    expect(
      codes(use("        w 1\n        surface 3\n        scale 1\n")),
    ).toEqual(["param.type"]);
    expect(
      codes(use("        w 1\n        surface m\n        scale m\n")),
    ).toEqual(["param.type"]);
    // an integer is accepted for a number parameter
    expect(
      compileEntry({
        "lib.voxel": LIB,
        "main.voxel": `import "lib.voxel" as l\nmaterial m\n    color #111111\ngeometry g\n    use l.slab\n        w 1\n        surface m\n        scale 2\n`,
      }).ok,
    ).toBe(true);
  });

  test("templates are checked structurally even when never instantiated", () => {
    const tpl = (body: string) =>
      fails({
        "main.voxel": `material m\n    color #111111\ngeometry t\n    parameters\n        w integer\n        n number\n        s material\n${body}`,
      });
    expect(codes(tpl("    size $q 1 1\n    density 1\n"))).toEqual([
      "param.unknown",
    ]);
    expect(codes(tpl("    size $n 1 1\n    density 1\n"))).toEqual([
      "param.type",
    ]);
    expect(codes(tpl("    size $s 1 1\n    density 1\n"))).toEqual([
      "param.type",
    ]);
    expect(
      codes(tpl("    size 1 1 1\n    density 1\n    fill $w all\n")),
    ).toEqual(["param.type"]);
    expect(codes(tpl("    size 1 1 1\n    density -2\n"))).toEqual([
      "geometry.density",
    ]);
    expect(
      codes(
        tpl(
          "    size 2 1 1\n    density 1\n    palette\n        A m\n    slices z\n        0\n            AB\n",
        ),
      ),
    ).toEqual(["geometry.unknown-symbol"]);
  });

  test("parameters are only legal in templates; use and parameters are exclusive", () => {
    expect(
      codes(
        fails({
          "main.voxel":
            "material m\n    color #111111\ngeometry g\n    size $w 1 1\n    density 1\n",
        }),
      ),
    ).toEqual(["param.unknown"]);
    const both = fails({
      "main.voxel":
        "geometry t\n    parameters\n        w integer\n    size $w 1 1\n    density 1\ngeometry g\n    parameters\n        w integer\n    use t\n        w 1\n",
    });
    expect(codes(both)).toContain("geometry.params-and-use");
    const extra = fails({
      "main.voxel":
        "geometry t\n    parameters\n        w integer\n    size $w 1 1\n    density 1\ngeometry g\n    use t\n        w 1\n    density 3\n",
    });
    expect(codes(extra)).toEqual(["geometry.use-exclusive"]);
  });

  test("include requires concrete geometry; use requires a template", () => {
    const base =
      "geometry t\n    parameters\n        w integer\n    size $w 1 1\n    density 1\ngeometry c\n    size 1 1 1\n    density 1\n";
    expect(
      codes(
        fails({
          "main.voxel": `${base}geometry g\n    size 1 1 1\n    density 1\n    include t at 0 0 0\n`,
        }),
      ),
    ).toEqual(["geometry.include-template"]);
    expect(
      codes(
        fails({ "main.voxel": `${base}geometry g\n    use c\n        w 1\n` }),
      ),
    ).toEqual(["geometry.not-template"]);
  });

  test("palettes: reusable, inline, dot reserved, duplicates rejected", () => {
    const model = ok({
      "pal.voxel":
        "material skin\n    color #C99C76\npalette shared\n    S skin\n    R #ff0000\n",
      "main.voxel": dedent(`
        import "pal.voxel" as p
        geometry g
            size 2 1 1
            density 1
            palette p.shared
            slices z
                0
                    SR
      `),
    });
    expect(cellKeys(model, "main.voxel#g")).toEqual(
      keys([0, 0, 0, "pal.voxel#skin"], [1, 0, 0, "rgb:#FF0000"]),
    );
    expect(
      codes(fails({ "main.voxel": "palette p\n    . #ffffff\n" })),
    ).toEqual(["geometry.palette-dot"]);
    expect(
      codes(
        fails({ "main.voxel": "palette p\n    A #ffffff\n    A #000000\n" }),
      ),
    ).toEqual(["geometry.palette-duplicate"]);
  });

  test("identical inline RGB values share one color identity", () => {
    const model = ok({
      "main.voxel": dedent(`
        geometry g
            size 2 1 1
            density 1
            palette
                A #aa00bb
                B #AA00BB
            slices z
                0
                    AB
      `),
    });
    expect(geometry(model, "main.voxel#g").volume?.materialCounts()).toEqual(
      new Map([["rgb:#AA00BB", 2]]),
    );
  });
});
