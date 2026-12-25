import { describe, expect, test } from "bun:test";
import { model } from "../../../src/author/index";
import type { ModelSpec } from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import {
  flatten,
  type Registry,
  resolveSpec,
} from "../../../src/authoring/model";
import { parseComponent } from "../../../src/authoring/spec";
import { AuthoringError } from "../../../src/authoring/types";
import { compileBundle } from "../../../src/domain";
import { planRealization } from "../../../src/realize/plan";
import { repoRegistry } from "./helpers";

const shop = async () =>
  author(await repoRegistry(), {
    use: "assembly.shop.miniature",
    name: "shop",
  });

describe("miniature shop resolution", () => {
  test("components, partitions and placed goods", async () => {
    const a = await shop();
    expect(a.flat.partitions.map((p) => [p.name, p.priority])).toEqual([
      ["shell", 0],
      ["fixtures", 1],
    ]);
    expect(a.flat.partitions[0]?.origins).toEqual(["shop/floor", "shop/wall"]);
    const paths = a.flat.components.map((c) => c.path);
    expect(paths).toContain("shop/goods.0");
    expect(paths).toContain("shop/goods.2");
    expect(paths.filter((p) => p.startsWith("shop/goods.")).length).toBe(3);
    const report = a.resolved.placements[0];
    expect(report?.requested).toBe(3);
    expect(report?.placed).toBe(3);
    // Shelf: placed at y=4, 2 cm board; goods bases sit on the first board top (y = 6).
    const goods = a.flat.pieces.filter((p) =>
      p.component.startsWith("shop/goods."),
    );
    expect(goods.map((p) => p.box.min[1])).toEqual([6, 6, 6]);
    expect(goods.every((p) => p.box.max[1] - p.box.min[1] === 15)).toBe(true);
    // No partition per tile: wall tiles and floor share 'shell'.
    expect(
      new Set(
        a.flat.pieces
          .filter((p) => p.component === "shop/wall")
          .map((p) => p.partition),
      ),
    ).toEqual(new Set(["shell"]));
    expect(
      a.flat.pieces.filter((p) => p.partition === "fixtures").length,
    ).toBeGreaterThan(3);
  });

  test("goods stay inside the first compartment and do not overlap", async () => {
    const a = await shop();
    const comp = a.flat.regions.find(
      (r) => r.ref === "shop/shelf:compartment_0",
    );
    expect(comp).toBeDefined();
    const goods = a.flat.pieces.filter((p) =>
      p.component.startsWith("shop/goods."),
    );
    for (const g of goods) {
      expect(g.box.min[0]).toBeGreaterThanOrEqual(162);
      expect(g.box.max[0]).toBeLessThanOrEqual(278);
    }
    const sorted = [...goods].sort((x, y) => x.box.min[0] - y.box.min[0]);
    for (let i = 1; i < sorted.length; i++)
      expect(
        (sorted[i] as (typeof sorted)[0]).box.min[0],
      ).toBeGreaterThanOrEqual(
        (sorted[i - 1] as (typeof sorted)[0]).box.max[0],
      );
  });

  test("requesting more goods than fit reports the shortfall", async () => {
    const a = author(await repoRegistry(), {
      use: "assembly.shop.miniature",
      name: "shop",
      parameters: { goods_count: 20 },
    });
    const r = a.resolved.placements[0];
    expect(r?.placed).toBeLessThan(20);
    expect(r?.unplaced).toBe(20 - (r?.placed ?? 0));
    expect(a.diagnostics.some((d) => d.code === "place.unplaced")).toBe(true);
  });

  test("lowered declarations plan to exactly the authored physical boxes (independent of lowering)", async () => {
    const a = await shop();
    const c = compileBundle(a.lowered.bundle);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const p = planRealization(c.model, {
      kind: "asset",
      id: a.lowered.assetId,
    });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const inst = p.plan.instances[0];
    expect(inst?.parts.length).toBe(a.flat.pieces.length);
    a.flat.pieces.forEach((piece, i) => {
      const part = inst?.parts.find((x) => x.name === a.lowered.partOfPiece[i]);
      expect(part?.boxes.length).toBe(1);
      const box = part?.boxes[0];
      if (!part || !box) return;
      // Part frame: rotation by the Euler degrees about the part position; rotate all 8 corners.
      const [rx, ry, rz] = part.rotation.map((d) => (d * Math.PI) / 180) as [
        number,
        number,
        number,
      ];
      const rotate = (
        v: [number, number, number],
      ): [number, number, number] => {
        let [x, y, z] = v;
        [y, z] = [
          y * Math.cos(rx) - z * Math.sin(rx),
          y * Math.sin(rx) + z * Math.cos(rx),
        ];
        [x, z] = [
          x * Math.cos(ry) + z * Math.sin(ry),
          -x * Math.sin(ry) + z * Math.cos(ry),
        ];
        [x, y] = [
          x * Math.cos(rz) - y * Math.sin(rz),
          x * Math.sin(rz) + y * Math.cos(rz),
        ];
        return [x, y, z];
      };
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (const cx of [box.lo[0], box.hi[0]])
        for (const cy of [box.lo[1], box.hi[1]])
          for (const cz of [box.lo[2], box.hi[2]]) {
            const w = rotate([cx, cy, cz]);
            for (let k = 0; k < 3; k++) {
              const v =
                (w[k] as number) * 100 + (part.position[k] as number) * 100;
              lo[k] = Math.min(lo[k] as number, v);
              hi[k] = Math.max(hi[k] as number, v);
            }
          }
      expect(lo.map(Math.round)).toEqual([...piece.box.min]);
      expect(hi.map(Math.round)).toEqual([...piece.box.max]);
    });
  });
});

/** In-memory registry for isolated resolver tests. */
async function stub(models: Record<string, ModelSpec> = {}): Promise<Registry> {
  const real = await repoRegistry();
  return {
    vocab: real.vocab,
    colorOf: real.colorOf,
    recolorableIdOf: real.recolorableIdOf,
    operation: real.operation,
    manifest: (id) =>
      models[id] ? ({ id, kind: "assembly" } as never) : real.manifest(id),
    definition: (id) =>
      models[id]
        ? model({ key: id.replaceAll(".", "_"), ...models[id] })
        : real.definition(id),
  };
}
const ctxOf = (registry: Registry) => ({
  registry,
  diagnostics: [],
  stack: [] as string[],
});

describe("component resolution rules", () => {
  test("independent grids: 100, 10, 1 cm cells and a legacy off-lattice piece", async () => {
    const reg = await stub();
    const spec = parseComponent(
      {
        pieces: [
          {
            key: "a",
            minCm: [0, 0, 0],
            sizeCm: [200, 100, 100],
            material: "#808080",
          },
          {
            key: "b",
            minCm: [200, 0, 0],
            sizeCm: [30, 20, 10],
            material: "#808080",
          },
          {
            key: "c",
            minCm: [233, 3, 0],
            sizeCm: [3, 3, 3],
            material: "#808080",
          },
          {
            key: "d",
            minCm: [300, 0, 0],
            sizeCm: [40, 40, 40],
            material: "#808080",
            cellCm: 10,
          },
        ],
      },
      reg.vocab,
      "t",
    );
    const flat = flatten(resolveSpec(ctxOf(reg), spec, "t"), "t");
    const { lower } = await import("../../../src/authoring/lower");
    const lowered = lower(flat, "t", (m) => m);
    expect(lowered.cellOfPiece).toEqual([100, 10, 1, 10]);
    const geometries = lowered.bundle.declarations.flatMap((d) =>
      d.kind === "geometry" ? [d] : [],
    );
    expect(geometries.map((g) => g.cellCm)).toContain(100); // 100 cm cells
    expect(geometries.map((g) => g.cellCm)).toContain(1); // 1 cm cells
    // the off-lattice piece keeps its own lattice
    expect(geometries.map((g) => g.originCm)).toContainEqual([-233, -3, 0]);
  });

  test("a piece that is not whole cells of an explicit grid is rejected", async () => {
    const reg = await stub();
    const spec = parseComponent(
      {
        pieces: [
          {
            key: "a",
            minCm: [0, 0, 0],
            sizeCm: [25, 10, 10],
            material: "#808080",
            cellCm: 10,
          },
        ],
      },
      reg.vocab,
      "t",
    );
    const flat = flatten(resolveSpec(ctxOf(reg), spec, "t"), "t");
    const { lower } = await import("../../../src/authoring/lower");
    expect(() => lower(flat, "t", (m) => m)).toThrow(/not whole 10 cm cells/);
  });

  test("intentionally overlapping independent solids are accepted (no global overlap policy)", async () => {
    const reg = await stub();
    const spec = parseComponent(
      {
        pieces: [
          {
            key: "a",
            minCm: [0, 0, 0],
            sizeCm: [10, 10, 10],
            material: "#808080",
          },
          {
            key: "b",
            minCm: [5, 0, 0],
            sizeCm: [10, 10, 10],
            material: "#808080",
          },
        ],
      },
      reg.vocab,
      "t",
    );
    const flat = flatten(resolveSpec(ctxOf(reg), spec, "t"), "t");
    expect(flat.pieces.length).toBe(2);
    expect(flat.bounds).toEqual({ min: [0, 0, 0], max: [15, 10, 10] });
    const { lower } = await import("../../../src/authoring/lower");
    expect(lower(flat, "t", (m) => m).parts.length).toBe(2);
  });

  test("component cycles are reported with the chain", async () => {
    const reg = await stub({
      "assembly.loop.a": { children: [{ key: "x", use: "assembly.loop.b" }] },
      "assembly.loop.b": { children: [{ key: "y", use: "assembly.loop.a" }] },
    });
    const { resolveUse } = await import("../../../src/authoring/model");
    expect(() =>
      resolveUse(ctxOf(reg), { use: "assembly.loop.a" }, "t"),
    ).toThrow(/assembly.loop.a -> assembly.loop.b -> assembly.loop.a/);
  });

  test("invalid and unknown parameters are rejected with the parameter name", async () => {
    const a = await repoRegistry();
    expect(() =>
      author(a, { use: "model.shelf.standard", parameters: { tiers: 99 } }),
    ).toThrow(/tiers/);
    expect(() =>
      author(a, { use: "model.shelf.standard", parameters: { colour: "red" } }),
    ).toThrow(/unknown parameter 'colour'/);
    expect(() =>
      author(a, {
        use: "model.shelf.standard",
        parameters: { material: "material.nope" },
      }),
    ).toThrow(/unknown reusable/);
  });

  test("an unbound material slot and an unknown variant are errors", async () => {
    const { slot } = await import("../../../src/author/index");
    const reg = await stub({
      "assembly.slot": {
        pieces: [{ key: "a", sizeCm: [1, 1, 1], material: slot("missing") }],
      },
    });
    const { resolveUse } = await import("../../../src/authoring/model");
    expect(() => {
      const flat = flatten(
        resolveUse(ctxOf(reg), { use: "assembly.slot" }, "t"),
        "t",
      );
      return flat;
    }).toThrow(/slot 'missing' has no assignment/);
    expect(() =>
      resolveUse(ctxOf(reg), { use: "assembly.slot", variant: "nope" }, "t"),
    ).toThrow(/no variant 'nope'/);
  });

  test("a child cannot use both placement and attach; sibling keys are unique", async () => {
    const reg = await stub();
    expect(() =>
      parseComponent(
        {
          children: [
            {
              key: "a",
              inline: {},
              attach: { frame: "f", to: "g" },
              positionCm: [0, 0, 0],
            },
          ],
        },
        reg.vocab,
        "t",
      ),
    ).toThrow(AuthoringError);
    expect(() =>
      parseComponent(
        {
          children: [
            { key: "a", inline: {} },
            { key: "a", inline: {} },
          ],
        },
        reg.vocab,
        "t",
      ),
    ).toThrow(/used twice/);
  });

  test("an envelope that is smaller than the occupied bounds is rejected", async () => {
    const reg = await stub({
      "assembly.env": {
        envelope: { minCm: [0, 0, 0], sizeCm: [5, 5, 5] },
        pieces: [{ key: "a", sizeCm: [10, 10, 10], material: "#808080" }],
      },
    });
    const { resolveUse } = await import("../../../src/authoring/model");
    expect(() => resolveUse(ctxOf(reg), { use: "assembly.env" }, "t")).toThrow(
      /exceed the declared envelope/,
    );
  });

  test("rotated children keep their own local grid and the correct world box", async () => {
    const reg = await stub({
      "assembly.bar": {
        pieces: [{ key: "b", sizeCm: [40, 10, 10], material: "#808080" }],
      },
    });
    const spec = parseComponent(
      {
        children: [
          {
            key: "r",
            use: "assembly.bar",
            positionCm: [100, 0, 0],
            rotation: [0, 90, 0],
          },
        ],
      },
      reg.vocab,
      "t",
    );
    const flat = flatten(resolveSpec(ctxOf(reg), spec, "t"), "t");
    // Ry(+90): local +X -> world -Z; a 40-long bar along X becomes 40 long along Z, anchored at x=100.
    const piece = flat.pieces[0];
    expect(piece?.box.min).toEqual([100, 0, -40]);
    expect(piece?.box.max).toEqual([110, 10, 0]);
    expect(piece?.local.max).toEqual([40, 10, 10]);
  });
});
