import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Io, run } from "../../../src/cli/main";
import { compileBundle } from "../../../src/domain";
import { at, list, parseJson, pluck } from "../../unit/authoring/helpers";

const repoRoot = resolve(import.meta.dir, "../../..");
async function cli(
  args: string[],
  env: Record<string, string | undefined> = {},
) {
  let out = "";
  const io: Io = {
    cwd: repoRoot,
    env,
    repoRoot,
    out: (t) => {
      out += t;
    },
  };
  const code = await run(args, io);
  return { code, json: parseJson(out) };
}

describe("authoring CLI (pure commands)", () => {
  test("resolve prints components, regions, placement and appearance without any editor", async () => {
    const r = await cli([
      "resolve",
      "--use",
      "assembly.shop.miniature",
      "--name",
      "shop",
    ]);
    expect(r.code).toBe(0);
    expect(at(r.json, "ok")).toBe(true);
    expect(at(r.json, "pieces")).toBe(15);
    expect(pluck(at(r.json, "partitions"), "name")).toEqual([
      "shell",
      "fixtures",
    ]);
    expect(
      at(
        list(at(r.json, "components")).find((c) => at(c, "path") === "shop"),
        "placements",
        0,
        "placed",
      ),
    ).toBe(3);
    expect(
      list(at(r.json, "appearance", "layers")).length,
    ).toBeGreaterThanOrEqual(2);
  });
  test("a required placement that cannot fit fails with the searched domain", async () => {
    const dir = mkdtempSync(join(tmpdir(), "assetplace-"));
    writeFileSync(
      join(dir, "shrub.ts"),
      `import { model } from "ai-sprite-asset-bench/author";
export default model({
  key: "planter",
  regions: [{ id: "r", kind: "box", role: "growing_volume", sizeCm: [65, 40, 40], support: true }],
  children: [{ key: "shrub", place: {
    use: "placement.supported_population", region: "r", count: 1, requireAll: true,
    candidates: [{ use: "model.block", parameters: { size_cm: [30, 55, 30], material: "#20A040" } }],
  } }],
});
`,
    );
    const r = await cli(["resolve", "--spec", join(dir, "shrub.ts")]);
    expect(r.code).toBe(1);
    expect(at(r.json, "error", "code")).toBe("place.unplaced");
    expect(at(r.json, "error", "message")).toContain("W clearance short 15 cm");
    expect(
      at(
        r.json,
        "error",
        "details",
        "explanation",
        0,
        "candidates",
        0,
        "deficit_cm",
        2,
      ),
    ).toBe(15);
  });
  test("parameters change the result and are validated", async () => {
    const r = await cli([
      "resolve",
      "--use",
      "assembly.shop.miniature",
      "--param",
      "goods_count=1",
    ]);
    expect(
      pluck(at(r.json, "components"), "path").filter((p) =>
        p.includes("/goods."),
      ).length,
    ).toBe(1);
    const bad = await cli([
      "resolve",
      "--use",
      "model.shelf.standard",
      "--param",
      "tiers=99",
    ]);
    expect(bad.code).toBe(1);
    expect(at(bad.json, "error", "code")).toBe("param.invalid");
    const unknown = await cli(["resolve", "--use", "model.nope"]);
    expect(at(unknown.json, "error", "code")).toBe("model.unknown-reusable");
  });
  test("discovery, describe and compatibility read the catalog and manifests", async () => {
    const d = await cli([
      "discover",
      "--kind",
      "construction",
      "--provides",
      "opening_volume",
    ]);
    expect(pluck(at(d.json, "candidates"), "id")).toEqual([
      "construction.frame",
      "construction.wall",
    ]);
    const m = await cli(["describe", "model.shelf.standard"]);
    expect(at(m.json, "manifest", "kind")).toBe("parametric_model");
    expect(at(m.json, "used_by")).toContain("assembly.shop.miniature");
    const ok = await cli([
      "compatible",
      "model.shelf.standard",
      "--region",
      "storage_volume:2",
      "--fits",
      "130,120,50",
    ]);
    expect(at(ok.json, "compatible")).toBe(true);
    const no = await cli([
      "compatible",
      "model.shelf.standard",
      "--fits",
      "50,50,50",
    ]);
    expect(at(no.json, "compatible")).toBe(false);
    expect(at(no.json, "verdicts", 0, "status")).toBe("failed");
  });
  test("the tracked catalog matches the manifests", async () => {
    const r = await cli(["catalog", "check"]);
    expect(at(r.json, "ok")).toBe(true);
  });
  test("usage errors exit 2 and name the problem; the bridge is never needed for pure commands", async () => {
    expect((await cli(["resolve"])).code).toBe(2);
    expect((await cli(["bogus"])).code).toBe(2);
    expect((await cli(["vocabulary"])).code).toBe(2);
    const noBridge = await cli(["release", "--key", "k"], {});
    expect(noBridge.code).toBe(1);
    expect(at(noBridge.json, "error", "code")).toBe("bridge.no-token");
    expect(JSON.stringify(noBridge.json)).not.toMatch(
      /AI_SPRITE_BRIDGE_TOKEN=/,
    );
  });
  test("scratch libraries: an invalid manifest or unknown operation is a diagnostic, not a crash", async () => {
    const dir = mkdtempSync(join(tmpdir(), "assetlib-"));
    const { cpSync, mkdirSync } = await import("node:fs");
    cpSync(join(repoRoot, "library"), dir, { recursive: true });
    mkdirSync(join(dir, "model", "broken"), { recursive: true });
    writeFileSync(
      join(dir, "model", "broken", "manifest.json"),
      JSON.stringify({
        id: "model.broken",
        kind: "fixed_model",
        category: "no.such.category",
        source: "model.ts#broken",
      }),
    );
    const r = await cli(["describe", "model.broken", "--library", dir]);
    expect(r.code).toBe(1);
    expect(at(r.json, "error", "code")).toBe("library.invalid");
    expect(at(r.json, "error", "message")).toMatch(
      /unknown-category|not in the active vocabulary/,
    );
  });
  test("resolve --bundle-out writes the data-only declarations", async () => {
    const dir = mkdtempSync(join(tmpdir(), "assetbundle-"));
    const file = join(dir, "shop.json");
    const r = await cli([
      "resolve",
      "--use",
      "assembly.shop.miniature",
      "--name",
      "shop",
      "--bundle-out",
      file,
    ]);
    expect(r.code).toBe(0);
    const bundle = JSON.parse(readFileSync(file, "utf8"));
    const compiled = compileBundle(bundle);
    expect(compiled.ok).toBe(true);
    const ids = (bundle.declarations as { id: string }[]).map((d) => d.id);
    expect(ids).toContain("authoring#shop");
    expect(ids).toContain("authoring#shop_production");
  });
});
