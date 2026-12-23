import { describe, expect, test } from "bun:test";
import { constants } from "node:buffer";
import { compileBundle } from "../../../src/domain";
import {
  fitsBuffer,
  MAX_BUFFER_BYTES,
} from "../../../src/domain/representation";

const volume = (size: [number, number, number], to: [number, number, number]) =>
  compileBundle({
    version: 1,
    entries: ["m.ts"],
    declarations: [
      { kind: "material", id: "m.ts#m", color: "#808080" },
      {
        kind: "geometry",
        id: "m.ts#g",
        size,
        cellCm: 1,
        operations: [
          { op: "point", material: "m.ts#m", at: [0, 0, 0] },
          { op: "point", material: "m.ts#m", at: to },
        ],
      },
    ],
  });

describe("representation limits, not product quotas", () => {
  test("a 4,097-cell slice row with its palette map is an ordinary volume", () => {
    const row = `a${".".repeat(4095)}a`;
    const r = compileBundle({
      version: 1,
      entries: ["m.ts"],
      declarations: [
        { kind: "material", id: "m.ts#m", color: "#808080" },
        {
          kind: "geometry",
          id: "m.ts#g",
          size: [4097, 1, 1],
          cellCm: 1,
          palette: { a: "m.ts#m" },
          operations: [
            {
              op: "slices",
              axis: "z",
              slices: [{ from: 0, to: 0, rows: [row] }],
            },
          ],
        },
      ],
    });
    if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
    const g = r.model.find("geometry", "m.ts#g");
    expect(g?.volume?.occupiedCount).toBe(2);
  });

  test("a single-axis volume longer than any former cap compiles with its end cells", () => {
    const r = volume([4097, 1, 1], [4096, 0, 0]);
    if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
    const g = r.model.find("geometry", "m.ts#g");
    expect(g?.volume?.size).toEqual([4097, 1, 1]);
    expect(g?.volume?.occupiedCount).toBe(2);
  });

  test("an unsafe cell product is diagnosed without attempting the allocation", () => {
    for (const size of [
      [2 ** 31, 2 ** 31, 2 ** 31],
      [2 ** 20, 2 ** 20, 2],
    ] as [number, number, number][]) {
      const r = volume(size, [0, 0, 0]);
      expect(r.ok).toBe(false);
      if (!r.ok)
        expect(r.diagnostics.map((d) => d.code)).toContain(
          "geometry.too-large",
        );
    }
  });

  test("the buffer limit is the one the evaluating runtime reports", () => {
    expect(MAX_BUFFER_BYTES).toBe(constants.MAX_LENGTH);
    expect(fitsBuffer(MAX_BUFFER_BYTES)).toBe(true);
    expect(fitsBuffer(MAX_BUFFER_BYTES + 1)).toBe(false);
    expect(fitsBuffer(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
