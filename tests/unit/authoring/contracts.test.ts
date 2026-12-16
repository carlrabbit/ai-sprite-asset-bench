import { describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  defineDetailing,
  list as listOption,
  model,
  string as stringOption,
} from "../../../src/author/index";
import { author } from "../../../src/authoring/asset";
import { type Grid, put } from "../../../src/authoring/effects";
import { loadRegistry } from "../../../src/authoring/registry";
import {
  type AuthoringWire,
  toBase64,
  validateWire,
} from "../../../src/authoring/wire";
import { DiskSource, diskImporter } from "../../../src/cli/disk";
import { type Io, run } from "../../../src/cli/main";
import { compileBundle } from "../../../src/domain";
import { prepareDetail } from "../../../src/plugin/detail";
import { planRealization } from "../../../src/realize/plan";
import { at, list, must, parseJson, pluck } from "./helpers";

const repoRoot = resolve(import.meta.dir, "../../..");
const lib = join(repoRoot, "library");

async function cli(args: string[]) {
  let out = "";
  const io: Io = {
    cwd: repoRoot,
    env: {},
    repoRoot,
    out: (t) => {
      out += t;
    },
  };
  const code = await run(args, io);
  return { code, json: parseJson(out) };
}

const manifest = (m: object) => `${JSON.stringify(m, null, 2)}\n`;
/** A scratch copy of the repository library plus extra manifests. */
function scratch(extra: Record<string, object>): string {
  const dir = mkdtempSync(join(tmpdir(), "m8lib-"));
  cpSync(lib, dir, { recursive: true });
  for (const [path, m] of Object.entries(extra)) {
    mkdirSync(join(dir, path), { recursive: true });
    writeFileSync(join(dir, path, "manifest.json"), manifest(m));
  }
  return dir;
}

describe("operation identity drives invocation", () => {
  const stamp = {
    id: "detailing.test_stamp",
    kind: "detailing",
    summary: "test-only: paints one cell with the given color",
    source: "stamp.ts#stamp",
  };
  const run1 = (use: string, parameters: Record<string, unknown>) => {
    const dir = scratch({ "detailing/test_stamp": stamp });
    const calls: string[] = [];
    const disk = diskImporter(lib);
    const reg = loadRegistry(new DiskSource(dir), (m, rel, name) =>
      name === "stamp"
        ? defineDetailing(
            {
              color: stringOption({ required: true, description: "#RRGGBB" }),
              cell: listOption({ description: "[i, j]" }),
            },
            (g: Grid, p) => {
              calls.push(String(p.color));
              const [i, j] = (p.cell as number[] | undefined) ?? [0, 0];
              put(g, i as number, j as number, [1, 2, 3]);
            },
          )
        : disk(m, rel, name),
    );
    const a = author(reg, {
      use: model({
        key: "t",
        regions: [
          {
            id: "f",
            kind: "planar_region",
            role: "exterior_surface",
            positionCm: [0, 0, 10],
            sizeCm: [10, 10],
            stepCm: 1,
            targets: ["b"],
          },
        ],
        children: [
          {
            key: "b",
            use: "model.block",
            parameters: { size_cm: [10, 10, 10], material: "#808080" },
          },
        ],
        effects: [{ region: "f", use, parameters }],
      }),
      name: "t",
    });
    return { a, calls };
  };
  test("the manifest id selects the scratch implementation, not a built-in table", () => {
    const { a, calls } = run1("detailing.test_stamp", {
      color: "#FFFFFF",
      cell: [2, 3],
    });
    expect(calls).toEqual(["#FFFFFF"]);
    const patch = a.appearance.patches[0];
    expect(patch).toBeDefined();
    const o = (3 * (patch?.width ?? 0) + 2) * 4;
    expect([...(patch?.rgba.slice(o, o + 4) ?? [])]).toEqual([1, 2, 3, 255]);
  });
  test("invalid kind, unknown id and undeclared options are diagnosed with actionable text", () => {
    expect(() => run1("model.block", {})).toThrow(/not a detailing operation/);
    expect(() => run1("detailing.no_such", {})).toThrow(
      /unknown detailing operation/,
    );
    expect(() => run1("detailing.test_stamp", { colour: "#FFFFFF" })).toThrow(
      /colour|unknown/i,
    );
    expect(() => run1("detailing.test_stamp", {})).toThrow(/color/);
  });
  test("placement and selection are invoked by canonical id too", () => {
    const sa = author(loadRegistry(new DiskSource(lib), diskImporter(lib)), {
      use: "assembly.shop.miniature",
      name: "shop",
    });
    expect(
      sa.flat.components.find((c) => c.path === "shop")?.placements[0]?.placed,
    ).toBe(3);
  });
});

describe("metadata commands do not invoke implementations or read sources", () => {
  test("discover/describe/vocabulary never import or evaluate anything; soft and hard facets", async () => {
    const mk = (
      id: string,
      intrinsic: object | undefined,
      extra: object = {},
    ) => ({
      id,
      kind: "fixed_model",
      category: "furniture.shelving",
      ...(intrinsic ? { intrinsic } : {}),
      source: "source.ts#thing",
      ...extra,
    });
    let dir = scratch({
      "model/t_steel": mk("model.t.steel", { material: ["stainless_steel"] }),
      "model/t_wood": mk("model.t.wood", { material: ["wood"] }),
      "model/t_none": mk("model.t.none", undefined),
      "detailing/sentinel": {
        id: "detailing.sentinel",
        kind: "detailing",
        summary: "s",
        source: "source.ts#thing",
      },
    });
    const added = ["model/t_steel", "model/t_wood", "model/t_none"];
    const sources = [...added, "detailing/sentinel"];
    for (const path of sources)
      writeFileSync(
        join(dir, path, "source.ts"),
        `import { ${path.startsWith("model") ? "model" : "defineDetailing"} as make } from "ai-sprite-asset-bench/author";
export const thing = ${path.startsWith("model") ? 'make({ key: "thing", pieces: [{ key: "p", sizeCm: [1, 1, 1], material: "#808080" }] })' : "make({}, () => {})"};\n`,
      );
    // Generate the scratch catalog, then replace every scratch source in a copy with one that
    // fails when evaluated: the metadata commands below must not notice.
    const gen = await cli(["catalog", "generate", "--library", dir]);
    expect(gen.code).toBe(0);
    const trapped = mkdtempSync(join(tmpdir(), "m8trap-"));
    cpSync(dir, trapped, { recursive: true });
    for (const path of sources)
      writeFileSync(
        join(trapped, path, "source.ts"),
        'throw new Error("a metadata command evaluated a source");\n',
      );
    dir = trapped;
    const hard = await cli([
      "discover",
      "--library",
      dir,
      "--category",
      "furniture.shelving",
      "--facet",
      "material=stainless_steel",
    ]);
    expect(pluck(at(hard.json, "candidates"), "id")).toContain("model.t.steel");
    expect(pluck(at(hard.json, "candidates"), "id")).not.toContain(
      "model.t.wood",
    );
    expect(pluck(at(hard.json, "candidates"), "id")).not.toContain(
      "model.t.none",
    );
    const soft = await cli([
      "discover",
      "--library",
      dir,
      "--category",
      "furniture.shelving",
      "--prefer",
      "material=stainless_steel",
    ]);
    const by = Object.fromEntries(
      list(at(soft.json, "candidates")).map((c) => [
        String(at(c, "id")),
        at(c, "preference"),
      ]),
    );
    expect(at(by["model.t.steel"], "matched")).toEqual([
      "material.stainless_steel",
    ]);
    expect(at(by["model.t.wood"], "mismatched")).toEqual([
      "material.stainless_steel",
    ]);
    expect(at(by["model.t.none"], "unspecified")).toEqual([
      "material.stainless_steel",
    ]);
    // describe of an operation with a missing implementation file and never-read model sources: metadata only.
    expect(
      (await cli(["describe", "detailing.sentinel", "--library", dir])).code,
    ).toBe(0);
    expect(
      (await cli(["describe", "model.t.steel", "--library", dir])).code,
    ).toBe(0);
    expect((await cli(["vocabulary", "facets", "--library", dir])).code).toBe(
      0,
    );
  });
});

describe("source-owned profiles and projected inspection", () => {
  const PROFILE = `import { production } from "ai-sprite-asset-bench/author";

export const litSides = production({
  key: "lit_sides",
  elevation: 0,
  views: [{ name: "front", azimuth: 0 }, { name: "left", azimuth: 90 }],
  pixelsPerUnit: 100,
  fps: 1,
  depthRange: [-2, 2],
  lightingSpace: "world",
  ambient: 0.5,
  lights: [{ direction: [0, 0, 1], intensity: 0.25 }],
  channels: ["color", "depth"],
});
`;
  const COLOR_ONLY = PROFILE.replace("lit_sides", "plain_color").replace(
    '["color", "depth"]',
    '["color"]',
  );
  test("a nondefault source-authored profile is compiled with the model and selectable", async () => {
    const dir = mkdtempSync(join(tmpdir(), "m8prof-"));
    const f = join(dir, "lit.ts");
    const g = join(dir, "plain.ts");
    writeFileSync(f, PROFILE);
    writeFileSync(g, COLOR_ONLY);
    const r = await cli([
      "resolve",
      "--use",
      "model.block",
      "--param",
      "size_cm=[10,10,10]",
      "--param",
      "material=#808080",
      "--name",
      "blk",
      "--workspace",
      dir,
      "--profile-source",
      f,
      "--profile-source",
      g,
    ]);
    expect(r.code).toBe(0);
    const names = pluck(at(r.json, "profiles"), "name").sort();
    expect(names).toEqual(["blk_production", "lit_sides", "plain_color"]);
  });
  test("inspection selects only the requested frames and projects through the selected profile", async () => {
    const dir = mkdtempSync(join(tmpdir(), "m8proj-"));
    const f = join(dir, "lit.ts");
    writeFileSync(f, PROFILE);
    const spec = join(dir, "m.ts");
    writeFileSync(
      spec,
      `import { model } from "ai-sprite-asset-bench/author";
export const m = model({
  key: "blk",
  regions: [
    {
      id: "front",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 0, 10],
      sizeCm: [10, 10],
      stepCm: 1,
    },
  ],
  children: [
    { key: "b", use: "model.block", parameters: { size_cm: [10, 10, 10], material: "#808080" } },
  ],
});
`,
    );
    const r = await cli([
      "inspect",
      "--spec",
      `${spec}#m`,
      "--name",
      "blk",
      "--profile-source",
      f,
      "--region",
      "blk:front",
      "--project",
      "20,10,10",
      "--profile",
      "workspace/lit.ts#lit_sides",
    ]);
    expect(r.code).toBe(0);
    expect(list(at(r.json, "selection", "regions")).length).toBe(1);
    expect(list(at(r.json, "selection", "components")).length).toBe(0);
    expect(at(r.json, "selection", "regions", 0, "frame", "origin_cm")).toEqual(
      [0, 0, 10],
    );
    expect(
      list(at(r.json, "selection", "regions", 0, "corners_cm")).length,
    ).toBe(4);
    const views = list(at(r.json, "projection", "views"));
    const view = (name: string) =>
      must(
        views.find((v) => at(v, "view") === name),
        `the ${name} view`,
      );
    const front = view("front");
    expect([at(front, "x"), at(front, "y"), at(front, "depth_m")]).toEqual([
      20, -10, 0.1,
    ]);
    const left = view("left");
    expect([at(left, "x"), at(left, "y")]).toEqual([-10, -10]);
    expect(at(left, "depth_m")).toBeCloseTo(0.2, 9);
  });
});

describe("wire preflight refuses before any native work", () => {
  const goodWire = () => {
    const a = author(loadRegistry(new DiskSource(lib), diskImporter(lib)), {
      use: "assembly.shop.miniature",
      name: "shop",
    });
    return { a, wire: JSON.parse(JSON.stringify(a.wire)) as AuthoringWire };
  };
  test("valid-length base64 with the wrong decoded length, alpha 128 and non-base64", () => {
    const { wire } = goodWire();
    const p = must(wire.patches[0], "the first patch");
    const wrongLength = {
      ...wire,
      patches: [
        { ...p, data: toBase64(new Uint8Array(p.width * p.height * 4 - 3)) },
        ...wire.patches.slice(1),
      ],
    };
    expect(validateWire(wrongLength).ok).toBe(false);
    const bytes = new Uint8Array(p.width * p.height * 4);
    bytes[3] = 128;
    const alpha = {
      ...wire,
      patches: [{ ...p, data: toBase64(bytes) }, ...wire.patches.slice(1)],
    };
    const r = validateWire(alpha);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/alpha 128/);
    const junk = {
      ...wire,
      patches: [
        { ...p, data: "!".repeat(p.data.length) },
        ...wire.patches.slice(1),
      ],
    };
    expect(validateWire(junk).ok).toBe(false);
  });
  test("a patch wider than the actual GPU maximum is refused with a small height", () => {
    const { a, wire } = goodWire();
    const r = compileBundle(a.lowered.bundle);
    if (!r.ok) throw new Error("setup");
    const plan = planRealization(r.model, {
      kind: "asset",
      id: a.lowered.assetId,
    });
    if (!plan.ok) throw new Error("setup");
    const refused = prepareDetail(wire, plan.plan, { maxDimension: 4 });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toMatch(/accepts at most 4/);
  });
});

describe("selection operations", () => {
  test("grouped selection reuses one draw for group_size consecutive picks", async () => {
    const { groupedSelection, uniformSelection } = await import(
      "../../../src/authoring/ops/selection"
    );
    const g = groupedSelection(5, { seed: 7, group_size: 4 });
    const picks = Array.from({ length: 12 }, () => g.pick());
    for (let k = 0; k < 12; k += 4)
      expect(new Set(picks.slice(k, k + 4)).size).toBe(1);
    const u = uniformSelection(5, { seed: 7 });
    const ind = Array.from({ length: 12 }, () => u.pick());
    expect(new Set(ind).size).toBeGreaterThan(1);
    expect(() => groupedSelection(3, { seed: 1, group_size: 0 })).toThrow(
      /group_size/,
    );
  });
});
