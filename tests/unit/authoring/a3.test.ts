// A3 regressions: model-local source identity, qualified profile identity, invocation-local intent
// and spatial interface semantics. Everything uses tiny scratch sources (no FRESH assets).

import { describe, expect, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { author } from "../../../src/authoring/asset";
import { loadRegistry } from "../../../src/authoring/registry";
import { DiskSource, diskImporter } from "../../../src/cli/disk";
import { type Io, run } from "../../../src/cli/main";
import { at, list, must, parseJson, pluck } from "./helpers";

const repoRoot = resolve(import.meta.dir, "../../..");
const realLib = join(repoRoot, "library");

async function cliAt(cwd: string, args: string[]) {
  let out = "";
  const io: Io = {
    cwd,
    env: {},
    repoRoot,
    out: (t) => {
      out += t;
    },
  };
  const code = await run(args, io);
  return { code, json: parseJson(out) };
}

function put(root: string, files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
}
const tmp = (name: string): string =>
  mkdtempSync(join(tmpdir(), `a3-${name}-`));
/** A scratch library: the real one plus extra files (implementations stay the real ones). */
function scratchLibrary(extra: Record<string, string>): string {
  const dir = tmp("lib");
  cpSync(realLib, dir, { recursive: true });
  put(dir, extra);
  return dir;
}
const registryOf = (dir: string) =>
  loadRegistry(new DiskSource(dir), diskImporter(realLib));
const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;

// Tiny geometry sources. The door is an L of four 10 cm cells whose material comes from an
// adjacent document through a relative import; the library has a same-named solid in other colors.
const MAT = (color: string) => `material paint\n    color ${color}\n`;
const L_DOOR = `import "./mat.voxel" as m

geometry door
    size 3 2 1
    density 10
    fill m.paint from 0 0 0 to 2 0 0
    fill m.paint from 0 1 0 to 0 1 0
`;
const SOLID_DOOR = `material green\n    color #00AA00\n\ngeometry door\n    size 2 2 1\n    density 10\n    fill green all\n`;
const doorSpec = (extra: object = {}) => ({
  voxels: [{ key: "door", ref: "geometry/entrance.voxel#door" }],
  regions: [],
  ...extra,
});

function productionTree(): { root: string; lib: string; spec: string } {
  const root = tmp("prod");
  put(root, {
    "production/fresh/model.json": json(doorSpec()),
    "production/fresh/geometry/entrance.voxel": L_DOOR,
    "production/fresh/geometry/mat.voxel": MAT("#AA2222"),
  });
  const lib = scratchLibrary({
    "geometry/entrance.voxel": SOLID_DOOR,
  });
  return { root, lib, spec: join(root, "production/fresh/model.json") };
}

describe("R1: source identity and model-local geometry", () => {
  test("the CLI resolves voxel references from the --spec file, from any cwd, not the library", async () => {
    const { root, lib, spec } = productionTree();
    const cwd = tmp("elsewhere");
    const out = join(cwd, "debug", "model.voxel");
    const r = await cliAt(cwd, [
      "resolve",
      "--spec",
      spec,
      "--workspace",
      root,
      "--library",
      lib,
      "--name",
      "fresh",
      "--dsl-out",
      out,
    ]);
    expect(r.code).toBe(0);
    // The production-local L (30 x 20 x 10 cm, four cells), not the library's solid 20 x 20 x 10.
    expect(at(r.json, "occupied_size_cm")).toEqual([30, 20, 10]);
    const dsl = readFileSync(out, "utf8");
    expect(dsl.split("\n")[0]).toMatch(
      /^import "\.\.\/workspace\/production\/fresh\/geometry\/entrance\.voxel" as d_/,
    );
    expect(dsl).toContain("asset fresh");
    expect(dsl).not.toContain("material paint");
  });

  test("occupancy and material are the production-local ones; the library keeps its own", () => {
    const { root, lib } = productionTree();
    const reg = registryOf(lib);
    const local = author(reg, {
      inline: doorSpec() as never,
      name: "fresh",
      workspace: {
        files: new DiskSource(root),
        dir: "production/fresh",
      },
    });
    const g = must(local.flat.pieces[0]?.voxels, "the door geometry");
    expect(g.occupiedCells).toBe(4);
    expect(g.materials).toEqual({
      "workspace/production/fresh/geometry/mat.voxel#paint": 4,
    });
    expect(
      local.lowered.snapshot["workspace/production/fresh/geometry/mat.voxel"],
    ).toContain("#AA2222");
    // Without a workspace the same reference means the library's geometry at its root.
    const lib2 = author(reg, { inline: doorSpec() as never, name: "fresh" });
    const h = must(lib2.flat.pieces[0]?.voxels, "the library door");
    expect(h.occupiedCells).toBe(4); // the library's 2 x 2 x 1 solid
    expect(h.materials).toEqual({ "geometry/entrance.voxel#green": 4 });
  });

  test("a manifest source in a subdirectory resolves its geometry from that source's directory", () => {
    const lib = scratchLibrary({
      "model/t_sub/manifest.json": json({
        id: "model.t.sub",
        kind: "fixed_model",
        summary: "subdir source",
        source: "sub/model.json",
      }),
      "model/t_sub/sub/model.json": json({
        voxels: [{ key: "g", ref: "geometry/g.voxel#x" }],
        regions: [],
      }),
      // the same relative name beside the manifest (not the selected source) and in the source's directory
      "model/t_sub/geometry/g.voxel": `material a\n    color #111111\n\ngeometry x\n    size 3 3 1\n    density 10\n    fill a all\n`,
      "model/t_sub/sub/geometry/g.voxel": `material b\n    color #222222\n\ngeometry x\n    size 1 1 1\n    density 10\n    fill b all\n`,
    });
    const a = author(registryOf(lib), { use: "model.t.sub", name: "t" });
    const g = must(a.flat.pieces[0]?.voxels, "the geometry");
    expect(g.doc).toBe("model/t_sub/sub/geometry/g.voxel");
    expect(g.occupiedCells).toBe(1);
  });

  test("a reusable and an inline production component with the same file name keep distinct identities", () => {
    const lib = scratchLibrary({
      "model/t_sub/manifest.json": json({
        id: "model.t.sub",
        kind: "fixed_model",
        summary: "subdir source",
        source: "sub/model.json",
      }),
      "model/t_sub/sub/model.json": json({
        voxels: [{ key: "g", ref: "geometry/g.voxel#x" }],
        regions: [],
      }),
      "model/t_sub/sub/geometry/g.voxel": `material b\n    color #222222\n\ngeometry x\n    size 2 1 1\n    density 10\n    fill b all\n`,
    });
    const root = tmp("ws");
    put(root, {
      "geometry/g.voxel": `material c\n    color #333333\n\ngeometry x\n    size 1 3 1\n    density 10\n    fill c all\n`,
    });
    const a = author(registryOf(lib), {
      name: "mix",
      workspace: { files: new DiskSource(root), dir: "" },
      inline: {
        regions: [],
        children: [
          { key: "lib", use: "model.t.sub" },
          {
            key: "mine",
            position_cm: [50, 0, 0],
            inline: {
              voxels: [{ key: "g", ref: "geometry/g.voxel#x" }],
              regions: [],
            },
          },
        ],
      } as never,
    });
    expect(a.flat.pieces.map((p) => p.voxels?.doc)).toEqual([
      "model/t_sub/sub/geometry/g.voxel",
      "workspace/geometry/g.voxel",
    ]);
    const keys = Object.keys(a.lowered.snapshot).sort();
    expect(keys).toContain("model/t_sub/sub/geometry/g.voxel");
    expect(keys).toContain("workspace/geometry/g.voxel");
    expect(a.lowered.parts.length).toBe(2);
  });

  test("missing and escaping sources fail with an actionable path diagnostic", async () => {
    const { root, lib, spec } = productionTree();
    const reg = registryOf(lib);
    const ws = { files: new DiskSource(root), dir: "production/fresh" };
    const run1 = (ref: string) =>
      author(reg, {
        inline: { voxels: [{ key: "d", ref }], regions: [] } as never,
        workspace: ws,
      });
    expect(() => run1("geometry/nope.voxel#door")).toThrow(
      /workspace source document 'production\/fresh\/geometry\/nope\.voxel' was not found/,
    );
    expect(() => run1("../../../../outside.voxel#door")).toThrow(
      /leaves the workspace root/,
    );
    // through the CLI
    writeFileSync(
      spec,
      json({
        voxels: [{ key: "d", ref: "../../../outside.voxel#d" }],
        regions: [],
      }),
    );
    const r = await cliAt(root, [
      "resolve",
      "--spec",
      spec,
      "--workspace",
      root,
    ]);
    expect(r.code).not.toBe(0);
    expect(String(at(r.json, "error", "message"))).toMatch(/workspace root/);
    // a spec outside the workspace
    const other = join(tmp("x"), "m.json");
    writeFileSync(other, json({ regions: [] }));
    const o = await cliAt(root, [
      "resolve",
      "--spec",
      other,
      "--workspace",
      root,
    ]);
    expect(o.code).not.toBe(0);
    expect(String(at(o.json, "error", "message"))).toMatch(
      /outside the workspace/,
    );
  });

  test("an import that leaves its root, or a library import into the workspace namespace, is refused", () => {
    const root = tmp("imp");
    put(root, {
      "a.voxel": `import "../x.voxel" as x\n\ngeometry g\n    size 1 1 1\n    density 10\n`,
    });
    const reg = registryOf(scratchLibrary({}));
    expect(() =>
      author(reg, {
        inline: {
          voxels: [{ key: "g", ref: "a.voxel#g" }],
          regions: [],
        } as never,
        workspace: { files: new DiskSource(root), dir: "" },
      }),
    ).toThrow(/not a relative path inside its own workspace root/);
  });
});

describe("R2: profile identity and common selection", () => {
  const PROFILE = (ppu: number) => `import "../shared/common.voxel" as c

production standard
    projection orthographic
    elevation 0
    views
        front 0
        left 90
    pixels_per_unit ${ppu}
    fps 1
    depth_range -2 2
    lighting_space world
    ambient 1
    channels
        color
        depth
`;
  const tree = (): { root: string; spec: string } => {
    const root = tmp("profiles");
    put(root, {
      "m.json": json({
        children: [
          {
            key: "b",
            use: "model.block",
            parameters: { size_cm: [10, 10, 10], material: "#808080" },
          },
        ],
        regions: [],
      }),
      "profiles/indoor/standard.voxel": PROFILE(50),
      "profiles/outdoor/standard.voxel": PROFILE(100),
      "profiles/shared/common.voxel": `material shared\n    color #FFFFFF\n`,
    });
    return { root, spec: join(root, "m.json") };
  };
  const inspect = (root: string, spec: string, profile: string) =>
    cliAt(tmp("cwd"), [
      "inspect",
      "--spec",
      spec,
      "--name",
      "blk",
      "--profile-source",
      join(root, "profiles/indoor/standard.voxel"),
      "--profile-source",
      join(root, "profiles/outdoor/standard.voxel"),
      "--project",
      "20,10,10",
      "--profile",
      profile,
    ]);

  test("same-named profiles in different documents both survive; qualified selection picks one", async () => {
    const { root, spec } = tree();
    const indoor = await inspect(
      root,
      spec,
      "workspace/profiles/indoor/standard.voxel#standard",
    );
    expect(indoor.code).toBe(0);
    const frontOf = (r: { json: unknown }) =>
      must(
        list(at(r.json, "projection", "views")).find(
          (v) => at(v, "view") === "front",
        ),
        "front view",
      );
    expect(at(frontOf(indoor), "x")).toBe(10);
    const outdoor = await inspect(
      root,
      spec,
      "workspace/profiles/outdoor/standard.voxel#standard",
    );
    expect(at(frontOf(outdoor), "x")).toBe(20);
  });

  test("a short name shared by two profiles is ambiguous (as for preview and produce); unknown is explicit", async () => {
    const { root, spec } = tree();
    const amb = await inspect(root, spec, "standard");
    expect(amb.code).not.toBe(0);
    expect(at(amb.json, "error", "code")).toBe("inspect.ambiguous-target");
    const msg = String(at(amb.json, "error", "message"));
    expect(msg).toContain("workspace/profiles/indoor/standard.voxel#standard");
    expect(msg).toContain("workspace/profiles/outdoor/standard.voxel#standard");
    const unk = await inspect(root, spec, "nope");
    expect(at(unk.json, "error", "code")).toBe("inspect.unknown-target");
  });

  test("profile documents keep their import closure; the same key with different content is refused", async () => {
    const { root, spec } = tree();
    const r = await cliAt(tmp("cwd"), [
      "resolve",
      "--spec",
      spec,
      "--name",
      "blk",
      "--profile-source",
      join(root, "profiles/indoor/standard.voxel"),
      "--profile-source",
      join(root, "profiles/outdoor/standard.voxel"),
    ]);
    expect(r.code).toBe(0);
    expect(
      pluck(at(r.json, "profiles"), "id").filter((id) =>
        id.endsWith("#standard"),
      ),
    ).toEqual([
      "workspace/profiles/indoor/standard.voxel#standard",
      "workspace/profiles/outdoor/standard.voxel#standard",
    ]);
    // a profile source outside the workspace is not silently remapped
    const out = join(tmp("far"), "p.voxel");
    writeFileSync(out, PROFILE(10));
    const bad = await cliAt(root, [
      "resolve",
      "--spec",
      spec,
      "--profile-source",
      out,
    ]);
    expect(bad.code).not.toBe(0);
    expect(String(at(bad.json, "error", "message"))).toMatch(
      /outside the workspace/,
    );
    // library-level: conflicting content under one key, and the reserved generated key
    const reg = registryOf(scratchLibrary({}));
    const base = {
      use: "model.block",
      parameters: { size_cm: [10, 10, 10], material: "#808080" },
    };
    const prod = productionTree();
    expect(() =>
      author(registryOf(prod.lib), {
        inline: doorSpec() as never,
        name: "fresh",
        workspace: {
          files: new DiskSource(prod.root),
          dir: "production/fresh",
        },
        production: {
          documents: {
            "workspace/production/fresh/geometry/mat.voxel": MAT("#000000"),
          },
        },
      }),
    ).toThrow(/collides with another source document/);
    expect(() =>
      author(reg, {
        ...base,
        production: { documents: { "__authoring/model.voxel": "" } },
      }),
    ).toThrow(/reserved/);
  });
});

describe("R3: invocation-local intent", () => {
  const intentLib = () =>
    scratchLibrary({
      "model/t_door/manifest.json": json({
        id: "model.t.door",
        kind: "fixed_model",
        summary: "a door with its own intrinsic intent",
        source: "source.json",
      }),
      "model/t_door/source.json": json({
        intent: { state: "intact" },
        children: [
          {
            key: "leaf",
            intent: { detail: "inner" },
            inline: {
              pieces: [
                {
                  key: "b",
                  min_cm: [0, 0, 0],
                  size_cm: [10, 10, 10],
                  material: "#808080",
                },
              ],
              regions: [],
            },
          },
        ],
        regions: [],
      }),
    });
  const spec = {
    regions: [],
    children: [
      { key: "worn", use: "model.t.door", intent: { state: "worn" } },
      { key: "plain", use: "model.t.door", position_cm: [20, 0, 0] },
      {
        key: "empty",
        use: "model.t.door",
        position_cm: [40, 0, 0],
        intent: {},
      },
    ],
  };
  test("each instance keeps its own explicit record; absence keeps the reusable's; descendants are untouched", () => {
    const reg = registryOf(intentLib());
    const a = author(reg, { inline: spec as never, name: "d" });
    const intent = (path: string) =>
      a.flat.components.find((c) => c.path === path)?.intent;
    expect(intent("d/worn")).toEqual({ state: "worn" });
    expect(intent("d/plain")).toEqual({ state: "intact" });
    expect(intent("d/empty")).toEqual({});
    expect(intent("d/worn/leaf")).toEqual({ detail: "inner" });
    expect(intent("d/empty/leaf")).toEqual({ detail: "inner" });
    // the shared resolved reusable is not mutated; a second authoring is identical
    const b = author(reg, { inline: spec as never, name: "d" });
    expect(b.flat.components.map((c) => c.intent)).toEqual(
      a.flat.components.map((c) => c.intent),
    );
    // published metadata is not inferred from instance intent
    expect(JSON.stringify(reg.manifest("model.t.door"))).not.toContain("worn");
  });
  test("placement-group intent is retained on every generated instance only", () => {
    const reg = registryOf(intentLib());
    const a = author(reg, {
      name: "g",
      inline: {
        regions: [],
        children: [
          {
            key: "shelf",
            use: "model.shelf.standard",
            parameters: {
              width_cm: 120,
              depth_cm: 40,
              height_cm: 104,
              tiers: 2,
            },
          },
          {
            key: "goods",
            intent: { stock: "display" },
            place: {
              use: "placement.supported_population",
              region: "shelf:compartment_0",
              candidates: [{ use: "model.goods.crate" }],
              count: 2,
              orientations: [[1, 0, 0]],
            },
          },
        ],
      } as never,
    });
    const goods = a.flat.components.filter((c) =>
      c.path.startsWith("g/goods."),
    );
    expect(goods.length).toBeGreaterThanOrEqual(2);
    for (const c of goods.filter((x) => x.path.split("/").length === 2))
      expect(c.intent).toEqual({ stock: "display" });
    expect(
      a.flat.components.find((c) => c.path === "g/shelf")?.intent,
    ).toBeUndefined();
  });
  test("selective inspection exposes the instance-local intent", async () => {
    const lib = intentLib();
    const root = tmp("intent");
    put(root, { "m.json": json(spec) });
    const r = await cliAt(root, [
      "inspect",
      "--spec",
      join(root, "m.json"),
      "--library",
      lib,
      "--name",
      "d",
      "--component",
      "d/worn",
      "--component",
      "d/plain",
    ]);
    expect(r.code).toBe(0);
    expect(at(r.json, "selection", "components", 0, "intent")).toEqual({
      state: "worn",
    });
    expect(at(r.json, "selection", "components", 1, "intent")).toEqual({
      state: "intact",
    });
  });
});

describe("R4: spatial interface semantics", () => {
  const boxSpec = (extra: object = {}) => ({
    regions: [
      {
        id: "vol",
        kind: "box",
        role: "storage_volume",
        position_cm: [100, 20, 50],
        size_cm: [20, 30, 40],
        ...extra,
      },
      {
        id: "face",
        kind: "planar_region",
        role: "exterior_surface",
        position_cm: [0, 0, 10],
        size_cm: [10, 10],
        step_cm: 1,
      },
      {
        id: "mount",
        kind: "frame",
        role: "attachment_frame",
        position_cm: [5, 6, 7],
      },
    ],
    children: [
      {
        key: "other",
        use: "model.block",
        parameters: { size_cm: [10, 10, 10], material: "#808080" },
      },
    ],
  });
  const inspect = async (spec: object, ...more: string[]) => {
    const root = tmp("spatial");
    put(root, { "m.json": json(spec) });
    return cliAt(root, [
      "inspect",
      "--spec",
      join(root, "m.json"),
      "--name",
      "s",
      ...more,
    ]);
  };
  const pt = (v: unknown): [number, number, number] => {
    const [x, y, z] = list(v).map(Number);
    return [must(x, "x"), must(y, "y"), must(z, "z")];
  };

  test("a box region reports its eight corners and projects them through the profile", async () => {
    const r = await inspect(
      boxSpec(),
      "--region",
      "s:vol",
      "--ppu",
      "100",
      "--profile",
      "s_production",
    );
    expect(r.code).toBe(0);
    const corners = list(
      at(r.json, "selection", "regions", 0, "corners_cm"),
    ).map(pt);
    expect(corners.length).toBe(8);
    expect(new Set(corners.map((c) => c.join(","))).size).toBe(8);
    const col = (i: number) => corners.map((c) => c[i] as number);
    expect([
      Math.min(...col(0)),
      Math.min(...col(1)),
      Math.min(...col(2)),
    ]).toEqual([100, 20, 50]);
    expect([
      Math.max(...col(0)),
      Math.max(...col(1)),
      Math.max(...col(2)),
    ]).toEqual([120, 50, 90]);
    // no unrelated component in the selection
    expect(list(at(r.json, "selection", "components")).length).toBe(0);
    const views = list(
      at(r.json, "selection_projection", "regions", 0, "views"),
    );
    const view = (n: string) =>
      must(
        views.find((v) => at(v, "view") === n),
        n,
      );
    // 100 px/m; the far corner is [120,50,90] cm
    const far = (n: string) => list(at(view(n), "corners"))[6];
    expect([at(far("front"), "x"), at(far("front"), "y")]).toEqual([120, -50]);
    expect(at(far("front"), "depth_m")).toBeCloseTo(0.9, 9);
    expect([at(far("left"), "x"), at(far("left"), "y")]).toEqual([-90, -50]);
    expect(at(far("left"), "depth_m")).toBeCloseTo(1.2, 9);
  });

  test("a rotated box, a planar region and a frame each report their own typed geometry", async () => {
    const rot = await inspect(
      boxSpec({ quarter_turns: [0, 1, 0] }),
      "--region",
      "s:vol",
    );
    const c = list(at(rot.json, "selection", "regions", 0, "corners_cm")).map(
      pt,
    );
    const extent = (i: number) =>
      Math.max(...c.map((p) => p[i] as number)) -
      Math.min(...c.map((p) => p[i] as number));
    expect([extent(0), extent(1), extent(2)]).toEqual([40, 30, 20]); // W and D swapped by the quarter turn
    const mixed = await inspect(
      boxSpec(),
      "--region",
      "s:face",
      "--region",
      "s:mount",
    );
    expect(
      list(at(mixed.json, "selection", "regions", 0, "corners_cm")).length,
    ).toBe(4);
    expect(at(mixed.json, "selection", "regions", 0, "normal")).toEqual([
      0, 0, 1,
    ]);
    const frame = at(mixed.json, "selection", "regions", 1);
    expect(frame).not.toHaveProperty("corners_cm");
    expect(at(frame, "frame", "origin_cm")).toEqual([5, 6, 7]);
  });

  test("a designated support face is reported; an unmarked box has none", async () => {
    const withSupport = await inspect(
      boxSpec({ support: true }),
      "--region",
      "s:vol",
    );
    expect(
      list(
        at(
          withSupport.json,
          "selection",
          "regions",
          0,
          "support",
          "corners_cm",
        ),
      ).length,
    ).toBe(4);
    expect(
      at(withSupport.json, "selection", "regions", 0, "support", "normal"),
    ).toEqual([0, 0, 1]);
    const without = await inspect(boxSpec(), "--region", "s:vol");
    expect(at(without.json, "selection", "regions", 0)).not.toHaveProperty(
      "support",
    );
  });

  const populate = (region: object, use: string) => ({
    regions: [region],
    children: [
      {
        key: "goods",
        place: {
          use,
          region: "bay",
          candidates: [{ use: "model.goods.crate" }],
          count: 2,
          orientations: [[1, 0, 0]],
          ...(use === "placement.grid"
            ? { options: { pitch_cm: [25, 20] } }
            : {}),
        },
      },
    ],
  });
  const bay = (support: boolean) => ({
    id: "bay",
    kind: "box",
    role: "storage_volume",
    position_cm: [0, 0, 0],
    size_cm: [100, 40, 30],
    ...(support ? { support: true } : {}),
  });
  test("supported_population requires the designated support; other placements do not", () => {
    const reg = registryOf(scratchLibrary({}));
    const ok = author(reg, {
      inline: populate(bay(true), "placement.supported_population") as never,
      name: "p",
    });
    expect(
      ok.flat.components.find((c) => c.path === "p")?.placements[0]?.placed,
    ).toBe(2);
    expect(() =>
      author(reg, {
        inline: populate(bay(false), "placement.supported_population") as never,
        name: "p",
      }),
    ).toThrow(/designated support face/);
    const grid = author(reg, {
      inline: populate(bay(false), "placement.grid") as never,
      name: "p",
    });
    expect(
      grid.flat.components.find((c) => c.path === "p")?.placements[0]?.placed,
    ).toBe(2);
  });
});

describe("path confinement happens before any file is read", () => {
  const G = `material m\n    color #123456\n\ngeometry x\n    size 1 1 1\n    density 10\n    fill m all\n`;
  /** A workspace that records every path the reader is asked for. */
  const recording = (files: Record<string, string>) => {
    const reads: string[] = [];
    return {
      reads,
      files: {
        read: (p: string) => {
          reads.push(p);
          return files[p] ?? null;
        },
        list: () => [],
      },
    };
  };
  const refs = (ws: ReturnType<typeof recording>, dir: string, ref: string) =>
    author(registryOf(scratchLibrary({})), {
      inline: { voxels: [{ key: "g", ref }], regions: [] } as never,
      workspace: { files: ws.files, dir },
    });

  test("backslashes, absolute and drive-qualified paths are rejected with no reader call", () => {
    for (const ref of [
      "..\\..\\evil.voxel#x",
      "sub\\g.voxel#x",
      "/etc/g.voxel#x",
      "C:/g.voxel#x",
      "C:g.voxel#x",
      "\\\\host\\share\\g.voxel#x",
    ]) {
      const ws = recording({ "g.voxel": G });
      expect(() => refs(ws, "d", ref)).toThrow(/not a valid relative path/);
      expect(ws.reads).toEqual([]);
    }
  });

  test("a traversal out of the workspace is rejected with no reader call", () => {
    const ws = recording({ "g.voxel": G });
    expect(() => refs(ws, "d", "../../g.voxel#x")).toThrow(
      /leaves the workspace root/,
    );
    expect(ws.reads).toEqual([]);
  });

  test("valid parent references that stay inside the root still resolve", () => {
    const ws = recording({ "shared/g.voxel": G });
    const a = refs(ws, "d/e", "../../shared/g.voxel#x");
    expect(a.flat.pieces[0]?.voxels?.doc).toBe("workspace/shared/g.voxel");
    expect(ws.reads).toEqual(["shared/g.voxel"]);
  });

  test("imports with backslashes or leaving the root are refused; valid parent imports work", () => {
    const bad = (imp: string) => {
      const ws = recording({
        "a.voxel": `import "${imp}" as x\n\ngeometry g\n    size 1 1 1\n    density 10\n`,
      });
      expect(() => refs(ws, "", "a.voxel#g")).toThrow();
      expect(ws.reads).toEqual(["a.voxel"]); // only the importing document was read
    };
    bad("..\\x.voxel");
    bad("../x.voxel");
    bad("C:/x.voxel");
    const ws = recording({
      "sub/a.voxel": `import "../mat.voxel" as m\n\ngeometry g\n    size 1 1 1\n    density 10\n    fill m.m all\n`,
      "mat.voxel": "material m\n    color #123456\n",
    });
    const ok = refs(ws, "", "sub/a.voxel#g");
    expect(Object.keys(ok.lowered.snapshot)).toContain("workspace/mat.voxel");
  });

  test("library keys may not use the workspace or generated namespaces; manifest paths are validated too", () => {
    const reg = registryOf(scratchLibrary({}));
    for (const ref of ["workspace/g.voxel#x", "__authoring/g.voxel#x"])
      expect(() =>
        author(reg, {
          inline: { voxels: [{ key: "g", ref }], regions: [] } as never,
        }),
      ).toThrow(/reserved namespace/);
    const lib = scratchLibrary({
      "model/t_bad/manifest.json": json({
        id: "model.t.bad",
        kind: "fixed_model",
        summary: "bad source path",
        source: "..\\..\\..\\outside.json",
      }),
    });
    expect(() => author(registryOf(lib), { use: "model.t.bad" })).toThrow(
      /not a valid relative path/,
    );
  });
});
