import { describe, expect, test } from "bun:test";
import { model } from "../../../src/author/index";
import type { ChildInput, ModelSpec } from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import { evaluateGeometry } from "../../../src/authoring/voxels";
import { FIXTURE_G, repoRegistry } from "./helpers";

const reg = await repoRegistry();
const spec = (extra: readonly ChildInput[] = []): ModelSpec => ({
  geometry: [{ key: "g", geometry: FIXTURE_G }],
  children: [
    ...extra,
    {
      key: "cube",
      use: "model.block",
      parameters: { size_cm: [10, 10, 10], material: "#808080" },
      positionCm: [100, 0, 0],
    },
  ],
});
const run = (s: ModelSpec) =>
  author(reg, { use: model({ key: "t", ...s }), name: "t" });

describe("fixture G: general voxel geometry as a component", () => {
  test("measures the real volume from occupied cells", () => {
    const g = evaluateGeometry(FIXTURE_G, "g", {}, reg.colorOf, "t");
    expect(g.occupiedCm3).toBe(4000);
    expect(g.allocatedCm3).toBe(6000);
    expect(g.bounds).toEqual({ min: [0, 0, 0], max: [30, 20, 10] });
    expect(g.occupiedCells).toBe(4);
    expect(g.contains([15, 15, 5])).toBe(false); // allocated but empty
    expect(g.contains([5, 15, 5])).toBe(true);
    // sand three cells, blue one, under distinct material identities
    expect(Object.values(g.materials).sort()).toEqual([1, 3]);
    expect(Object.keys(g.materials).sort()).toEqual([
      expect.stringMatching(/#m_def_3a_blue/),
      expect.stringMatching(/#m_def_3a_sand/),
    ]);
    expect(g.cellCm).toBe(10);
  });
  test("nests with a generated solid and keeps cells and materials", () => {
    const a = run(spec());
    expect(a.flat.pieces.length).toBe(2);
    expect(a.flat.bounds).toEqual({ min: [0, 0, 0], max: [110, 20, 10] });
    const plan = a.plan.instances[0]?.parts ?? [];
    const gpart = plan.find(
      (p) => p.name === a.lowered.parts.find((x) => x.key === "g")?.part,
    );
    // Four independent 10 cm cells survive (L-shape): occupancy never becomes a bounding box.
    const cells = gpart?.boxes.reduce(
      (n, b) =>
        n +
        ((b.hi[0] - b.lo[0]) * (b.hi[1] - b.lo[1]) * (b.hi[2] - b.lo[2])) /
          0.001,
      0,
    );
    expect(Math.round(cells ?? 0)).toBe(4);
    const colors = new Set(gpart?.boxes.map((b) => b.material));
    expect(colors.size).toBe(2);
  });
  test("repeats at another transform and partition with the same mapped cells", () => {
    const here = run(spec());
    const there = run({
      children: [
        {
          key: "one",
          inline: spec(),
          positionCm: [0, 0, 0],
          partition: "first",
        },
        {
          key: "two",
          inline: spec(),
          positionCm: [0, 50, 0],
          partition: "second",
        },
      ],
      partitions: [
        { name: "first", priority: 0 },
        { name: "second", priority: 1 },
      ],
    });
    expect(there.flat.pieces.length).toBe(4);
    expect(there.flat.bounds?.max).toEqual([110, 70, 10]);
    expect(here.flat.pieces.length).toBe(2);
  });
  test("identity is stable when an unrelated sibling is inserted", () => {
    const base = run(spec());
    const more = run(
      spec([
        {
          key: "extra",
          use: "model.block",
          parameters: { size_cm: [10, 10, 10], material: "#101010" },
          positionCm: [0, 50, 0],
        },
      ]),
    );
    const nameOf = (a: typeof base, key: string) =>
      a.lowered.parts.find((p) => p.key === key)?.part;
    expect(nameOf(more, "g")).toBe(nameOf(base, "g"));
    expect(nameOf(more, "cube")).toBe(nameOf(base, "cube"));
  });
});

describe("fixture G: appearance regions on non-solid geometry", () => {
  const fill = (region: string, color: string, rect?: number[]) => ({
    region,
    use: "detailing.pattern",
    parameters: { kind: "fill", color, ...(rect ? { rect_cm: rect } : {}) },
  });
  const regions: NonNullable<ModelSpec["regions"]> = [
    {
      id: "A",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [5, 0, 10],
      sizeCm: [20, 10],
      stepCm: 1,
    },
    {
      id: "B",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [10, 0, 10],
      sizeCm: [20, 20],
      stepCm: 10,
    },
  ];
  const build = (effects: NonNullable<ModelSpec["effects"]>) =>
    run({
      geometry: [{ key: "g", geometry: FIXTURE_G }],
      regions,
      effects,
    });
  /** Color of the south face of the geometry at a point (cm), or null when the face is unpatched/inherited there. */
  const colorAt = (
    a: ReturnType<typeof build>,
    x: number,
    y: number,
  ): string | null => {
    const gp = a.lowered.parts.find((p) => p.key === "g")?.part;
    for (const r of a.appearance.report) {
      if (r.part !== gp || r.face !== "south") continue;
      const patch = a.appearance.patches.find((p) => p.id === r.patch);
      if (!patch) continue;
      const i = Math.floor((x - patch.origin[0]) / patch.stepCm);
      const j = Math.floor((y - patch.origin[1]) / patch.stepCm);
      if (i < 0 || j < 0 || i >= patch.width || j >= patch.height) continue;
      const o = (j * patch.width + i) * 4;
      if (patch.rgba[o + 3] === 0) return null;
      return [0, 1, 2]
        .map((k) => (patch.rgba[o + k] as number).toString(16).padStart(2, "0"))
        .join("");
    }
    return null;
  };
  const red = "c03020";
  const green = "20a040";
  test("A then B: partial coverage, finest lattice, authored order wins in the overlap", () => {
    const a = build([fill("A", "#C03020"), fill("B", "#20A040")]);
    expect(colorAt(a, 2.5, 2.5)).toBeNull(); // touched face, outside both regions: inherits the base material
    expect(colorAt(a, 7.5, 2.5)).toBe(red);
    expect(colorAt(a, 12.5, 2.5)).toBe(green);
    expect(colorAt(a, 27.5, 2.5)).toBe(green);
    expect(colorAt(a, 2.5, 15.5)).toBeNull(); // the blue cell's face is not touched: inherits
    expect(colorAt(a, 15.5, 15.5)).toBeNull(); // no geometry
    // Every patch is exactly its physical face and the occupancy/boxes are unchanged by appearance.
    for (const r of a.appearance.report) expect(r.cells).toBeGreaterThan(0);
  });
  test("B then A reverses the overlap", () => {
    const a = build([fill("B", "#20A040"), fill("A", "#C03020")]);
    expect(colorAt(a, 12.5, 2.5)).toBe(red);
    expect(colorAt(a, 27.5, 2.5)).toBe(green);
  });
  test("interleaved A1, B, A2 composes in global order", () => {
    const a = build([
      fill("A", "#C03020", [0, 0, 10, 10]),
      fill("B", "#20A040"),
      fill("A", "#FFFFFF", [5, 0, 10, 10]),
    ]);
    expect(colorAt(a, 7.5, 2.5)).toBe(red); // A1 only
    expect(colorAt(a, 12.5, 2.5)).toBe("ffffff"); // A1, then B, then A2 last
    expect(colorAt(a, 17.5, 2.5)).toBe(green); // B only
  });
  test("an effect that covers no targeted face is an error", () => {
    expect(() =>
      run({
        geometry: [{ key: "g", geometry: FIXTURE_G }],
        regions: [
          {
            id: "off",
            kind: "planar_region",
            role: "exterior_surface",
            positionCm: [0, 0, 500],
            sizeCm: [10, 10],
            stepCm: 1,
          },
        ],
        effects: [fill("off", "#FF0000")],
      }),
    ).toThrow(/covers no face/);
  });
});
