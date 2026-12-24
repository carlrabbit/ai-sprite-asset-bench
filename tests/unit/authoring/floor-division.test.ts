// M0025 A1: floor division of pattern coordinates at both ends of the accepted integer range,
// against an unbounded-integer oracle, directly and through the observable continuous effects.
import { describe, expect, test } from "bun:test";
import {
  applyCell,
  EFFECTS,
  type Grid,
  newGrid,
  type RGB,
} from "../../../src/authoring/effects";
import { cellHash } from "../../../src/authoring/rng";

const MAX = Number.MAX_SAFE_INTEGER;
const floor = (a: bigint, b: bigint): bigint => {
  const q = a / b;
  return a % b < 0n ? q - 1n : q;
};
const mod = (a: bigint, b: bigint): bigint => a - floor(a, b) * b;

const W = 24;
const H = 24;
const BASE: RGB = [9, 9, 9];
const run = (
  name: "detailing.pattern" | "detailing.variation",
  p: Record<string, unknown>,
  width = W,
  height = H,
): string[] => {
  const g: Grid = newGrid(width, height, 1);
  (EFFECTS[name] as (g: Grid, p: never, at: string) => unknown)(
    g,
    p as never,
    "t",
  );
  return Array.from({ length: width * height }, (_, k) =>
    applyCell(g, k, BASE).join(),
  );
};
const cells = (
  [ou, ov]: readonly [number, number],
  color: (u: bigint, v: bigint) => string,
): string[] =>
  Array.from({ length: W * H }, (_, k) =>
    color(BigInt(ou) + BigInt(k % W), BigInt(ov) + BigInt(Math.floor(k / W))),
  );

/** Offsets at the limits the effects accept for this grid, plus the reported failing value. */
const EDGES = [
  -(MAX - W),
  -(MAX - W - 1),
  -(MAX - W - 6),
  -9007199254740960,
  MAX - W,
  MAX - W - 5,
  -1,
  0,
  13,
];
const PAIRS = EDGES.map(
  (u, i) => [u, EDGES[(i + 3) % EDGES.length] ?? 0] as const,
);

describe("floor division at the safe integer limits", () => {
  test("the reported value: -9007199254740989 by 7", () => {
    const a = -9007199254740989;
    const want = floor(BigInt(a), 7n);
    // one-cell region, 7 cm tiles: the color is the parity of the two tile indices. Both row
    // parities are checked, since a fractional quotient matches neither.
    for (const v of [0, 7]) {
      const got = run(
        "detailing.pattern",
        {
          kind: "checker",
          tile_cm: [7, 7],
          colors: ["#000000", "#ffffff"],
          sample_offset_cm: [a, v],
        },
        1,
        1,
      );
      expect(got[0]).toBe(
        mod(want, 2n) === BigInt(v / 7) ? "0,0,0" : "255,255,255",
      );
    }
  });

  test.each([1, 2, 3, 7, 9, 11, 20, 97, 1_000_003])(
    "checker with tile %i",
    (t) => {
      for (const offset of PAIRS)
        expect(
          run("detailing.pattern", {
            kind: "checker",
            tile_cm: [t, t + 2],
            colors: ["#000000", "#ffffff"],
            sample_offset_cm: [...offset],
          }),
        ).toEqual(
          cells(offset, (u, v) =>
            mod(floor(u, BigInt(t)) + floor(v, BigInt(t + 2)), 2n) === 0n
              ? "0,0,0"
              : "255,255,255",
          ),
        );
    },
  );

  test.each([
    [20, 10],
    [7, 3],
    [11, 9],
  ])("brick %i x %i", (w, h) => {
    for (const offset of PAIRS)
      expect(
        run("detailing.pattern", {
          kind: "brick",
          brick_cm: [w, h],
          mortar_cm: 2,
          colors: ["#000000", "#ffffff"],
          sample_offset_cm: [...offset],
        }),
      ).toEqual(
        cells(offset, (u, v) => {
          const [bw, bh] = [BigInt(w), BigInt(h)];
          const shift = mod(floor(v, bh), 2n) === 1n ? BigInt(w >> 1) : 0n;
          return mod(u - shift, bw) < 2n || mod(v, bh) < 2n
            ? "255,255,255"
            : "0,0,0";
        }),
      );
  });

  test.each([
    [9, 7],
    [3, 11],
    [1, 1],
  ])("variation features %i x %i", (w, h) => {
    const palette = ["#010101", "#020202", "#030303", "#040404"];
    for (const offset of PAIRS)
      expect(
        run("detailing.variation", {
          seed: 73,
          feature_cm: [w, h],
          palette,
          sample_offset_cm: [...offset],
        }),
      ).toEqual(
        cells(offset, (u, v) => {
          const x = Number(BigInt.asIntN(32, floor(u, BigInt(w))));
          const y = Number(BigInt.asIntN(32, floor(v, BigInt(h))));
          const n = (cellHash(73, x, y) % 4) + 1;
          return `${n},${n},${n}`;
        }),
      );
  });

  test("patches at the limits equal the window of the whole", () => {
    const at = -(MAX - W - 3);
    const brick = (u: number, width: number) =>
      run(
        "detailing.pattern",
        {
          kind: "brick",
          brick_cm: [7, 3],
          mortar_cm: 1,
          colors: ["#000000", "#ffffff"],
          sample_offset_cm: [u, at],
        },
        width,
        6,
      );
    const whole = brick(at, W);
    for (const [from, to] of [
      [0, 5],
      [5, 13],
      [13, W],
    ] as const) {
      const w = to - from;
      const patch = brick(at + from, w);
      for (let j = 0; j < 6; j++)
        expect(patch.slice(j * w, (j + 1) * w)).toEqual(
          whole.slice(j * W + from, j * W + to),
        );
    }
  });
});
