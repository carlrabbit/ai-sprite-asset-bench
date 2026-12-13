import { describe, expect, test } from "bun:test";
import { parse } from "../../../src/dsl";
import { cellKeys, codes, dedent, fails, ok } from "./helpers";

const BOX = dedent(`
  material m
      color #102030
  geometry g
      size 2 1 1
      density 4
      fill m all
`);

describe("lexical conventions", () => {
  test("CRLF, LF and a final line without a newline give identical results", () => {
    const lf = BOX.replace(/\n$/, "");
    const crlf = BOX.replace(/\n/g, "\r\n");
    const a = cellKeys(ok({ "main.voxel": lf }), "main.voxel#g");
    const b = cellKeys(ok({ "main.voxel": crlf }), "main.voxel#g");
    expect(a).toEqual(["0,0,0=main.voxel#m", "1,0,0=main.voxel#m"]);
    expect(b).toEqual(a);
  });

  test("blank and comment-only lines never change nesting, whatever their indentation", () => {
    const src = [
      "material m",
      "// comment at level 0 inside a block",
      "",
      "            // deeply indented comment",
      "    color #102030 // trailing comment",
      "",
      "geometry g",
      "    size 1 1 1",
      "  ",
      "// comment between fields",
      "    density 2",
      "    fill m all",
    ].join("\n");
    expect(cellKeys(ok({ "main.voxel": src }), "main.voxel#g")).toEqual([
      "0,0,0=main.voxel#m",
    ]);
  });

  test("keywords are contextual: they may name declarations, parameters and members", () => {
    const src = dedent(`
      material fill
          color #102030
      material color
          color #405060
      geometry size
          size 2 1 1
          density 4
          fill fill all
          point color at 1 0 0
    `);
    const model = ok({ "main.voxel": src });
    expect(cellKeys(model, "main.voxel#size")).toEqual([
      "0,0,0=main.voxel#fill",
      "1,0,0=main.voxel#color",
    ]);
    const rig = dedent(`
      rig_contract rig
          bone bone parent none
          bone layer parent bone
          anchor anchor on layer
          ik ik root bone end layer
      rig r
          contract rig
          bone bone
              position 0 0 0
          bone layer
              position 0 1 0
          anchor anchor
              position 0 0 0
          ik ik
              pole 0 0 1
    `);
    expect(
      ok({ "main.voxel": rig }).find("rig", "main.voxel#r")?.chains[0]?.name,
    ).toBe("ik");
  });

  test("#RRGGBB is a color, // outside strings starts a comment, // inside strings does not", () => {
    const { document, diagnostics } = parse(
      "a.voxel",
      dedent(`
        material m
            color #c99c76 // note
        rig_contract c
            bone root parent none
        animation a
            contract c
            duration 1
            loop false
            event at 0.5 hit "a // b #FF0000"
      `),
    );
    expect(diagnostics).toEqual([]);
    const mat = document.declarations[0];
    expect(mat?.kind === "material" && mat.color.value).toBe("#C99C76");
    const anim = document.declarations[2];
    const ev = anim?.kind === "animation" ? anim.items[0] : undefined;
    expect(ev?.kind === "event" && ev.payload).toBe("a // b #FF0000");
  });

  test("a range is never mistaken for a decimal, and a decimal needs a leading digit", () => {
    const good = parse(
      "a.voxel",
      dedent(`
        geometry g
            size 4 4 4
            density 1
            slices z
                0..3
                    ....
                    ....
                    ....
                    ....
                2
                    ....
                    ....
                    ....
                    ....
      `),
    );
    expect(good.diagnostics).toEqual([]);
    const bad = parse(
      "a.voxel",
      "geometry g\n    size 1 1 1\n    density .5\n",
    );
    expect(codes(bad.diagnostics)).toEqual(["syntax.unexpected-token"]);
    expect(bad.diagnostics[0]?.message).toContain(
      "digits are required before the decimal point",
    );
    const spaced = parse(
      "a.voxel",
      "geometry g\n    slices z\n        0 .. 3\n            .\n",
    );
    expect(spaced.ok).toBe(false);
  });
});

describe("structural errors", () => {
  test("tabs in indentation are rejected with a located diagnostic", () => {
    const r = parse("a.voxel", "material m\n\tcolor #102030\n");
    expect(r.diagnostics[0]).toMatchObject({
      code: "syntax.tab-indentation",
      phase: "parse",
    });
    expect(r.diagnostics[0]?.span).toMatchObject({
      document: "a.voxel",
      line: 2,
      column: 1,
    });
  });

  test("indentation must be a multiple of four and increase by exactly one level", () => {
    expect(
      codes(parse("a.voxel", "material m\n  color #102030\n").diagnostics),
    ).toContain("syntax.indentation");
    const r = parse("a.voxel", "material m\n        color #102030\n");
    expect(codes(r.diagnostics)).toContain("syntax.unexpected-indent");
    const stray = parse("a.voxel", "    material m\n");
    expect(codes(stray.diagnostics)).toContain("syntax.unexpected-indent");
  });

  test("a block needs a header: indented children after a plain line are rejected", () => {
    const r = parse(
      "a.voxel",
      "geometry g\n    size 1 1 1\n        density 2\n",
    );
    expect(codes(r.diagnostics)).toEqual(["syntax.unexpected-indent"]);
  });

  test("blocks must not be empty", () => {
    expect(codes(parse("a.voxel", "geometry g\n").diagnostics)).toEqual([
      "syntax.empty-block",
    ]);
    expect(codes(parse("a.voxel", "material m\n").diagnostics)).toContain(
      "syntax.empty-block",
    );
  });

  test("map rows are raw symbols: whitespace and foreign characters are located precisely", () => {
    const ws = parse(
      "a.voxel",
      "geometry g\n    slices z\n        0\n            AB CD\n",
    );
    expect(ws.diagnostics[0]).toMatchObject({
      code: "syntax.map-row-whitespace",
    });
    expect(ws.diagnostics[0]?.span).toMatchObject({
      line: 4,
      column: 15,
      endColumn: 16,
    });
    const bad = parse(
      "a.voxel",
      "geometry g\n    slices z\n        0\n            AB$D\n",
    );
    expect(bad.diagnostics[0]).toMatchObject({ code: "syntax.map-row-symbol" });
    expect(bad.diagnostics[0]?.span).toMatchObject({ line: 4, column: 15 });
  });

  test("strings: unterminated, bad escapes and glued text are errors", () => {
    expect(
      codes(parse("a.voxel", 'import "a.voxel as x\n').diagnostics),
    ).toEqual(["syntax.unterminated-string"]);
    expect(
      codes(parse("a.voxel", 'import "a\\q.voxel" as x\n').diagnostics),
    ).toEqual(["syntax.invalid-string"]);
    expect(
      codes(parse("a.voxel", 'import "a.voxel"as x\n').diagnostics),
    ).toEqual(["syntax.unexpected-text"]);
  });

  test("a bare carriage return is not a line ending", () => {
    expect(
      codes(parse("a.voxel", "material m\rcolor #102030\n").diagnostics),
    ).toContain("syntax.bare-carriage-return");
  });

  test("'none' is reserved as the parent sentinel", () => {
    const r = parse("a.voxel", "rig_contract c\n    bone none parent none\n");
    expect(codes(r.diagnostics)).toEqual(["syntax.reserved-name"]);
  });

  test("independent syntax errors are all reported, with no cascade", () => {
    const r = parse(
      "a.voxel",
      dedent(`
        material a
            color red
        material b
            color #102030
        bogus thing
        geometry g
            size 1 1
            density 2
      `),
    );
    expect(codes(r.diagnostics)).toEqual([
      "syntax.unexpected-token",
      "syntax.unknown-declaration",
      "syntax.unexpected-end",
    ]);
    expect(r.diagnostics.map((d) => d.span?.line)).toEqual([2, 5, 7]);
  });

  test("a syntax error blocks resolution: no model, parse-phase diagnostics only", () => {
    const d = fails({
      "main.voxel":
        "material m\n    color #12\nmaterial n\n    color #102030\n",
    });
    expect(d.every((x) => x.phase === "parse")).toBe(true);
  });
});
