// M0012 INV-03: host-free observations of CURRENT orientation, placement-diagnostic and
// partition-composition behavior. Expected values are derived by hand from the fixture
// dimensions (seed sections 4-6), not from the implementation under observation.
import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { model } from "../../../../../src/author/index";
import { author } from "../../../../../src/authoring/asset";
import { loadRegistry } from "../../../../../src/authoring/registry";
import { quarterRot, rotVec } from "../../../../../src/authoring/spatial";
import { DiskSource, diskImporter } from "../../../../../src/cli/disk";
import { writeJson } from "./harness";

const root = resolve(import.meta.dir, "../../../../..");
const lib = `${root}/library`;
const reg = loadRegistry(new DiskSource(lib), diskImporter(lib));
const record: Record<string, unknown> = {};

const box = (key: string, sizeCm: [number, number, number]) =>
  model({ key, pieces: [{ key: "b", sizeCm, material: "#808080" }] });

/** A floor support whose region-local U,V,W map to asset +X,-Z,+Y (quarterTurns [3,0,0]). */
const shelf = (size: [number, number, number], place: object) =>
  model({
    key: "s",
    pieces: [{ key: "floor", sizeCm: [100, 2, 100], material: "#606060" }],
    regions: [
      {
        id: "r",
        kind: "box",
        role: "storage_volume",
        positionCm: [0, 2, 100],
        quarterTurns: [3, 0, 0],
        sizeCm: size,
        support: true,
      },
    ],
    children: [
      {
        key: "items",
        place: {
          use: "placement.supported_population",
          region: "r",
          ...place,
        } as never,
      },
    ],
  });

function run(use: ReturnType<typeof model>, name = "t") {
  try {
    const a = author(reg, { use, name });
    return {
      ok: true as const,
      placements: a.flat.components.flatMap((c) => c.placements),
      diagnostics: a.diagnostics.map((d) => `${d.code}: ${d.message}`),
      pieces: a.flat.pieces
        .filter((p) => p.key !== "floor")
        .map((p) => ({
          path: p.component,
          min: p.box.min,
          max: p.box.max,
          partition: p.partition,
        })),
      partitions: a.flat.partitions,
    };
  } catch (e) {
    const err = e as { code?: string; message: string };
    return { ok: false as const, code: err.code, message: err.message };
  }
}

test("quarter-turn conventions", () => {
  const region = quarterRot([3, 0, 0]);
  const upright = quarterRot([1, 0, 0]);
  expect(rotVec(region, [0, 0, 1])).toEqual([0, 1, 0]); // W -> +Y
  expect(rotVec(region, [0, 1, 0])).toEqual([0, 0, -1]); // V -> -Z
  expect(rotVec(upright, [0, 1, 0])).toEqual([0, 0, 1]); // model +Y -> +W
  expect(rotVec(upright, [0, 0, 1])).toEqual([0, -1, 0]); // model +Z -> -V
});

test("default orientation of a Y-up candidate on a support region", () => {
  // W8 H12 D5 into U20 V10 W15: identity occupies [8,12,5] (V 12 > 10); upright is [8,5,12].
  const candidates = [{ use: box("c", [8, 12, 5]) }];
  const dflt = run(shelf([20, 10, 15], { candidates, count: 1 }));
  const up = run(
    shelf([20, 10, 15], { candidates, count: 1, orientations: [[1, 0, 0]] }),
  );
  record.orientation = { default: dflt, upright: up };
  expect(dflt.ok && dflt.placements[0]?.placed).toBe(0);
  expect(up.ok && up.placements[0]?.placed).toBe(1);
  if (up.ok) {
    const p = up.pieces[0];
    expect(p && [0, 1, 2].map((i) => (p.max[i] ?? 0) - (p.min[i] ?? 0))).toEqual([
      8, 12, 5,
    ]);
  }
});

test("placement shortfalls and what they report today", () => {
  // shrub U30 V30 W55 into [65,40,40]: W deficit 15 cm
  const deficit = run(
    shelf([65, 40, 40], {
      candidates: [{ use: box("shrub", [30, 30, 55]) }],
      count: 1,
    }),
  );
  // two 9-wide cans with gap 1 fit in U20 (9+1+9=19); a third does not
  const can = [{ use: "model.container.drink_can" }];
  const capacity = run(
    shelf([20, 10, 15], {
      candidates: can,
      count: 3,
      orientations: [[1, 0, 0]],
      options: { gap_cm: 1 },
    }),
  );
  const required = run(
    shelf([20, 10, 15], {
      candidates: can,
      count: 3,
      orientations: [[1, 0, 0]],
      options: { gap_cm: 1 },
      requireAll: true,
    }),
  );
  // reservation removes [0,10) of U: only one 9-wide can fits in [10,20); touching is allowed
  const reserved = run(
    shelf([20, 10, 15], {
      candidates: can,
      count: 2,
      orientations: [[1, 0, 0]],
      reserved: [{ minCm: [0, 0, 0], sizeCm: [10, 10, 15] }],
    }),
  );
  // inset 1 with a 10 cm lattice: first slot U=10, one can fits
  const lattice = run(
    shelf([20, 10, 15], {
      candidates: can,
      count: 2,
      orientations: [[1, 0, 0]],
      options: { inset_u_cm: 1 },
      stepCm: [10, 1, 1],
    }),
  );
  record.placement = { deficit, capacity, required, reserved, lattice };
  expect(deficit.ok && deficit.placements[0]?.unplaced).toBe(1);
  expect(capacity.ok && capacity.placements[0]?.placed).toBe(2);
  expect(capacity.ok && capacity.placements[0]?.unplaced).toBe(1);
  expect(required.ok).toBe(false);
  expect(reserved.ok && reserved.placements[0]?.placed).toBe(1);
  expect(lattice.ok && lattice.placements[0]?.placed).toBe(1);
});

/** A library-like child with two declared partitions. */
const twoPart = (key: string, structure: number, contents: number) =>
  model({
    key,
    partitions: [
      { name: "structure", priority: structure },
      { name: "contents", priority: contents },
    ],
    children: [
      {
        key: "frame",
        use: box(`${key}_f`, [10, 2, 10]),
        partition: "structure",
      },
      {
        key: "goods",
        use: box(`${key}_g`, [4, 4, 4]),
        positionCm: [2, 2, 2],
        partition: "contents",
      },
    ],
  });

const compose = (
  children: object[],
  partitions?: { name: string; priority: number }[],
) =>
  model({
    key: "p",
    ...(partitions ? { partitions } : {}),
    children: children as never,
  });

test("partition composition today", async () => {
  const a = twoPart("shelfunit", 0, 1);
  const b = twoPart("fridge", 2, 3);
  const at = (use: unknown, x: number, extra: object = {}) => ({
    key: `k${x}`,
    use,
    positionCm: [x, 0, 0],
    ...extra,
  });
  const cases = {
    sameNamesDifferentPriorities: compose([at(a, 0), at(b, 20)]),
    renamedIndependent: compose([
      at(a, 0, {
        partitionMap: { structure: "shelf_frame", contents: "shelf_stock" },
      }),
      at(b, 20, {
        partitionMap: { structure: "fridge_frame", contents: "fridge_stock" },
      }),
    ]),
    mergeToParentDeclared: compose(
      [
        at(a, 0, {
          partitionMap: { structure: "fixtures", contents: "stock" },
        }),
        at(b, 20, {
          partitionMap: { structure: "fixtures", contents: "stock" },
        }),
      ],
      [
        { name: "fixtures", priority: 5 },
        { name: "stock", priority: 9 },
      ],
    ),
    collapseChild: compose([at(a, 0, { partition: "one" })]),
    partialMap: compose([
      at(a, 0, { partitionMap: { contents: "stock" } }),
    ]),
    unknownMapKey: compose([at(a, 0, { partitionMap: { nope: "x" } })]),
    repeatedSameChild: compose([at(a, 0), at(a, 20)]),
  };
  const out = Object.fromEntries(
    Object.entries(cases).map(([k, v]) => [k, run(v)]),
  );
  record.partitions = out;
  expect(out.sameNamesDifferentPriorities?.ok).toBe(false);
  expect(out.mergeToParentDeclared?.ok).toBe(false);
  expect(out.collapseChild?.ok).toBe(false);
  expect(out.renamedIndependent?.ok).toBe(true);
  expect(out.repeatedSameChild?.ok).toBe(true);
  await writeJson("authoring.json", record);
});
