import { describe, expect, test } from "bun:test";
import {
  checkCatalog,
  generateCatalog,
  parseCatalog,
} from "../../../src/authoring/catalog";
import { checkCompatibility, discover } from "../../../src/authoring/discover";
import { formatJson } from "../../../src/authoring/json";
import { loadLibrary } from "../../../src/authoring/library";
import { MemorySource } from "../../../src/authoring/source";
import { descendants, loadVocabulary } from "../../../src/authoring/vocab";
import { DiskSource } from "../../../src/cli/disk";

const disk = new DiskSource("library");
function scratch(extra: Record<string, unknown> = {}): MemorySource {
  const mem = new MemorySource();
  for (const p of disk.list("vocabulary")) mem.set(p, disk.read(p) as string);
  const put = (dir: string, m: unknown): void =>
    mem.set(`${dir}/manifest.json`, formatJson(m as never));
  put("model/shelf_fixed", {
    id: "model.shelf.fixed",
    kind: "fixed_model",
    category: "furniture.shelving",
    intrinsic: { material: ["stainless_steel"] },
    properties: { shelf_count: 3 },
    source: "m.json",
    provides: ["storage_volume"],
  });
  put("model/cabinet", {
    id: "model.cabinet.plain",
    kind: "fixed_model",
    category: "furniture.enclosed_storage",
    intrinsic: { material: ["metal"] },
    properties: { shelf_count: 2 },
    source: "m.json",
  });
  put("model/shelf_param", {
    id: "model.shelf.param",
    kind: "parametric_model",
    category: "furniture.shelving",
    properties: { shelf_count_text: "3" },
    parameters: [
      { name: "width_cm", type: "integer", min: 40, max: 200, required: true },
    ],
    implementation: "x.ts#shelf",
  });
  for (const [dir, m] of Object.entries(extra)) put(dir, m);
  return mem;
}

describe("active vocabulary", () => {
  const v = loadVocabulary(disk);
  test("exact promoted counts: 744 categories, 17 facets / 424 values, spatial tables", () => {
    expect(v.categories.size).toBe(744);
    expect(v.facets.size).toBe(17);
    expect([...v.facets.values()].reduce((s, f) => s + f.values.size, 0)).toBe(
      424,
    );
    expect([
      v.primitives.size,
      v.roles.size,
      v.effects.size,
      v.kinds.size,
    ]).toEqual([6, 54, 8, 9]);
  });
  test("traversal is delimiter aware", () => {
    const d = descendants(v.categories, "furniture.shelving", "parent");
    expect(d.has("furniture.shelving")).toBe(true);
    expect(
      [...d].every(
        (x) =>
          x === "furniture.shelving" || x.startsWith("furniture.shelving."),
      ),
    ).toBe(true);
    expect(
      descendants(
        v.facets.get("material")?.values as never,
        "metal",
        "broader",
      ).has("stainless_steel"),
    ).toBe(true);
  });
});

describe("P4 discovery, matching and catalog freshness", () => {
  const lib = loadLibrary(scratch());
  const records = parseCatalog(generateCatalog(lib));
  test("scratch library is valid and records are ordered by id", () => {
    expect(lib.diagnostics).toEqual([]);
    expect(records.map((r) => r.id)).toEqual([
      "model.cabinet.plain",
      "model.shelf.fixed",
      "model.shelf.param",
    ]);
  });
  test("category queries include descendants, not siblings by prefix", () => {
    expect(
      discover(records, lib.vocab, { category: "furniture" }).map((c) => c.id)
        .length,
    ).toBe(3);
    expect(
      discover(records, lib.vocab, { category: "furniture.shelving" }).map(
        (c) => c.id,
      ),
    ).toEqual(["model.shelf.fixed", "model.shelf.param"]);
    expect(() =>
      discover(records, lib.vocab, { category: "furniture.shelv" }),
    ).toThrow(/unknown category/); // a text prefix is not a node
  });
  test("material matching is asymmetric: metal finds narrower, steel does not find metal", () => {
    const ids = (m: string) =>
      discover(records, lib.vocab, { material: m }).map((c) => c.id);
    expect(ids("metal")).toEqual(["model.cabinet.plain", "model.shelf.fixed"]);
    expect(ids("steel")).toEqual(["model.shelf.fixed"]);
    expect(ids("stainless_steel")).toEqual(["model.shelf.fixed"]);
  });
  test("typed hard properties: numeric >= matches numbers only; absent never satisfies", () => {
    const hit = discover(records, lib.vocab, {
      properties: [{ key: "shelf_count", op: "gte", value: 3 }],
    });
    expect(hit.map((c) => c.id)).toEqual(["model.shelf.fixed"]);
    expect(
      discover(records, lib.vocab, {
        properties: [{ key: "shelf_count_text", op: "gte", value: 3 }],
      }),
    ).toEqual([]);
    expect(
      discover(records, lib.vocab, {
        properties: [{ key: "shelf_count_text", op: "eq", value: "3" }],
      }).map((c) => c.id),
    ).toEqual(["model.shelf.param"]);
  });
  test("soft preference describes but never excludes unclassified entries", () => {
    const r = discover(records, lib.vocab, {
      category: "furniture.shelving",
      prefer: { style: ["industrial"] },
    });
    expect(r.length).toBe(2);
    expect(
      r.every((c) => c.preference?.unspecified.includes("style.industrial")),
    ).toBe(true);
  });
  test("compatibility: unknown requirement is not success; resolved facts decide", () => {
    const req = [{ type: "fits_within", sizeCm: [130, 200, 50] }] as const;
    expect(checkCompatibility(null, req, lib.vocab).compatible).toBe(false);
    expect(checkCompatibility(null, req, lib.vocab).verdicts[0]?.status).toBe(
      "unknown",
    );
    const facts = {
      occupiedSizeCm: [120, 160, 40] as const,
      regions: [
        { id: "c", role: "storage_volume", sizeCm: [116, 48, 38] as const },
      ],
      properties: { shelf_count: 3 },
    };
    expect(checkCompatibility(facts, req, lib.vocab).compatible).toBe(true);
    expect(
      checkCompatibility(
        facts,
        [{ type: "region", role: "placement_volume", minSizeCm: [20, 10, 15] }],
        lib.vocab,
      ).compatible,
    ).toBe(true);
    expect(
      checkCompatibility(
        facts,
        [{ type: "region", role: "storage_volume", minSizeCm: [200, 1, 1] }],
        lib.vocab,
      ).verdicts[0]?.status,
    ).toBe("failed");
    expect(
      checkCompatibility(
        facts,
        [{ type: "property", key: "missing", op: "eq", value: 1 }],
        lib.vocab,
      ).verdicts[0]?.status,
    ).toBe("unknown");
  });
  test("generated catalog is stable bytes; a manifest change makes it stale until regenerated", () => {
    const text = generateCatalog(lib);
    expect(checkCatalog(lib, text).ok).toBe(true);
    expect(checkCatalog(lib, text.replace(/\n/g, "\r\n")).ok).toBe(true); // line endings are not content
    const mem = scratch();
    mem.set(
      "model/cabinet/manifest.json",
      formatJson({
        id: "model.cabinet.plain",
        kind: "fixed_model",
        category: "furniture.enclosed_storage",
        intrinsic: { material: ["metal"] },
        properties: { shelf_count: 5 },
        source: "m.json",
      }),
    );
    const changed = loadLibrary(mem);
    const stale = checkCatalog(changed, text);
    expect(stale.ok).toBe(false);
    expect(stale.problems.join("\n")).toMatch(
      /stale catalog record 'model.cabinet.plain'/,
    );
    expect(checkCatalog(changed, generateCatalog(changed)).ok).toBe(true);
    expect(checkCatalog(lib, null).problems[0]).toMatch(/missing/);
    const dup = `${text}${text.split("\n")[0]}\n`;
    expect(checkCatalog(lib, dup).problems.join("\n")).toMatch(
      /duplicate catalog record/,
    );
  });
  test("validation: unknown facet value, duplicate ids, wrong axis and unresolved uses are diagnosed", () => {
    const bad = loadLibrary(
      scratch({
        "model/bad1": {
          id: "model.bad.one",
          kind: "fixed_model",
          source: "m.json",
          intrinsic: { style: ["no_such_style"] },
        },
        "model/dup": {
          id: "model.shelf.fixed",
          kind: "fixed_model",
          source: "m.json",
        },
        "model/axis": {
          id: "model.bad.axis",
          kind: "fixed_model",
          source: "m.json",
          suitability: { style: ["plain"] },
        },
        "model/uses": {
          id: "model.bad.uses",
          kind: "fixed_model",
          source: "m.json",
          uses: ["model.nope.nothing"],
        },
      }),
    );
    const codes = bad.diagnostics.map((d) => d.code);
    expect(codes).toContain("manifest.unknown-facet-value");
    expect(codes).toContain("manifest.duplicate-id");
    expect(codes).toContain("manifest.facet-axis");
    expect(codes).toContain("manifest.unresolved-use");
  });
  test("canonical formatting keeps scalar/list values on one line and is idempotent", () => {
    const text = formatJson({
      id: "model.a.b",
      kind: "fixed_model",
      properties: { size_cm: [1, 2, 3], n: 1 },
      parameters: [{ type: "integer", name: "x_cm", min: 1 }],
    });
    expect(text).toContain('"size_cm": [1, 2, 3]');
    expect(text.indexOf('"name"')).toBeLessThan(text.indexOf('"type"'));
    expect(formatJson(JSON.parse(text))).toBe(text);
  });
});
