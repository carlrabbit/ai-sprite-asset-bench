// Named orientations and support-relative placement defaults against hand-computed matrices and
// extents: exact quarter turns only, nothing resized.
import { describe, expect, test } from "bun:test";
import { type ModelSpec, model } from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import { type Edge, placeBoundary } from "../../../src/authoring/ops/placement";
import {
  modelRot,
  quarterRot,
  regionRot,
  rotVec,
  SUPPORT_ORIENTATION,
  type V3,
} from "../../../src/authoring/spatial";
import { repoRegistry } from "./helpers";

const reg = await repoRegistry();
const run = (spec: ModelSpec) =>
  author(reg, { use: model({ key: "m", ...spec }), name: "m" });

/** W8 H12 D5 block placed once into a [20, 10, 15] box (region U, V, W). */
const placed = (
  region: Partial<NonNullable<ModelSpec["regions"]>[number]>,
  place: Record<string, unknown> = {},
  size: [number, number, number] = [20, 10, 15],
) =>
  run({
    regions: [
      {
        id: "r",
        kind: "box",
        role: "storage_volume",
        sizeCm: size,
        support: true,
        ...region,
      },
    ],
    children: [
      {
        key: "p",
        place: {
          use: "placement.linear",
          region: "r",
          candidates: [
            {
              use: "model.block",
              parameters: { size_cm: [8, 12, 5], material: "#808080" },
            },
          ],
          count: 1,
          ...place,
        },
      },
    ],
  });
const extents = (a: ReturnType<typeof run>): number[] => {
  const b = a.flat.bounds;
  if (!b) throw new Error("empty");
  return b.max.map((v, i) => v - (b.min[i] as number));
};

describe("named frames and orientations", () => {
  test("canonical matrices are the exact quarter turns", () => {
    expect(regionRot([0, 1, 0], [0, 0, 1])).toEqual(quarterRot([3, 0, 0]));
    expect(SUPPORT_ORIENTATION).toEqual(quarterRot([1, 0, 0]));
    expect(modelRot([0, 1, 0], [0, 0, 1])).toEqual(quarterRot([0, 0, 0]));
    expect(modelRot([0, 1, 0], [0, 0, -1])).toEqual(quarterRot([0, 2, 0]));
    // A rear-facing floor runs U toward -x and V toward +z.
    const rear = regionRot([0, 1, 0], [0, 0, -1]);
    expect(rotVec(rear, [1, 0, 0])).toEqual([-1, 0, 0]);
    expect(rotVec(rear, [0, 1, 0])).toEqual([0, 0, 1]);
    expect(rotVec(rear, [0, 0, 1])).toEqual([0, 1, 0]);
  });

  test.each([
    // region frame, parent extents [x, y, z] of the standing 8 x 12 x 5 block
    ["floor", { up: "+y", front: "+z" }, [8, 12, 5]],
    ["rear-facing floor", { up: "+y", front: "-z" }, [8, 12, 5]],
    [
      "wall (support relative, not world upright)",
      { up: "+x", front: "+z" },
      [12, 8, 5],
    ],
    ["ceiling", { up: "-y", front: "+z" }, [8, 12, 5]],
  ] as const)(
    "on a %s the omitted orientation stands on the support",
    (_n, frame, want) => {
      const a = placed({ frame });
      expect(a.flat.pieces).toHaveLength(1);
      expect(extents(a)).toEqual([...want]);
    },
  );

  test("the floor default has its base at W = 0 and region extents [8, 5, 12]", () => {
    const a = placed({ frame: { up: "+y", front: "+z" } });
    expect(a.flat.bounds).toEqual({ min: [0, 0, -5], max: [8, 12, 0] });
  });

  test("explicit orientations are authoritative; unturned does not fit until V is deep enough", () => {
    const floor = { frame: { up: "+y", front: "+z" } } as const;
    for (const orientations of [[[0, 0, 0]], [{ up: "+v", front: "+w" }]]) {
      expect(() => placed(floor, { orientations, requireAll: true })).toThrow(
        /1 of 1 could not be placed/,
      );
      const deep = placed(floor, { orientations }, [20, 12, 15]);
      expect(deep.flat.pieces).toHaveLength(1);
      expect(extents(deep)).toEqual([8, 5, 12]);
    }
  });

  test("a box without support keeps the unturned default", () => {
    const a = placed(
      { support: false },
      { options: {}, stepCm: 1 },
      [20, 12, 15],
    );
    expect(extents(a)).toEqual([8, 12, 5]);
  });

  test("children take a named orientation", () => {
    const a = run({
      children: [
        {
          key: "c",
          use: "model.block",
          parameters: { size_cm: [8, 12, 5], material: "#808080" },
          orientation: { up: "+y", front: "+x" },
        },
      ],
    });
    expect(extents(a)).toEqual([5, 12, 8]);
  });

  test.each([
    [
      "parallel axes",
      { orientations: [{ up: "+w", front: "-w" }] },
      /perpendicular/,
    ],
    ["an empty list", { orientations: [] }, /non-empty/],
    [
      "parent letters in a region direction",
      { orientations: [{ up: "+y", front: "+z" }] },
      /must be one of \+u/,
    ],
  ])("refuses %s", (_n, place, re) => {
    expect(() => placed({}, place)).toThrow(re);
  });

  test("refuses both forms on a region or child", () => {
    expect(() =>
      placed({
        frame: { up: "+y", front: "+z" },
        quarterTurns: [3, 0, 0],
      }),
    ).toThrow(/both frame and quarterTurns/);
    expect(() =>
      run({
        children: [
          {
            key: "c",
            use: "model.block",
            orientation: { up: "+y", front: "+z" },
            quarterTurns: [0, 1, 0],
          },
        ],
      }),
    ).toThrow(/orientation together with quarterTurns/);
  });
});

describe("boundary face_inward", () => {
  const candidate = { bounds: { min: [0, 0, 0], max: [8, 12, 5] } } as const;
  const region = {
    domain: { min: [0, 0, 0], max: [100, 100, 20] },
    origin: [0, 0, 0],
    step: [1, 1, 1],
    supportW: 0,
  } as const;
  const inward: Record<Edge, V3> = {
    south: [0, 1, 0],
    east: [-1, 0, 0],
    north: [0, -1, 0],
    west: [1, 0, 0],
  };
  test.each(["south", "east", "north", "west"] as const)(
    "items on the %s edge stand upright with their front inward",
    (edge) => {
      const r = placeBoundary(
        { candidates: [candidate], region, count: 2 },
        { edges: [edge], faceInward: true },
      );
      expect(r.placements).toHaveLength(2);
      for (const p of r.placements) {
        expect(rotVec(p.frame.r, [0, 0, 1])).toEqual(inward[edge]);
        expect(rotVec(p.frame.r, [0, 1, 0])).toEqual([0, 0, 1]);
        expect(p.box.max[2] - p.box.min[2]).toBe(12);
      }
    },
  );
  test("an orientation whose front is parallel to W cannot face an edge", () => {
    expect(() =>
      placeBoundary(
        {
          candidates: [candidate],
          region,
          orientations: [quarterRot([0, 0, 0])],
        },
        { edges: ["south"], faceInward: true },
      ),
    ).toThrow(/cannot face an edge/);
  });
});
