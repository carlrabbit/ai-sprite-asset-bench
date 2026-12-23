// Modular continuity (M0025): independently prepared patches of one pattern field equal the window
// of the whole, and both equal scalar formulas written here. Hash-derived expectations were
// computed outside the code under test (32-bit reimplementation of the coordinate hash).
import { describe, expect, test } from "bun:test";
import {
  applyCell,
  EFFECTS,
  type Grid,
  newGrid,
  type RGB,
} from "../../../src/authoring/effects";
import { repoRegistry } from "./helpers";

type P = Record<string, unknown>;
type Mark = [name: "detailing.pattern" | "detailing.variation", params: P];

const BRICK = "#A65B42";
const MORTAR = "#D8C7AD";
const BASE: RGB = [100, 100, 100];
const rgb = (hex: string): RGB =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as RGB;
const euclid = (a: number, b: number): number => ((a % b) + b) % b;

const run = (g: Grid, [name, params]: Mark): void => {
  (EFFECTS[name] as (g: Grid, p: never, at: string) => unknown)(
    g,
    params as never,
    "t",
  );
};

/** Pattern cell "u,v" -> color after the ordered effects, for one patch [u0, u1) x [v0, v1). */
function patch(
  marks: readonly Mark[],
  [u0, u1]: readonly [number, number],
  [v0, v1]: readonly [number, number],
  step = 1,
): Map<string, RGB> {
  const grids = marks.map(([name, params]) => {
    const g = newGrid(u1 - u0, v1 - v0, step);
    run(g, [name, { ...params, sample_offset_cm: [u0 * step, v0 * step] }]);
    return g;
  });
  const out = new Map<string, RGB>();
  for (let j = 0; j < v1 - v0; j++)
    for (let i = 0; i < u1 - u0; i++)
      out.set(
        `${u0 + i},${v0 + j}`,
        grids.reduce<RGB>((c, g) => applyCell(g, j * g.width + i, c), BASE),
      );
  return out;
}

const U = [
  [-13, 14],
  [14, 39],
  [39, 74],
] as const;
const V = [
  [-7, 8],
  [8, 23],
  [23, 32],
] as const;
const whole = (marks: readonly Mark[]) => patch(marks, [-13, 74], [-7, 32]);
/** The nine patches, prepared one by one in reversed order, then stitched. */
function stitched(marks: readonly Mark[]): Map<string, RGB> {
  const out = new Map<string, RGB>();
  for (const v of [...V].reverse())
    for (const u of [...U].reverse())
      for (const [key, c] of patch(marks, u, v)) {
        expect(out.has(key)).toBe(false);
        out.set(key, c);
      }
  return out;
}
/** Compare both against an independent formula of the pattern cell. */
function expectField(
  marks: readonly Mark[],
  oracle: (u: number, v: number) => RGB,
): void {
  const one = whole(marks);
  const many = stitched(marks);
  expect(one.size).toBe(87 * 39);
  expect(many.size).toBe(one.size);
  const wrong: string[] = [];
  for (let v = -7; v < 32; v++)
    for (let u = -13; u < 74; u++) {
      const want = oracle(u, v).join();
      const key = `${u},${v}`;
      if (one.get(key)?.join() !== want) wrong.push(`whole ${key}`);
      if (many.get(key)?.join() !== want) wrong.push(`patches ${key}`);
    }
  expect(wrong.slice(0, 5)).toEqual([]);
}

const brick = (extra: P = {}): Mark => [
  "detailing.pattern",
  {
    kind: "brick",
    brick_cm: [20, 10],
    mortar_cm: 2,
    colors: [BRICK, MORTAR],
    ...extra,
  },
];
const brickOracle = (u: number, v: number): RGB => {
  const shift = euclid(Math.floor(v / 10), 2) === 1 ? 10 : 0;
  return rgb(euclid(u - shift, 20) < 2 || euclid(v, 10) < 2 ? MORTAR : BRICK);
};
const checker = (extra: P = {}): Mark => [
  "detailing.pattern",
  {
    kind: "checker",
    tile_cm: [7, 11],
    colors: ["#112233", "#DDEEFF"],
    ...extra,
  },
];
const checkerOracle = (u: number, v: number): RGB =>
  rgb(
    euclid(Math.floor(u / 7) + Math.floor(v / 11), 2) === 0
      ? "#112233"
      : "#DDEEFF",
  );
const PALETTE = ["#70834B", "#788B51", "#82935A", "#687C45"];
const variation = (extra: P = {}): Mark => [
  "detailing.variation",
  { seed: 73, feature_cm: [9, 7], palette: PALETTE, ...extra },
];

const differs = (a: Map<string, RGB>, b: Map<string, RGB>): number =>
  [...a].filter(([k, c]) => b.get(k)?.join() !== c.join()).length;

describe("brick across subdivisions", () => {
  test("patches and whole equal the scalar formula, negative offsets included", () => {
    expectField([brick()], brickOracle);
  });
  test("reference cells at pattern origin", () => {
    const cells = whole([brick()]);
    for (const [key, color] of [
      ["0,0", MORTAR],
      ["3,3", BRICK],
      ["10,13", MORTAR],
      ["3,13", BRICK],
      ["-1,-1", BRICK],
    ] as const)
      expect(cells.get(key)).toEqual(rgb(color));
  });
  test("a nonzero pattern origin is subtracted from the pattern coordinate", () => {
    expectField([brick({ origin_cm: [3, -5] })], (u, v) =>
      brickOracle(u - 3, v + 5),
    );
  });
  test("offsets a whole period apart are the same finite variant", () => {
    const at = (u: number, v: number) =>
      patch([brick()], [u, u + 33], [v, v + 24]);
    // period: 20 along U, two courses (20) along V
    const reference = [...at(13, 0).values()];
    for (const [u, v] of [
      [73, 0],
      [-7, 20],
      [33, -40],
    ] as const)
      expect([...at(u, v).values()]).toEqual(reference);
  });
  test("a wrong phase is visible: reset offset, half period, one course", () => {
    const right = patch([brick()], [73, 164], [0, 60]);
    for (const off of [
      [0, 0],
      [83, 0],
      [73, 10],
    ] as const) {
      const wrong = newGrid(91, 60, 1);
      run(wrong, brick({ sample_offset_cm: [...off] }));
      const shown = new Map(
        [...right.keys()].map((key) => {
          const [u, v] = key.split(",").map(Number) as [number, number];
          return [key, applyCell(wrong, v * 91 + (u - 73), BASE)];
        }),
      );
      expect(differs(right, shown)).toBeGreaterThan(100);
    }
  });
  test("a 10 cm lattice with scaled sizes is the same field", () => {
    const fine = patch(
      [brick({ sample_offset_cm: [0, 0] })],
      [-7, 40],
      [-5, 27],
    );
    const coarse = patch(
      [brick({ brick_cm: [200, 100], mortar_cm: 20 })],
      [-7, 40],
      [-5, 27],
      10,
    );
    expect([...coarse]).toEqual([...fine]);
  });
});

describe("checker and stripes across subdivisions", () => {
  test("checker equals floor parity", () => {
    expectField([checker()], checkerOracle);
  });
  test("an inherit tile keeps the base in every patch", () => {
    expectField([checker({ colors: ["#112233", null] })], (u, v) =>
      checkerOracle(u, v).join() === rgb("#112233").join()
        ? rgb("#112233")
        : BASE,
    );
  });
  test("tile periods are twice the tile, and half a period inverts", () => {
    const at = (u: number, v: number) => [
      ...patch([checker()], [u, u + 20], [v, v + 25]).values(),
    ];
    expect(at(14, -22)).toEqual(at(0, 0));
    expect(at(7, 0)).not.toEqual(at(0, 0));
  });
  test.each(["u", "v"] as const)(
    "stripes along %s: offset combines with phase",
    (axis) => {
      const stripes: Mark = [
        "detailing.pattern",
        {
          kind: "stripes",
          axis,
          width_cm: 3,
          period_cm: 11,
          phase_cm: -4,
          color: "#FFFFFF",
        },
      ];
      expectField([stripes], (u, v) =>
        euclid((axis === "u" ? u : v) + 4, 11) < 3 ? rgb("#FFFFFF") : BASE,
      );
    },
  );
});

describe("seeded variation across subdivisions", () => {
  /** Features fixed in pattern coordinates: cell -> hash-derived values computed independently. */
  const SELECTED = [
    // cell, feature, palette index (seed 73), amplitude-20 delta (seed 73)
    ["0,0", "0,0", 3, -3],
    ["9,0", "1,0", 0, 1],
    ["0,7", "0,1", 1, 4],
    ["-1,-1", "-1,-1", 2, 7],
    ["72,28", "8,4", 0, 13],
    ["-13,-7", "-2,-1", 3, -12],
  ] as const;

  test("palette: patches equal the whole and the expected features", () => {
    const one = whole([variation()]);
    expect([...stitched([variation()])].sort()).toEqual([...one].sort());
    for (const [cell, , index] of SELECTED)
      expect(one.get(cell)).toEqual(rgb(PALETTE[index] as string));
    // one feature, one color
    for (let v = 0; v < 7; v++)
      for (let u = 0; u < 9; u++)
        expect(one.get(`${u},${v}`)).toEqual(one.get("0,0"));
  });
  test("amplitude: the additive delta continues the same way", () => {
    const marks = [variation({ palette: undefined, amplitude: 20 })];
    const one = whole(marks);
    expect([...stitched(marks)].sort()).toEqual([...one].sort());
    for (const [cell, , , delta] of SELECTED)
      expect(one.get(cell)).toEqual([100 + delta, 100 + delta, 100 + delta]);
  });
  test("another seed gives another field", () => {
    expect(
      differs(whole([variation()]), whole([variation({ seed: 74 })])),
    ).toBeGreaterThan(500);
  });
});

describe("order, clipping and validation", () => {
  test("ordered effects give the same result in patches as in one region", () => {
    const marks = [
      brick(),
      variation({ palette: undefined, amplitude: 30 }),
      checker({ colors: [null, "#204060"] }),
    ];
    expect([...stitched(marks)].sort()).toEqual([...whole(marks)].sort());
    const reordered = [marks[2], marks[0], marks[1]] as Mark[];
    expect(differs(whole(marks), whole(reordered))).toBeGreaterThan(100);
  });
  test("rect_cm stays in region cells; the field behind it is the offset one", () => {
    const g = newGrid(30, 20, 1);
    run(g, brick({ sample_offset_cm: [-13, 41], rect_cm: [4, 3, 26, 17] }));
    for (let j = 0; j < 20; j++)
      for (let i = 0; i < 30; i++) {
        const inside = i >= 4 && i < 26 && j >= 3 && j < 17;
        expect(applyCell(g, j * 30 + i, BASE)).toEqual(
          inside ? brickOracle(i - 13, j + 41) : BASE,
        );
      }
  });
  test("large offsets remain exact", () => {
    const far = 20 * 100_000_000_000_000;
    const at = (o: number) => {
      const g = newGrid(40, 20, 1);
      run(g, brick({ sample_offset_cm: [o, -o] }));
      return Array.from({ length: 800 }, (_, k) => applyCell(g, k, BASE));
    };
    expect(at(far)).toEqual(at(0));
    expect(at(-far)).toEqual(at(0));
  });
  test.each([
    [
      "not cell aligned",
      [brick({ sample_offset_cm: [5, 0] })],
      10,
      /whole number/,
    ],
    ["fractional", [brick({ sample_offset_cm: [0.5, 0] })], 1, /whole number/],
    [
      "not finite",
      [brick({ sample_offset_cm: [Number.NaN, 0] })],
      1,
      /number of cm/,
    ],
    ["not a pair", [brick({ sample_offset_cm: [1] })], 1, /\[u, v\]/],
    [
      "beyond exact integers",
      [brick({ sample_offset_cm: [2 ** 53, 0] })],
      1,
      /too large/,
    ],
    [
      "sum beyond exact integers",
      [brick({ sample_offset_cm: [Number.MAX_SAFE_INTEGER, 0] })],
      1,
      /exact integer/,
    ],
    ["negative mortar", [brick({ mortar_cm: -1 })], 1, /nonnegative/],
    ["mortar as thick as the brick", [brick({ mortar_cm: 10 })], 1, /thinner/],
    [
      "offset on rows",
      [
        [
          "detailing.pattern",
          {
            kind: "rows",
            rows: ["#"],
            symbols: { "#": "#000000" },
            sample_offset_cm: [1, 0],
          },
        ] as Mark,
      ],
      1,
      /does not apply/,
    ],
    ["empty palette", [variation({ palette: [] })], 1, /at least one color/],
    ["unsafe seed", [variation({ seed: 2 ** 53 })], 1, /seed/],
    ["zero feature", [variation({ feature_cm: [0, 7] })], 1, /positive/],
  ] as const)("refused: %s", (_name, marks, step, message) => {
    expect(() => run(newGrid(10, 10, step), marks[0] as Mark)).toThrow(message);
  });
});

describe("discovery", () => {
  test("the registered operations declare the sampling offset and their other parameters", async () => {
    const reg = await repoRegistry();
    const names = (id: string) => reg.parametersOf(id).map((p) => p.name);
    for (const id of ["detailing.pattern", "detailing.variation"])
      expect(names(id)).toContain("sample_offset_cm");
    for (const id of ["detailing.wear", "detailing.crack", "detailing.text"]) {
      expect(names(id).length).toBeGreaterThan(0);
      expect(names(id)).not.toContain("sample_offset_cm");
    }
  });
});
