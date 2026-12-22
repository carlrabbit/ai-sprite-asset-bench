// The maintained representative examples (drink can, window frame, can display) against
// independent expected values from the M0011 verification seed.
import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import displaySpec from "../../../examples/shelf_display/display";
import { windowFrame } from "../../../library/model/window_frame/model";
import { defineModel, integer, type Schema } from "../../../src/author";
import { configure, type ModelRef } from "../../../src/author/physical";
import { selectModel } from "../../../src/author/select";
import { author } from "../../../src/authoring/asset";
import { generateCatalog } from "../../../src/authoring/catalog";
import { catalogDerive } from "../../../src/authoring/derive";
import type { RGB } from "../../../src/authoring/effects";
import type { FaceName } from "../../../src/authoring/faces";
import { formatJson } from "../../../src/authoring/json";
import { sampleLayers } from "../../../src/authoring/regional";
import { loadRegistry } from "../../../src/authoring/registry";
import { MemorySource } from "../../../src/authoring/source";
import { DiskSource } from "../../../src/cli/disk";
import { boundFaces, repoRegistry } from "./helpers";

const root = resolve(import.meta.dir, "../../..");
const CAN = "model.container.drink_can";

async function build(use: ModelRef, name = "x") {
  return author(await repoRegistry(), { use, name });
}
type Built = Awaited<ReturnType<typeof build>>;

/** The single voxel geometry of a built model: occupied cells with their material colors. */
function cells(a: Built) {
  const out = new Map<string, { id: string; color: string }>();
  for (const g of a.lowered.model.ofKind("geometry")) {
    for (const c of g.volume?.cells() ?? []) {
      const m = a.lowered.model
        .ofKind("material")
        .find((x) => x.id === c.material.id);
      out.set(`${c.x},${c.y},${c.z}`, {
        id: c.material.id,
        color: m?.color ?? "",
      });
    }
  }
  return out;
}

/** Colors the appearance writes on the faces of one side of a part (1 cm samples). */
const UNSET: RGB = [1, 2, 3];
function faceColors(a: Built, partSuffix: string, face: FaceName): Set<string> {
  const part = a.appearance.bindings.find(
    (b) => b.part.includes(partSuffix) && b.face === face,
  )?.part;
  const out = new Set<string>();
  if (!part) return out;
  for (const f of boundFaces(a, part, face)) {
    const { min, max } = f.rect;
    const span = (i: number): number[] =>
      min[i] === max[i]
        ? [min[i] as number]
        : Array.from(
            { length: (max[i] as number) - (min[i] as number) },
            (_, k) => (min[i] as number) + k + 0.5,
          );
    for (const x of span(0))
      for (const y of span(1))
        for (const z of span(2)) {
          // face rectangles are part-local, so sample in that space
          const c = sampleLayers(f.layers, [x, y, z], UNSET);
          if (c !== UNSET && c.some((v, i) => v !== UNSET[i]))
            out.add(
              `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase(),
            );
        }
  }
  return out;
}

describe("drink can: readable map, separate appearance", () => {
  test("occupancy, material slots and bounds", async () => {
    const a = await build(CAN);
    const c = cells(a);
    expect(c.size).toBe(780);
    expect(c.get("2,0,0")?.color).toBe("#B9BDC2");
    expect(c.get("4,5,8")?.color).toBe("#B64938");
    expect(c.has("0,5,0")).toBe(false);
    const metal = [...c.values()].filter((v) => v.color === "#B9BDC2");
    expect(metal).toHaveLength(130);
    expect(a.flat.bounds).toEqual({ min: [0, 0, 0], max: [9, 12, 9] });
  });

  test("equal colors keep distinct slot identities; repainting keeps occupancy", async () => {
    const base = cells(await build(CAN));
    const same = cells(
      await build({
        $def: "use",
        model: CAN,
        parameters: { body_color: "#B9BDC2", label_color: "#20A040" },
      }),
    );
    expect([...same.keys()].sort()).toEqual([...base.keys()].sort());
    expect(new Set([...same.values()].map((v) => v.id)).size).toBe(2);
  });
});

describe("window frame: one schema, typed and checked", () => {
  const opening = (a: Built) =>
    a.flat.regions.find((r) => r.ref.endsWith("opening"))?.spec.size as
      | readonly number[]
      | undefined;

  test("width changes the outer size and the opening", async () => {
    const small = await build(windowFrame);
    const wide = await build(configure(windowFrame, { width_cm: 240 }));
    expect(small.flat.bounds?.max).toEqual([180, 120, 10]);
    expect(wide.flat.bounds?.max).toEqual([240, 120, 10]);
    expect(opening(small)).toEqual([170, 110, 10]);
    expect(opening(wide)).toEqual([230, 110, 10]);
  });

  test("types and runtime both refuse wrong configuration", async () => {
    const wrong = [
      // @ts-expect-error a width is a number
      configure(windowFrame, { width_cm: "wide" }),
      // @ts-expect-error unknown option
      configure(windowFrame, { widht_cm: 100 }),
      configure(windowFrame, { width_cm: 301 }),
    ];
    for (const use of wrong) await expect(build(use)).rejects.toThrow(/wid/);
  });

  test("a required parameter is refused before the factory runs", async () => {
    let ran = 0;
    const needs = defineModel({ n: integer({ required: true }) }, () => {
      ran++;
      return {};
    });
    await expect(
      build({ $def: "use", model: needs as never, parameters: {} }),
    ).rejects.toThrow(/n/);
    expect(ran).toBe(0);
  });

  test("catalog metadata follows the descriptor; required has no invented size", () => {
    const disk = new DiskSource(resolve(root, "library"));
    const mem = new MemorySource();
    for (const p of disk.list("vocabulary")) mem.set(p, disk.read(p) as string);
    mem.set(
      "model/w/manifest.json",
      formatJson({
        id: "model.t.w",
        kind: "parametric_model",
        category: "fixtures",
        source: "m.ts#w",
      }),
    );
    const catalog = (config: Schema) => {
      const reg = loadRegistry(mem, () => defineModel(config, () => ({})));
      return generateCatalog(reg.library, catalogDerive(reg));
    };
    const one = catalog({ w: integer({ default: 1, description: "a" }) });
    const two = catalog({ w: integer({ default: 2, max: 9 }) });
    expect(one).not.toBe(two);
    expect(one).toContain('"description":"a"');
    const required = catalog({ w: integer({ required: true }) });
    expect(required).toContain('"required":true');
    expect(required).not.toContain("occupied_size_cm");
  });
});

describe("can display: composition without item coordinates", () => {
  const display = () =>
    selectModel(
      resolve(root, "examples/shelf_display"),
      resolve(root, "examples/shelf_display/display.ts"),
      root,
    );

  test("two differently labelled cans, upright, on the support", async () => {
    const a = await build(display(), "shop");
    const cans = a.flat.components.filter((c) => c.path.includes("/cans."));
    expect(cans.map((c) => c.bounds?.min)).toEqual([
      [0, 2, 1],
      [10, 2, 1],
    ]);
    expect(cans.map((c) => c.bounds?.max[1])).toEqual([14, 14]);
    const labels = a.appearance.bindings
      .filter((b) => b.face === "south")
      .map((b) => faceColors(a, b.part, "south"));
    expect(labels).toHaveLength(2);
    expect(labels.flatMap((s) => [...s]).sort()).toEqual([
      "#20A040",
      "#C03020",
    ]);
    // the same source resolves to the same identities again
    const again = await build(display(), "shop");
    expect(again.lowered.bundle).toEqual(a.lowered.bundle);
  });
});

describe("support population", () => {
  test("two 9 x 12 x 9 cans fit a 20 x 10 x 15 support; a third does not", async () => {
    const three = structuredClone(displaySpec) as unknown as {
      spec: { children: { place: { count: number } }[] };
    };
    (three.spec.children[0] as { place: { count: number } }).place.count = 3;
    const a = await build(three as unknown as ModelRef, "shop");
    const placed = a.flat.components.find((c) => c.path === "shop")
      ?.placements[0];
    expect([placed?.requested, placed?.placed, placed?.unplaced]).toEqual([
      3, 2, 1,
    ]);
  });
});
