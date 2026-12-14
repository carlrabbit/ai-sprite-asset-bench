import { describe, expect, test } from "bun:test";
import { compile } from "../../../src/dsl";
import { codes, dedent, fails, ok } from "./helpers";

describe("A1.1 geometry use cycles terminate with diagnostics", () => {
  test("mutual use", () => {
    const d = fails({
      "main.voxel": "geometry a\n    use b\ngeometry b\n    use a\n",
    });
    expect(codes(d)).toEqual([
      "geometry.not-template",
      "geometry.not-template",
    ]);
    expect(d.every((x) => x.span !== null)).toBe(true);
  });
  test("self use", () => {
    const d = fails({ "main.voxel": "geometry a\n    use a\n" });
    expect(codes(d)).toEqual(["ref.cycle"]);
  });
  test("use of a non-template is a wrong-form diagnostic", () => {
    const d = fails({
      "main.voxel":
        "material m\n    color #112233\ngeometry c\n    size 1 1 1\n    density 1\n    fill m all\ngeometry i\n    use c\n",
    });
    expect(codes(d)).toEqual(["geometry.not-template"]);
  });
  test("compile returns no model", () => {
    const r = compile(
      { "main.voxel": "geometry a\n    use b\ngeometry b\n    use a\n" },
      { entries: ["main.voxel"] },
    );
    expect(r.ok).toBe(false);
    expect("model" in r).toBe(false);
  });
});

// ---- A1.3 follow dependency precision ---------------------------------------------------------

const RIG = dedent(`
  material m
      color #808080
  geometry cube
      size 1 1 1
      density 4
      fill m all
  rig_contract c
      bone root parent none
      bone a parent root
      bone b parent a
      anchor forward on root
      anchor pivot on a
      anchor off on a
      anchor tip on b
      ik arm root a end b
  rig r
      contract c
      bone root
          position 0 0 0
      bone a
          position 0 1 0
      bone b
          position 0 -0.5 0
      anchor forward
          position 0 0 0
      anchor pivot
          position 0 0 0
      anchor off
          position 0 0.25 0
      anchor tip
          position 0 -0.25 0
      ik arm
          pole 0 1 1
  appearance app
      rig r
      layer body
          priority 0
          part core
              geometry cube
              attach root
  asset thing
      appearance app
  composition scene
      instance one
          asset thing
      instance two
          asset thing
          position 3 0 0
`);

describe("A1.3 follow dependencies are position-precise", () => {
  const withC = (c: string) => ({ "main.voxel": `${RIG}    ${c}\n` });

  test("an anchor on the followed chain's own root pivot is not a cycle", () => {
    const r = ok(withC("follow one.arm to one.pivot during 0..1"));
    expect(
      r.find("composition", "main.voxel#scene")?.constraints,
    ).toMatchObject([{ kind: "follow", targetAnchor: "pivot" }]);
  });

  test("anchors that the chain does move still form cycles", () => {
    expect(
      codes(fails(withC("follow one.arm to one.tip during 0..1"))),
    ).toEqual(["composition.follow-cycle"]);
    // same bone as the pivot, but offset from it: rotation about the root joint moves it
    expect(
      codes(fails(withC("follow one.arm to one.off during 0..1"))),
    ).toEqual(["composition.follow-cycle"]);
    expect(
      codes(
        fails(
          withC(
            "follow one.arm to two.tip during 0..2\n    follow two.arm to one.tip during 1..3",
          ),
        ),
      ),
    ).toEqual(["composition.follow-cycle"]);
  });

  test("pivot targets across instances and disjoint intervals stay valid", () => {
    expect(
      ok(
        withC(
          "follow one.arm to two.pivot during 0..1\n    follow two.arm to one.pivot during 0..1",
        ),
      ).find("composition", "main.voxel#scene")?.constraints,
    ).toHaveLength(2);
  });
});

// ---- A1.4 numeric conversion and termination ---------------------------------------------------

describe("A1.4 finite, exactly representable numeric input", () => {
  const MATS = "material a\n    color #112233\n";
  const geo = (body: string, size = "3 1 1") =>
    `${MATS}geometry g\n    size ${size}\n    density 1\n${body}`;
  const HUGE_DECIMAL = `1${"0".repeat(400)}.5`;
  const UNSAFE = "9007199254740993";

  test("a time-range endpoint that converts to Infinity is rejected", () => {
    const d = fails({
      "main.voxel": `${RIG}    plant one.arm during 0..${HUGE_DECIMAL}\n`,
    });
    expect(codes(d)).toEqual(["syntax.number-range"]);
    expect(d[0]?.span?.line).toBeGreaterThan(0);
  });

  test("slice endpoints must be finite safe integers", () => {
    const body = (r: string) =>
      geo(`    slices x\n        ${r}\n            A\n`);
    expect(codes(fails({ "main.voxel": body(`0..${UNSAFE}`) }))).toEqual([
      "syntax.number-range",
    ]);
    expect(codes(fails({ "main.voxel": body(`${"9".repeat(400)}`) }))).toEqual([
      "syntax.number-range",
    ]);
  });

  test("an unsafe integer repeat count is rejected before evaluation, including via a binding", () => {
    const rep = (n: string) =>
      geo(
        `    point a at 0 0 0\n    repeat from 0 0 0 to 0 0 0 offset 0 0 0 count ${n}\n`,
      );
    expect(codes(fails({ "main.voxel": rep(UNSAFE) }))).toEqual([
      "syntax.number-range",
    ]);
    const tpl = `${MATS}geometry t\n    parameters\n        n integer\n    size 3 1 1\n    density 1\n    point a at 0 0 0\n    repeat from 0 0 0 to 0 0 0 offset 0 0 0 count $n\ngeometry g\n    use t\n        n ${UNSAFE}\n`;
    expect(codes(fails({ "main.voxel": tpl }))).toEqual([
      "syntax.number-range",
    ]);
    // a decimal is not an integer count (type distinction kept)
    const dec = tpl.replace(UNSAFE, "2.5");
    expect(fails({ "main.voxel": dec }).length).toBeGreaterThan(0);
  });

  test("valid ranges, a zero-offset repeat and large safe counts that need no iteration succeed", () => {
    const m = ok({
      "main.voxel": `geometry g\n    size 3 1 1\n    density 1\n    palette\n        A #112233\n    slices x\n        0..2\n            A\n    repeat from 0 0 0 to 0 0 0 offset 0 0 0 count 9007199254740991\n`,
    });
    expect(m.find("geometry", "main.voxel#g")?.volume?.occupiedCount).toBe(3);
    expect(
      ok({ "main.voxel": `${RIG}    plant one.arm during 0..1.25\n` }).find(
        "composition",
        "main.voxel#scene",
      )?.constraints,
    ).toHaveLength(1);
  });

  test("a huge safe-integer volume is a structured diagnostic, not a crash", () => {
    const d = fails({
      "main.voxel": `${MATS}geometry g\n    size 4000000 4000000 4000000\n    density 1\n    point a at 0 0 0\n`,
    });
    expect(codes(d)).toEqual(["geometry.allocation"]);
  });
});

// ---- A1.2 partition identity -------------------------------------------------------------------

describe("A1.2 direct parts and a sublayer named default are distinct partitions", () => {
  const extra = [
    "appearance app3",
    "    based_on app",
    "    replace layer body",
    "        priority 3",
    "        part core",
    "            geometry cube",
    "            attach root",
    "        sublayer default",
    "            part inner",
    "                geometry cube",
    "                attach a",
    "asset thing3",
    "    appearance app3",
    "",
  ].join("\n");
  const src = RIG.replace("composition scene\n", `${extra}composition scene\n`);
  const model = ok({ "main.voxel": src });

  test("both partitions survive with their own membership and identity", () => {
    const app = model.find("appearance", "main.voxel#app3");
    expect(
      app?.partitions.map((p) => [
        p.id,
        p.layer,
        p.sublayer,
        p.priority,
        p.parts,
      ]),
    ).toEqual([
      ["body", "body", null, 3, ["core"]],
      ["body/default", "body", "default", 3, ["inner"]],
    ]);
    expect(new Set(app?.partitions.map((p) => p.id)).size).toBe(2);
  });

  test("the base appearance is untouched and instances carry the variant's partitions", () => {
    expect(
      model.find("appearance", "main.voxel#app")?.partitions.map((p) => p.id),
    ).toEqual(["body"]);
    const scene = ok({
      "main.voxel": `${src.replace("        asset thing\n", "        asset thing3\n")}`,
    }).find("composition", "main.voxel#scene");
    expect(scene?.instances[0]?.partitions.map((p) => p.id)).toEqual([
      "body",
      "body/default",
    ]);
  });
});

// ---- A1.5 read-only contract on the real volume/model surface ------------------------------------

describe("A1.5 volumes and models resist accidental mutation through supported operations", () => {
  const model = ok({
    "main.voxel":
      "material m\n    color #102030\ngeometry g\n    size 2 1 1\n    density 2\n    fill m all\n",
  });
  const vol = () => model.find("geometry", "main.voxel#g")?.volume;

  test("volume fields and returned collections are copies or frozen", () => {
    const v = vol();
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
    const material = v?.get(0, 0, 0);
    expect(() => {
      (material as unknown as { color: string }).color = "#FFFFFF";
    }).toThrow();
    // returned collections are fresh: clearing them leaves the volume intact
    v?.cells().length;
    v?.cells().splice(0);
    v?.materialCounts().clear();
    v?.cellKeys().length;
    expect(v?.occupiedCount).toBe(2);
    expect(v?.cells()).toHaveLength(2);
    expect(v?.materialCounts().get("main.voxel#m")).toBe(2);
  });

  test("the cell storage is not reachable as a property", () => {
    const v = vol() as unknown as Record<string, unknown>;
    expect(Object.keys(v).sort()).toEqual([
      "density",
      "occupiedCount",
      "origin",
      "physicalSize",
      "size",
    ]);
    expect(v.cellData).toBeUndefined();
    expect(v.table).toBeUndefined();
  });
});
