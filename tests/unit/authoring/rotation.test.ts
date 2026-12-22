// General rigid rotation against hand-computed values: occupied extents, composition, placement
// footprints, attachment and the local detail binding. No expected number comes from the code under
// test.
import { describe, expect, test } from "bun:test";
import { type ModelSpec, model } from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import { pieceOccupies } from "../../../src/authoring/model";
import {
  placeBoundary,
  placeLinear,
} from "../../../src/authoring/ops/placement";
import {
  boxOf,
  compose,
  eulerOf,
  facingOf,
  frameOf,
  mulRot,
  occupiedBounds,
  overlaps,
  rotationOf,
  rotVec,
  SUPPORT_ORIENTATION,
  shapeOf,
  transformBox,
  type V3,
} from "../../../src/authoring/spatial";
import { detailAt, must, repoRegistry } from "./helpers";

const reg = await repoRegistry();
const run = (spec: ModelSpec) =>
  author(reg, { use: model({ key: "m", ...spec }), name: "m" });
const near = (got: readonly number[], want: readonly number[], digits = 6) => {
  expect(got).toHaveLength(want.length);
  for (const [i, w] of want.entries())
    expect(got[i] as number).toBeCloseTo(w, digits);
};
const block = (key: string, size: V3, extra: Record<string, unknown> = {}) => ({
  key,
  use: "model.block",
  parameters: { size_cm: [...size], material: "#B0A090" },
  ...extra,
});

describe("occupied extents under general rotation", () => {
  const long = boxOf([0, 0, 0], [100, 20, 40]);

  test("a 100x20x40 box turned 45 degrees about Y", () => {
    const b = transformBox(frameOf([0, 0, 0], [0, 45, 0]), long);
    near(b.min, [0, 0, -70.710678119]);
    near(b.max, [98.994949366, 20, 28.284271247]);
  });

  test("a counter-turned child cancels: extents come from the composed frame, not nested AABBs", () => {
    const inner = shapeOf(
      [],
      [{ frame: frameOf([0, 0, 0], [0, -45, 0]), shape: shapeOf([long]) }],
    );
    const b = must(
      occupiedBounds(inner, frameOf([0, 0, 0], [0, 45, 0])),
      "bounds",
    );
    near(b.min, [0, 0, 0]);
    near(b.max, [100, 20, 40]);
  });

  test("composition does not commute, and translation follows the parent rotation", () => {
    const a = frameOf([10, 0, 0], [90, 0, 0]);
    const b = frameOf([0, 0, 0], [0, 0, 90]);
    const at = (f: ReturnType<typeof compose>) => {
      const p = rotVec(f.r, [1, 0, 0]);
      return [p[0] + f.t[0], p[1] + f.t[1], p[2] + f.t[2]];
    };
    near(at(compose(a, b)), [10, 0, 1]);
    near(at(compose(b, a)), [0, 11, 0]);
  });

  test.each([
    [[20, 89.99, -35]],
    [[20, 90, -35]],
    [[20, -90, -35]],
    [[170, 12, -170]],
  ] as const)("Euler angles recovered from the matrix rebuild it: %p", (e) => {
    const m = rotationOf(e);
    near(rotationOf(eulerOf(m)), m, 9);
  });

  test("sparse cells are measured cell by cell", () => {
    const cells = shapeOf([
      boxOf([0, 0, 0], [10, 10, 10]),
      boxOf([100, 0, 100], [10, 10, 10]),
    ]);
    const b = must(
      occupiedBounds(cells, frameOf([0, 0, 0], [0, 45, 0])),
      "bounds",
    );
    near([b.min[2], b.max[2]], [-7.071067812, 7.071067812]);
  });

  test("occupancy is answered in the piece's own frame", () => {
    const a = run({
      children: [block("c", [20, 10, 10], { rotation: [0, 0, 45] })],
    });
    const piece = must(a.flat.pieces[0], "piece");
    // local (10, 5, 5) and local (19, 1, 5) lie inside, the AABB corner (-6, 2, 5) does not
    const at = (x: number, y: number): V3 => [
      (x - y) * Math.SQRT1_2,
      (x + y) * Math.SQRT1_2,
      5,
    ];
    expect(pieceOccupies(piece, at(10, 5))).toBe(true);
    expect(pieceOccupies(piece, at(19, 1))).toBe(true);
    expect(pieceOccupies(piece, [-6, 2, 5])).toBe(false);
  });

  test("the envelope is checked against actual extrema", () => {
    const spec = (width: number): ModelSpec => ({
      envelope: { minCm: [0, 0, 0], sizeCm: [width, 20, 100] },
      children: [
        block("c", [100, 20, 40], {
          rotation: [0, 45, 0],
          positionCm: [0, 0, 71],
        }),
      ],
    });
    expect(run(spec(99)).flat.pieces).toHaveLength(1);
    expect(() => run(spec(98))).toThrow(/exceed the declared envelope/);
  });

  test("authored positions stay integer; nonfinite rotations are refused", () => {
    expect(() =>
      run({
        children: [block("c", [10, 10, 10], { positionCm: [0.5, 0, 0] })],
      }),
    ).toThrow(/integer/);
    expect(() =>
      run({
        children: [block("c", [10, 10, 10], { rotation: [Number.NaN, 0, 0] })],
      }),
    ).toThrow(/finite/);
  });

  test("touching boxes do not overlap, also when the contact is derived", () => {
    const a = transformBox(
      frameOf([0, 0, 0], [0, 0, 45]),
      boxOf([0, 0, 0], [10, 10, 10]),
    );
    const flush = boxOf([a.max[0], 0, 0], [10, 10, 10]);
    expect(overlaps(a, flush)).toBe(false);
    expect(overlaps(a, boxOf([a.max[0] - 0.001, 0, 0], [10, 10, 10]))).toBe(
      true,
    );
  });

  test("directions that are on no axis are reported as vectors, never as a cardinal name", () => {
    expect(facingOf(rotationOf([0, 45, 0]), "xyz")).toEqual({
      up: "+y",
      front: "(0.707, 0, 0.707)",
    });
  });

  test("attachment places destination * inverse(source), offset in parent coordinates", () => {
    const frame = (id: string, extra: Record<string, unknown> = {}) => ({
      id,
      kind: "frame" as const,
      role: "attachment_frame",
      ...extra,
    });
    const a = run({
      regions: [frame("to", { positionCm: [10, 0, 0], rotation: [0, 0, 45] })],
      children: [
        {
          key: "c",
          inline: {
            pieces: [{ key: "p", sizeCm: [10, 10, 10], material: "#808080" }],
            regions: [frame("from")],
          },
          attach: { frame: "from", to: "to", offsetCm: [0, 0, 5] },
        },
      ],
    });
    const b = must(a.flat.bounds, "bounds");
    near(b.min, [10 - 7.071067812, 0, 5]);
    near(b.max, [10 + 7.071067812, 14.142135624, 15]);
  });
});

describe("placement with general orientations", () => {
  const region = {
    domain: { min: [0, 0, 0] as V3, max: [100, 100, 40] as V3 },
    origin: [0, 0, 0] as V3,
    step: [1, 1, 1] as V3,
    supportW: 0,
  };
  const candidate = { bounds: boxOf([0, 0, 0], [20, 10, 10]) };
  const turned = rotationOf([0, 0, 45]);

  test("a 20x10x10 candidate turned 45 degrees about W starts at the slot with a fractional pivot", () => {
    const r = placeLinear(
      { candidates: [candidate], region, count: 1, orientations: [turned] },
      {},
    );
    const p = must(r.placements[0], "placement");
    near(
      p.box.max.map((v, i) => v - (p.box.min[i] as number)),
      [21.213203436, 21.213203436, 10],
    );
    near(p.box.min, [0, 0, 0]);
    near(p.frame.t, [7.071067812, 0, 0]);
  });

  test("the candidate envelope enlarges the footprint and can refuse the fit", () => {
    const wide = {
      ...candidate,
      envelope: boxOf([0, 0, 0], [30, 10, 10]),
    };
    const narrow = {
      ...region,
      domain: { min: region.domain.min, max: [22, 22, 40] as V3 },
    };
    const place = (c: typeof candidate) =>
      placeLinear(
        {
          candidates: [c],
          region: narrow,
          count: 1,
          orientations: [turned],
        },
        {},
      ).placements.length;
    expect(place(candidate)).toBe(1);
    expect(place(wide)).toBe(0);
  });

  test("face_inward turns about W and keeps the tilt", () => {
    const tilted = mulRot(rotationOf([20, 0, 0]), SUPPORT_ORIENTATION);
    const r = placeBoundary(
      {
        candidates: [candidate],
        region,
        count: 1,
        orientations: [tilted],
      },
      { edges: ["south"], faceInward: true },
    );
    const p = must(r.placements[0], "placement");
    const c = Math.cos((20 * Math.PI) / 180);
    const s = Math.sin((20 * Math.PI) / 180);
    near(rotVec(p.frame.r, [0, 0, 1]), [0, c, -s]);
  });
});

describe("local detail under rotation", () => {
  const surface = (extra: Record<string, unknown> = {}) => ({
    id: "s",
    kind: "planar_region" as const,
    role: "exterior_surface",
    positionCm: [0, 0, 10] as V3,
    sizeCm: [30, 30] as [number, number],
    stepCm: 10 as const,
    ...extra,
  });
  const paint = [
    {
      region: "s",
      use: "detailing.pattern",
      parameters: { kind: "fill", color: "#603020", rect_cm: [0, 0, 10, 30] },
    },
  ];
  const assembly = (): ModelSpec => ({
    regions: [surface({ targets: ["a"] })],
    children: [block("a", [30, 30, 10])],
    effects: paint,
  });
  const nested = (rotation: V3): ModelSpec => ({
    children: [{ key: "g", inline: assembly(), rotation: [...rotation] }],
  });

  test("a co-rotated assembly binds the same local cells", () => {
    const still = run(nested([0, 0, 0]));
    const spun = run(nested([10, 20, 30]));
    expect(spun.appearance.bindings).toEqual(still.appearance.bindings);
    expect(spun.appearance.layers).toEqual(still.appearance.layers);
  });

  const against = (child: Record<string, unknown>): ModelSpec => ({
    regions: [surface({ targets: ["a", "b"], sizeCm: [60, 30] })],
    children: [block("a", [30, 30, 10]), block("b", [30, 30, 10], child)],
    effects: paint,
  });

  test("a cardinal relative turn maps with signed axes and a negative offset", () => {
    const a = run(against({ rotation: [0, 0, 180], positionCm: [60, 30, 0] }));
    const parts = new Set(a.appearance.bindings.map((b) => b.part));
    expect(parts.size).toBe(2);
    const turned = must(
      a.appearance.bindings.find((b) => b.part.includes("_2f_b_")),
      "b",
    );
    expect(turned.layers[0]).toMatchObject({
      // b holds region point (30..60, 0..30) as its own (30..0, 30..0)
      origin: [60, 30, 10],
      u: [-1, 0, 0],
      v: [0, -1, 0],
    });
  });

  test("a region layer shared by two parts is one cell grid", () => {
    const a = run(against({ positionCm: [30, 0, 0] }));
    expect(a.appearance.layers).toHaveLength(1);
  });

  test.each([
    [
      "turned in plane by 30 degrees",
      { rotation: [0, 0, 30], positionCm: [40, 0, 0] },
    ],
    [
      "tilted out of the region plane",
      { rotation: [30, 0, 0], positionCm: [30, 0, 0] },
    ],
  ])("skips a target %s and says why", (_n, child) => {
    const a = run(against(child));
    expect(a.appearance.bindings.every((b) => !b.part.includes("_2f_b_"))).toBe(
      true,
    );
    expect(JSON.stringify(a.appearance.report)).toContain("skipped");
    expect(a.diagnostics.map((d) => d.code)).toContain(
      "appearance.skipped-target",
    );
    expect(
      detailAt(
        a,
        a.appearance.bindings[0]?.part as string,
        "south",
        [5, 15, 10],
      ),
    ).toBe("603020");
  });

  test("a fractional relative translation is excluded", () => {
    const a = run({
      regions: [surface({ targets: ["a", "g"] })],
      children: [
        block("a", [30, 30, 10]),
        {
          key: "g",
          rotation: [0, 0, 45],
          inline: {
            children: [
              block("b", [30, 30, 10], {
                rotation: [0, 0, -45],
                positionCm: [50, 0, 0],
              }),
            ],
          },
        },
      ],
      effects: paint,
    });
    expect(a.diagnostics.map((d) => d.message).join(" ")).toMatch(
      /whole centimeter|integer|fraction/i,
    );
  });
});
