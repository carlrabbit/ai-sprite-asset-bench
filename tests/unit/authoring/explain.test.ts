// Placement explanations against hand-computed facts: deficits, lattice exclusion, real blockers and
// achieved counts. The selected placements themselves are covered by placement.test.ts.
import { describe, expect, test } from "bun:test";
import { type ModelSpec, model } from "../../../src/author/physical";
import { author } from "../../../src/authoring/asset";
import { describePlacement, Trace } from "../../../src/authoring/ops/explain";
import {
  placeBoundary,
  placeGrid,
  placeLinear,
  placeSeeded,
  placeSupported,
  regionOf,
} from "../../../src/authoring/ops/placement";
import { Xorshift32 } from "../../../src/authoring/rng";
import {
  type Box,
  type FitCandidate,
  IDENTITY_ROT,
} from "../../../src/authoring/spatial";
import { AuthoringError } from "../../../src/authoring/types";
import { must, repoRegistry } from "./helpers";

const item = (w: number, d: number, h: number): FitCandidate => ({
  bounds: { min: [0, 0, 0], max: [w, d, h] },
});
const box = (min: [number, number, number], max: [number, number, number]) =>
  ({ min, max }) as Box;

describe("placement explanations", () => {
  test("a 30 x 30 x 55 shrub in a 65 x 40 x 40 volume is 15 cm short in W", () => {
    const r = placeSupported({
      candidates: [item(30, 30, 55)],
      region: regionOf([65, 40, 40], 1),
      count: 1,
    });
    const [s] = must(r.explanation, "an explanation");
    expect(s?.cause).toBe("too-large");
    expect(s?.candidates[0]).toMatchObject({
      candidate: 0,
      required_cm: [30, 30, 55],
      available_cm: [65, 40, 40],
      deficit_cm: [0, 0, 15],
    });
    expect(describePlacement(r.explanation ?? [])).toContain(
      "W clearance short 15 cm (needs 55, has 40)",
    );
  });

  test("an authored reservation blocks; touching does not", () => {
    const r = placeLinear({
      candidates: [item(20, 10, 10)],
      region: regionOf([60, 10, 10], 1),
      reserved: [box([20, 0, 0], [60, 10, 10])],
      count: 2,
    });
    expect(r.placements).toHaveLength(1);
    const c = r.explanation?.[0]?.candidates[0];
    expect(r.explanation?.[0]?.cause).toBe("blocked");
    expect(c?.blocking_reservations).toEqual([0]);
    expect(c?.rejected.overlap).toBeGreaterThan(0);
    const touching = placeLinear({
      candidates: [item(20, 10, 10)],
      region: regionOf([60, 10, 10], 1),
      reserved: [box([20, 0, 0], [40, 10, 10])],
      count: 2,
    });
    expect(touching.placements).toHaveLength(2);
    expect(touching.explanation).toBeUndefined();
  });

  test("a domain wide enough but without a lattice position is lattice-excluded", () => {
    const r = placeGrid(
      {
        candidates: [item(10, 10, 5)],
        region: regionOf([40, 40, 10], 20),
        count: 1,
      },
      { insetU: 15 },
    );
    expect(r.placements).toHaveLength(0);
    // domain U [15, 25): 10 cm wide, but no multiple of 20
    const [s] = must(r.explanation, "an explanation");
    expect(s?.cause).toBe("lattice-excluded");
    expect(s?.candidates[0]?.lattice_excluded).toEqual(["u"]);
    // both rows' only lattice slot was tried and left the domain
    expect(s?.candidates[0]?.rejected.outside).toBe(2);
    expect(s?.domain).toEqual(box([15, 0, 0], [25, 40, 10]));
  });

  test("two cans fit a shelf row, the third does not; earlier items are named", () => {
    const r = placeLinear(
      {
        candidates: [item(9, 9, 12)],
        region: regionOf([20, 10, 15], 1),
        count: 3,
      },
      { gap: 1 },
    );
    expect([r.placements.length, r.unplaced]).toEqual([2, 1]);
    expect(r.capacity).toBeNull();
    expect(r.explanation?.[0]?.cause).toBe("no-further-slot");
  });

  test("seeded exhaustion and an empty inset domain keep their own causes", () => {
    const r = placeSeeded(
      {
        candidates: [item(20, 20, 5)],
        region: regionOf([20, 20, 10], 1),
        count: 2,
      },
      { seed: 5, attempts: 3 },
    );
    expect(r.explanation?.[0]?.cause).toBe("attempts-exhausted");
    expect(r.explanation?.[0]?.candidates[0]).toMatchObject({
      attempts: 3,
      item_overlaps: 3,
    });
    const empty = placeLinear(
      {
        candidates: [item(5, 5, 5)],
        region: regionOf([20, 20, 10], 1),
        count: 1,
      },
      { insetStart: 10, insetEnd: 10 },
    );
    expect(empty.explanation?.[0]?.cause).toBe("empty-domain");
  });

  test("mixed rejections are listed, none claimed to explain every try", () => {
    const reserved = [box([0, 0, 0], [5, 5, 5])];
    const trace = new Trace(1, [...reserved, box([5, 0, 0], [10, 5, 5])]);
    trace.note(0, 0, "overlap", 0);
    trace.note(0, 0, "alignment");
    trace.note(0, 0, "outside");
    // many hits by one earlier item stay one count and one representative box
    for (let i = 0; i < 1000; i++) trace.note(0, 0, "overlap", 1);
    const s = trace.section({
      candidates: [item(2, 2, 2)],
      orientations: [IDENTITY_ROT],
      region: regionOf([20, 20, 10], 1),
      domain: box([0, 0, 0], [20, 20, 10]),
    });
    expect(s.candidates[0]).toMatchObject({
      attempts: 1003,
      rejected: { alignment: 1, outside: 1, overlap: 1001 },
      blocking_reservations: [0],
      item_overlaps: 1000,
      blocker: { kind: "reserved", index: 0, box: reserved[0] },
    });
    const text = describePlacement([s]);
    expect(text).toBe(
      "no further slot found; observed overlap (reserved box 0, 1000 rejection(s) by earlier items), alignment, outside-domain rejections",
    );
  });

  const alternating = () => {
    let n = 0;
    return () => ({ pick: () => n++ % 2 });
  };

  test("a later seeded success keeps the earlier failed item's evidence", () => {
    const r = placeSeeded(
      {
        candidates: [item(11, 1, 1), item(1, 1, 1)],
        region: regionOf([10, 10, 10], 1),
        selector: alternating(),
        count: 2,
      },
      { seed: 9, attempts: 1 },
    );
    expect([r.placements.length, r.unplaced]).toEqual([1, 1]);
    const s = must(r.explanation?.[0], "a section");
    expect(s.failed_items).toBe(1);
    expect(s.candidates.map((c) => [c.attempts, c.rejected.outside])).toEqual([
      [1, 1],
      [0, 0],
    ]);
    // the rejected candidate drew nothing: the placed one uses the first two draws
    const rng = new Xorshift32(9);
    expect(r.placements[0]?.box.min).toEqual([rng.index(10), rng.index(10), 0]);
  });

  test("a reservation-blocked seeded item is reported with its blocker", () => {
    const reserved = [box([0, 0, 0], [1, 1, 1])];
    const r = placeSeeded(
      {
        candidates: [item(10, 10, 1), item(1, 1, 1)],
        region: regionOf([10, 10, 10], 1),
        reserved,
        selector: alternating(),
        count: 2,
      },
      { seed: 9, attempts: 1 },
    );
    expect(r.placements).toHaveLength(1);
    expect(r.explanation?.[0]?.candidates[0]).toMatchObject({
      rejected: { overlap: 1 },
      blocking_reservations: [0],
      blocker: { kind: "reserved", index: 0, box: reserved[0] },
    });
    expect(describePlacement(r.explanation ?? [])).toBe(
      "seeded attempts exhausted for 1 requested item(s); observed overlap (reserved box 0) rejections",
    );
  });

  test("a boundary reports every searched edge", () => {
    const r = placeBoundary(
      {
        candidates: [item(20, 20, 5)],
        region: regionOf([40, 40, 10], 1),
        count: 9,
      },
      { edges: ["south", "north"] },
    );
    expect(r.placements).toHaveLength(4);
    expect(r.explanation?.map((s) => s.edge)).toEqual(["south", "north"]);
  });

  const shelf = (requireAll: boolean): ModelSpec => ({
    regions: [
      {
        id: "r",
        kind: "box",
        role: "storage_volume",
        sizeCm: [20, 10, 15],
        support: true,
        frame: { up: "+y", front: "+z" },
      },
    ],
    children: [
      {
        key: "cans",
        place: {
          use: "placement.supported_population",
          region: "r",
          candidates: [
            {
              use: "model.block",
              parameters: { size_cm: [9, 12, 9], material: "#808080" },
            },
          ],
          count: 3,
          options: { gap_cm: 1 },
          requireAll,
        },
      },
    ],
  });
  test("warning and requireAll failure carry the same structured facts", async () => {
    const reg = await repoRegistry();
    const run = (requireAll: boolean) =>
      author(reg, {
        use: model({ key: "s", ...shelf(requireAll) }),
        name: "s",
      });
    const a = run(false);
    const warning = must(
      a.diagnostics.find((d) => d.code === "place.unplaced"),
      "a warning",
    );
    const report = a.flat.components[0]?.placements[0];
    expect(warning.details).toEqual(report);
    expect(report).toMatchObject({ requested: 3, placed: 2, region: "r" });
    expect(report?.explanation?.[0]?.candidates[0]).toMatchObject({
      use: "model.block",
      orientation: { index: 0, up: "+w", front: "-v" },
    });
    let failure: unknown;
    try {
      run(true);
    } catch (e) {
      failure = e;
    }
    expect(failure).toBeInstanceOf(AuthoringError);
    expect((failure as AuthoringError).code).toBe("place.unplaced");
    expect((failure as AuthoringError).details).toEqual(report);
  });
});
