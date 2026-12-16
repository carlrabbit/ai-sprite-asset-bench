// A3 regressions: model-local source identity, qualified profile identity, invocation-local intent
// and spatial interface semantics. Everything uses tiny scratch sources (no FRESH assets).

import { describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { bundleOf } from "../../../src/author/bundle";
import {
  type ModelSpec,
  material,
  model,
  production,
} from "../../../src/author/index";
import { selectModel, selectSource } from "../../../src/author/select";
import { author } from "../../../src/authoring/asset";
import { loadRegistry } from "../../../src/authoring/registry";
import { DiskSource, diskImporter } from "../../../src/cli/disk";
import { type Io, run } from "../../../src/cli/main";
import { at, list, must, parseJson, pluck } from "../../unit/authoring/helpers";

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
  loadRegistry(new DiskSource(dir), diskImporter(dir));
const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;

// Tiny geometry sources. The door is an L of four 10 cm cells whose material comes from an
// adjacent module through a relative import; the library has a same-named solid in other colors.
const API = 'from "ai-sprite-asset-bench/author"';
const MAT = (color: string) =>
  `import { material } ${API};\nexport const paint = material("paint", "${color}");\n`;
const L_DOOR = `import { fill, geometry } ${API};
import { paint } from "./mat";

export const door = geometry({
  key: "door",
  size: [3, 2, 1],
  cellCm: 10,
  operations: [
    fill(paint, { from: [0, 0, 0], to: [2, 0, 0] }),
    fill(paint, { from: [0, 1, 0], to: [0, 1, 0] }),
  ],
});
`;
const solid = (
  name: string,
  size: [number, number, number],
  color: string,
) => `import { fill, geometry, material } ${API};
export const ${name} = geometry({
  key: "${name}",
  size: ${JSON.stringify(size)},
  cellCm: 10,
  operations: [fill(material("c", "${color}"))],
});
`;
const MODEL = `import { model } ${API};
import { door } from "./geometry/entrance";
export const fresh = model({ key: "fresh", geometry: [door] });
`;
const libraryModel = (id: string) => ({
  id,
  kind: "fixed_model",
  summary: "scratch model",
  source: "sub/model.ts#thing",
});
const SUB_MODEL = `import { model } ${API};
import { x } from "./geometry/g";
export const thing = model({ key: "thing", geometry: [{ key: "g", geometry: x }] });
`;

function productionTree(): { root: string; lib: string; spec: string } {
  const root = tmp("prod");
  put(root, {
    "production/fresh/model.ts": MODEL,
    "production/fresh/geometry/entrance.ts": L_DOOR,
    "production/fresh/geometry/mat.ts": MAT("#AA2222"),
  });
  const lib = scratchLibrary({
    "geometry/entrance.ts": solid("door", [2, 2, 1], "#00AA00"),
  });
  return { root, lib, spec: join(root, "production/fresh/model.ts") };
}

describe("R1: source identity and model-local geometry", () => {
  test("the CLI resolves the --spec module's own imports, from any cwd, not the library", async () => {
    const { root, lib, spec } = productionTree();
    const cwd = tmp("elsewhere");
    const r = await cliAt(cwd, [
      "resolve",
      "--spec",
      `${spec}#fresh`,
      "--workspace",
      root,
      "--library",
      lib,
      "--name",
      "fresh",
    ]);
    expect(r.code).toBe(0);
    // The production-local L (30 x 20 x 10 cm, four cells), not the library's solid 20 x 20 x 10.
    expect(at(r.json, "occupied_size_cm")).toEqual([30, 20, 10]);
  });

  test("occupancy and material are the production-local ones", () => {
    const { root, lib, spec } = productionTree();
    const a = author(registryOf(lib), {
      use: selectModel(root, `${spec}#fresh`, root),
      name: "fresh",
    });
    const g = must(a.flat.pieces[0]?.voxels, "the door geometry");
    expect(g.occupiedCells).toBe(4);
    expect(Object.values(g.materials)).toEqual([4]);
    const colors = a.lowered.bundle.declarations.flatMap((d) =>
      d.kind === "material" ? [d.color] : [],
    );
    expect(colors).toEqual(["#AA2222"]);
  });

  test("a library model imports relative to its own source directory", () => {
    const lib = scratchLibrary({
      "model/t_sub/manifest.json": json(libraryModel("model.t.sub")),
      "model/t_sub/sub/model.ts": SUB_MODEL,
      // the same relative name beside the manifest and beside the selected source
      "model/t_sub/geometry/g.ts": solid("x", [3, 3, 1], "#111111"),
      "model/t_sub/sub/geometry/g.ts": solid("x", [1, 1, 1], "#222222"),
    });
    const a = author(registryOf(lib), { use: "model.t.sub", name: "t" });
    expect(must(a.flat.pieces[0]?.voxels, "geometry").occupiedCells).toBe(1);
  });

  test("a reusable and a production geometry with the same key keep distinct identities", () => {
    const lib = scratchLibrary({
      "model/t_sub/manifest.json": json(libraryModel("model.t.sub")),
      "model/t_sub/sub/model.ts": SUB_MODEL,
      "model/t_sub/sub/geometry/g.ts": solid("x", [2, 1, 1], "#222222"),
    });
    const root = tmp("ws");
    put(root, {
      "geometry/g.ts": solid("x", [1, 3, 1], "#333333"),
      "mix.ts": `import { model } ${API};
import { x } from "./geometry/g";
export const mix = model({
  key: "mix",
  children: [
    { key: "lib", use: "model.t.sub" },
    { key: "mine", positionCm: [50, 0, 0], inline: { geometry: [{ key: "g", geometry: x }] } },
  ],
});
`,
    });
    const a = author(registryOf(lib), {
      use: selectModel(root, "mix.ts#mix", root),
      name: "mix",
    });
    const refs = a.flat.pieces.map((p) => p.voxels?.ref);
    expect(new Set(refs).size).toBe(2);
    expect(a.flat.pieces.map((p) => p.voxels?.occupiedCells)).toEqual([2, 3]);
    expect(a.lowered.parts.length).toBe(2);
  });

  test("missing, unknown and escaping sources fail with an actionable diagnostic", async () => {
    const { root, spec } = productionTree();
    expect(() => selectModel(root, "production/nope.ts#x", root)).toThrow(
      /not found/,
    );
    expect(() => selectModel(root, `${spec}#nope`, root)).toThrow(
      /no export 'nope' \(exports: fresh\)/,
    );
    expect(() => selectModel(root, "../outside.ts#x", root)).toThrow(
      /outside the workspace/,
    );
    const other = join(tmp("x"), "m.ts");
    writeFileSync(other, "export const x = 1;\n");
    const o = await cliAt(root, [
      "resolve",
      "--spec",
      `${other}#x`,
      "--workspace",
      root,
    ]);
    expect(o.code).not.toBe(0);
    expect(String(at(o.json, "error", "message"))).toMatch(
      /outside the workspace/,
    );
  });
});

describe("R2: profile identity and common selection", () => {
  const PROFILE = (ppu: number) => `import { production } ${API};

export const standard = production({
  key: "standard",
  elevation: 0,
  views: [{ name: "front", azimuth: 0 }, { name: "left", azimuth: 90 }],
  pixelsPerUnit: ${ppu},
  fps: 1,
  depthRange: [-2, 2],
  lightingSpace: "world",
  ambient: 1,
  channels: ["color", "depth"],
});
`;
  const BLOCKS = `import { model } ${API};
export const m = model({
  key: "m",
  children: [
    { key: "b", use: "model.block", parameters: { size_cm: [10, 10, 10], material: "#808080" } },
  ],
});
`;
  const tree = (): { root: string; spec: string } => {
    const root = tmp("profiles");
    put(root, {
      "m.ts": BLOCKS,
      "profiles/indoor/standard.ts": PROFILE(50),
      "profiles/outdoor/standard.ts": PROFILE(100),
    });
    return { root, spec: `${join(root, "m.ts")}#m` };
  };
  const inspect = (root: string, spec: string, profile: string) =>
    cliAt(tmp("cwd"), [
      "inspect",
      "--spec",
      spec,
      "--name",
      "blk",
      "--profile-source",
      join(root, "profiles/indoor/standard.ts"),
      "--profile-source",
      join(root, "profiles/outdoor/standard.ts"),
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
      "workspace/profiles/indoor/standard.ts#standard",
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
      "workspace/profiles/outdoor/standard.ts#standard",
    );
    expect(at(frontOf(outdoor), "x")).toBe(20);
  });

  test("a short name shared by two profiles is ambiguous (as for preview and produce); unknown is explicit", async () => {
    const { root, spec } = tree();
    const amb = await inspect(root, spec, "standard");
    expect(amb.code).not.toBe(0);
    expect(at(amb.json, "error", "code")).toBe("inspect.ambiguous-target");
    const msg = String(at(amb.json, "error", "message"));
    expect(msg).toContain("workspace/profiles/indoor/standard.ts#standard");
    expect(msg).toContain("workspace/profiles/outdoor/standard.ts#standard");
    const unk = await inspect(root, spec, "nope");
    expect(at(unk.json, "error", "code")).toBe("inspect.unknown-target");
  });

  test("the same key with different content in one source is refused", async () => {
    const { root, spec } = tree();
    const r = await cliAt(tmp("cwd"), [
      "resolve",
      "--spec",
      spec,
      "--name",
      "blk",
      "--profile-source",
      join(root, "profiles/indoor/standard.ts"),
      "--profile-source",
      join(root, "profiles/outdoor/standard.ts"),
    ]);
    expect(r.code).toBe(0);
    expect(
      pluck(at(r.json, "profiles"), "id").filter((id) =>
        id.endsWith("#standard"),
      ),
    ).toEqual([
      "workspace/profiles/indoor/standard.ts#standard",
      "workspace/profiles/outdoor/standard.ts#standard",
    ]);
    // a profile source outside the workspace is not silently remapped
    const out = join(tmp("far"), "p.ts");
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
    // conflicting content under one id is refused rather than picking one
    const source = (color: string) =>
      bundleOf("workspace/same.ts", [material("paint", color)]);
    const block = model({
      key: "one",
      pieces: [{ key: "p", sizeCm: [10, 10, 10], material: "#808080" }],
    });
    expect(() =>
      author(registryOf(scratchLibrary({})), {
        use: block,
        production: { sources: [source("#000000"), source("#FFFFFF")] },
      }),
    ).toThrow(/declared differently/);
    void production;
  });
});

describe("R3: invocation-local intent", () => {
  const intentLib = () =>
    scratchLibrary({
      "model/t_door/manifest.json": json({
        id: "model.t.door",
        kind: "fixed_model",
        summary: "a door with its own intrinsic intent",
        source: "model.ts#door",
      }),
      "model/t_door/model.ts": `import { model } ${API};
export const door = model({
  key: "door",
  intent: { state: "intact" },
  children: [
    {
      key: "leaf",
      intent: { detail: "inner" },
      inline: { pieces: [{ key: "b", sizeCm: [10, 10, 10], material: "#808080" }] },
    },
  ],
});
`,
    });
  const spec = model({
    key: "d",
    children: [
      { key: "worn", use: "model.t.door", intent: { state: "worn" } },
      { key: "plain", use: "model.t.door", positionCm: [20, 0, 0] },
      {
        key: "empty",
        use: "model.t.door",
        positionCm: [40, 0, 0],
        intent: {},
      },
    ],
  });
  test("each instance keeps its own explicit record; absence keeps the reusable's; descendants are untouched", () => {
    const reg = registryOf(intentLib());
    const a = author(reg, { use: spec, name: "d" });
    const intent = (path: string) =>
      a.flat.components.find((c) => c.path === path)?.intent;
    expect(intent("d/worn")).toEqual({ state: "worn" });
    expect(intent("d/plain")).toEqual({ state: "intact" });
    expect(intent("d/empty")).toEqual({});
    expect(intent("d/worn/leaf")).toEqual({ detail: "inner" });
    expect(intent("d/empty/leaf")).toEqual({ detail: "inner" });
    // the shared resolved reusable is not mutated; a second authoring is identical
    const b = author(reg, { use: spec, name: "d" });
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
      use: model({
        key: "g",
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
      }),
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
    put(root, {
      "m.ts": `import { model } ${API};
export const m = model({
  key: "d",
  children: [
    { key: "worn", use: "model.t.door", intent: { state: "worn" } },
    { key: "plain", use: "model.t.door", positionCm: [20, 0, 0] },
  ],
});
`,
    });
    const r = await cliAt(root, [
      "inspect",
      "--spec",
      `${join(root, "m.ts")}#m`,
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
  const boxSpec = (extra: object = {}): ModelSpec => ({
    regions: [
      {
        id: "vol",
        kind: "box",
        role: "storage_volume",
        positionCm: [100, 20, 50],
        sizeCm: [20, 30, 40],
        ...extra,
      },
      {
        id: "face",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [0, 0, 10],
        sizeCm: [10, 10],
        stepCm: 1,
      },
      {
        id: "mount",
        kind: "frame",
        role: "attachment_frame",
        positionCm: [5, 6, 7],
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
  const inspect = async (spec: ModelSpec, ...more: string[]) => {
    const root = tmp("spatial");
    put(root, {
      "m.ts": `import { model } ${API};\nexport const m = model(${JSON.stringify({ key: "s", ...spec })});\n`,
    });
    return cliAt(root, [
      "inspect",
      "--spec",
      `${join(root, "m.ts")}#m`,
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
      boxSpec({ quarterTurns: [0, 1, 0] }),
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

  type Region = NonNullable<ModelSpec["regions"]>[number];
  const populate = (region: Region, use: string) =>
    model({
      key: "p",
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
  const bay = (support: boolean): Region => ({
    id: "bay",
    kind: "box",
    role: "storage_volume",
    positionCm: [0, 0, 0],
    sizeCm: [100, 40, 30],
    ...(support ? { support: true } : {}),
  });
  test("supported_population requires the designated support; other placements do not", () => {
    const reg = registryOf(scratchLibrary({}));
    const placed = (support: boolean, use: string) =>
      author(reg, {
        use: populate(bay(support), use),
        name: "p",
      }).flat.components.find((c) => c.path === "p")?.placements[0]?.placed;
    expect(placed(true, "placement.supported_population")).toBe(2);
    expect(() => placed(false, "placement.supported_population")).toThrow(
      /designated support face/,
    );
    expect(placed(false, "placement.grid")).toBe(2);
  });
});

describe("source confinement happens before anything is evaluated", () => {
  const marker = (name: string) =>
    `(globalThis as Record<string, unknown>).${name} = true;\nexport const x = 1;\n`;
  const evaluated = (name: string) =>
    (globalThis as Record<string, unknown>)[name] === true;

  test("a module outside the workspace is rejected without running it", () => {
    const root = tmp("confine");
    const outside = tmp("outside");
    put(outside, { "evil.ts": marker("__a3_outside") });
    expect(() =>
      selectSource(root, join(outside, "evil.ts"), root, "source"),
    ).toThrow(/outside the workspace/);
    expect(evaluated("__a3_outside")).toBe(false);
  });

  test("references must name a TypeScript module", () => {
    const root = tmp("refs");
    put(root, { "a.voxel": "material m\n    color #123456\n" });
    for (const ref of ["a.voxel", "a.voxel#m", "a.ts#"])
      expect(() => selectSource(root, ref, root, "source")).toThrow(
        /must be 'path\/to\/source\.ts'/,
      );
  });

  test("manifest source paths are confined to the library", () => {
    const lib = scratchLibrary({
      "model/t_bad/manifest.json": json({
        id: "model.t.bad",
        kind: "fixed_model",
        summary: "bad source path",
        source: "..\\..\\..\\outside.ts#x",
      }),
    });
    const reg = registryOf(lib);
    expect(reg.diagnostics.map((d) => d.code)).toContain("manifest.no-source");
    expect(() => author(reg, { use: "model.t.bad" })).toThrow(
      /unknown reusable/,
    );
  });
});
