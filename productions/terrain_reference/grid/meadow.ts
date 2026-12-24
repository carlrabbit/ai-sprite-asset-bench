// Stepped meadow (M0025 A1, design seed docs/milestones/seeds/M0025-A1-grid-terrain.md): a 12 x 12 m
// hill of 100 cm grid columns in 50 cm elevation steps with continuous grass and soil, a worn
// stepped approach on the western flank and a few stones at exposed feet.
//
// One configurable column family. A column states its own height, the heights its sides are
// exposed down to, and its own place (`phase_cm`) for the shared pattern field; it never looks at
// a neighbor. +Y up, +Z front, all lengths in cm.

import {
  configure,
  defineModel,
  integer,
  list,
  model,
  physicalAsset,
  production,
} from "ai-sprite-asset-bench/author";
import { CELL, jitter, type Layer, LIGHTING, Solid } from "../solid";

/** Increments of 50 cm above a common 50 cm foundation; rows z = 0..1100, columns x = 0..1100. */
export const HEIGHT_MAP = [
  "001122221100",
  "011233332210",
  "112344443210",
  "123455443210",
  "123455543210",
  "123444543210",
  "112334443210",
  "112233332210",
  "011223322110",
  "001122211100",
  "000111110000",
  "000011100000",
] as const;

export const COLUMN = 100;
export const EXTENT = 1200;

/** Column height in cm; 0 outside the map (the sides there are exposed to the ground). */
export const heightOf = (col: number, row: number): number => {
  const digit = HEIGHT_MAP[row]?.[col];
  return digit === undefined ? 0 : 50 * (Number(digit) + 1);
};

/** The approach: world [x, z] points from the front edge up onto the summit plateau. */
export const ROUTE: readonly (readonly [number, number])[] = [
  [150, 1200],
  [150, 950],
  [250, 950],
  [250, 650],
  [350, 650],
  [350, 450],
  [440, 420],
];

/** Stones at exposed feet: front face (x offset) or left face (z offset) of one column. */
export const STONES: readonly {
  readonly col: number;
  readonly row: number;
  readonly side: "front" | "left";
  readonly at: number;
  readonly width: number;
  readonly height: number;
}[] = [
  { col: 2, row: 9, side: "front", at: 50, width: 30, height: 20 },
  { col: 5, row: 9, side: "front", at: 10, width: 20, height: 10 },
  { col: 7, row: 8, side: "front", at: 60, width: 20, height: 20 },
  { col: 8, row: 8, side: "front", at: 20, width: 20, height: 10 },
  { col: 7, row: 10, side: "front", at: 40, width: 30, height: 10 },
  { col: 1, row: 3, side: "left", at: 40, width: 20, height: 20 },
  { col: 2, row: 7, side: "left", at: 60, width: 20, height: 10 },
  { col: 4, row: 11, side: "left", at: 30, width: 30, height: 10 },
];

const MATERIAL = { soil: "#69513C", turf: "#607C40", stone: "#77776A" };

const fine = (seed: number, amplitude: number): Layer => ({
  seed,
  feature_cm: [10, 10],
  amplitude,
});

export const FINISHES: Readonly<Record<string, readonly Layer[]>> = {
  grass: [
    {
      seed: 73,
      feature_cm: [20, 30],
      palette: ["#526D38", "#607C40", "#69854A", "#58743D"],
    },
    fine(91, 7),
  ],
  worn: [
    {
      seed: 79,
      feature_cm: [20, 20],
      palette: ["#766B42", "#6F653B", "#7C7147", "#6B6B3D"],
    },
    fine(91, 7),
  ],
  soil: [
    {
      seed: 117,
      feature_cm: [20, 10],
      palette: ["#624B38", "#755A43", "#80634A", "#594638"],
    },
    fine(118, 8),
  ],
  turf_edge: [
    { seed: 119, feature_cm: [20, 10], palette: ["#465F31", "#4C6535"] },
    fine(91, 6),
  ],
  transition: [
    {
      seed: 131,
      feature_cm: [10, 10],
      palette: ["#4F5A33", "#624B38", "#69513C", "#594638"],
    },
    fine(118, 6),
  ],
  stone: [
    { seed: 137, feature_cm: [20, 10], palette: ["#77776A", "#888779"] },
    fine(138, 6),
  ],
};

/**
 * One column from its own origin (x, z in 0..100). `bottoms_cm` are the heights [front, back,
 * left, right] below which a side is covered by the neighbor and left unfinished; `worn` marks
 * worn 10 cm cells of the top (ten rows, back to front); `stones` are [side (0 front, 1 left),
 * offset, width, height] quadruples standing on the exposed foot of that side.
 */
export const column = defineModel(
  {
    height_cm: integer({ required: true, min: 50, max: 300 }),
    bottoms_cm: list<number>({ required: true }),
    phase_cm: list<number>({ required: true }),
    worn: list<string>({ default: [] }),
    stones: list<number>({ default: [] }),
  },
  (p) => {
    const [front, back, left, right] = p.bottoms_cm as number[] as [
      number,
      number,
      number,
      number,
    ];
    const n = COLUMN / CELL;
    const top = p.height_cm / CELL - 1;
    const solid = new Solid();
    solid.fill([0, 0, 0], [COLUMN, p.height_cm - CELL, COLUMN], MATERIAL.soil);
    solid.fill(
      [0, p.height_cm - CELL, 0],
      [COLUMN, p.height_cm, COLUMN],
      MATERIAL.turf,
    );
    const stones = p.stones as number[];
    for (let i = 0; i < stones.length; i += 4) {
      const [side, at, width, height] = stones.slice(i, i + 4) as [
        number,
        number,
        number,
        number,
      ];
      if (side === 0)
        solid.fill(
          [at, front, COLUMN],
          [at + width, front + height, COLUMN + CELL],
          MATERIAL.stone,
        );
      else
        solid.fill(
          [-CELL, left, at],
          [0, left + height, at + width],
          MATERIAL.stone,
        );
    }
    const bottom = { front, back, left, right };
    const [wx, wz] = p.phase_cm as number[] as [number, number];
    const { regions, effects } = solid.surfaces(
      [wx, 0, wz],
      EXTENT,
      FINISHES,
      (facing, [x, y, z]) => {
        if (x < 0 || z >= n) return "stone";
        if (facing === "top")
          return (p.worn as string[])[z]?.[x] === "#" ? "worn" : "grass";
        if ((y + 1) * CELL <= bottom[facing]) return null;
        if (y === top) return "turf_edge";
        return y === top - 1 ? "transition" : "soil";
      },
    );
    return { regions, pieces: solid.pieces("m"), effects };
  },
);

/** Distance (cm) from a point to the route polyline. */
export const routeDistance = (x: number, z: number): number =>
  Math.min(
    ...ROUTE.slice(1).map((b, i) => {
      const a = ROUTE[i] as readonly [number, number];
      const d = [b[0] - a[0], b[1] - a[1]] as const;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((x - a[0]) * d[0] + (z - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2),
        ),
      );
      return Math.hypot(x - a[0] - t * d[0], z - a[1] - t * d[1]);
    }),
  );

/** The worn cells of one column, with slightly ragged edges. */
function wornMask(col: number, row: number): string[] {
  const rows = Array.from({ length: COLUMN / CELL }, (_, k) =>
    Array.from({ length: COLUMN / CELL }, (_, i) => {
      const x = col * COLUMN + i * CELL + CELL / 2;
      const z = row * COLUMN + k * CELL + CELL / 2;
      const reach = 30 + 18 * (jitter(x, z, 5) - 0.5);
      return routeDistance(x, z) < reach ? "#" : ".";
    }).join(""),
  );
  return rows.some((r) => r.includes("#")) ? rows : [];
}

/** The configuration of one grid column of this scene. */
export function columnConfig(col: number, row: number) {
  return {
    height_cm: heightOf(col, row),
    bottoms_cm: [
      heightOf(col, row + 1),
      heightOf(col, row - 1),
      heightOf(col - 1, row),
      heightOf(col + 1, row),
    ],
    phase_cm: [col * COLUMN, row * COLUMN],
    worn: wornMask(col, row),
    stones: STONES.filter((s) => s.col === col && s.row === row).flatMap(
      (s) => [s.side === "front" ? 0 : 1, s.at, s.width, s.height],
    ),
  };
}

export const GRID = HEIGHT_MAP.flatMap((line, row) =>
  [...line].map((_, col) => ({
    col,
    row,
    key: `c${col}_r${row}`,
    positionCm: [col * COLUMN, 0, row * COLUMN] as [number, number, number],
  })),
);

/** The whole meadow, as one render group or with one independent group per column. */
function meadow(independent: boolean) {
  return model({
    key: `m0025_meadow${independent ? "_columns" : ""}`,
    partitions: independent
      ? GRID.map((c, priority) => ({ name: c.key, priority }))
      : [{ name: "meadow", priority: 0 }],
    partition: independent ? (GRID[0]?.key ?? "meadow") : "meadow",
    children: GRID.map((c) => ({
      key: c.key,
      use: configure(column, columnConfig(c.col, c.row)),
      positionCm: c.positionCm,
      ...(independent ? { partition: c.key } : {}),
    })),
  });
}

export const meadow_combined = physicalAsset({
  key: "meadow_combined",
  model: meadow(false),
});
export const meadow_columns = physicalAsset({
  key: "meadow_columns",
  model: meadow(true),
});

/**
 * Representative columns, each alone at its own origin. `finished` variants are free-standing
 * reusables with every side detailed down to the ground; `placed` variants are exactly the scene's
 * configuration of one column, whose covered sides stay unfinished.
 */
export const VARIANTS = {
  column_low: { at: [0, 0], kind: "finished" },
  column_mid: { at: [5, 9], kind: "finished" },
  column_high: { at: [5, 4], kind: "finished" },
  column_corner: { at: [0, 0], kind: "placed" },
  column_path: { at: [2, 7], kind: "placed" },
  column_stones: { at: [2, 9], kind: "placed" },
} as const;
const alone = (name: keyof typeof VARIANTS) => {
  const {
    at: [col, row],
    kind,
  } = VARIANTS[name];
  const config = columnConfig(col, row);
  return physicalAsset({
    key: name,
    model: model({
      key: `m0025_${name}`,
      children: [
        {
          key: "column",
          use: configure(
            column,
            kind === "placed"
              ? config
              : { ...config, bottoms_cm: [0, 0, 0, 0], stones: [] },
          ),
        },
      ],
    }),
  });
};
export const column_low = alone("column_low");
export const column_mid = alone("column_mid");
export const column_high = alone("column_high");
export const column_corner = alone("column_corner");
export const column_path = alone("column_path");
export const column_stones = alone("column_stones");

export const oblique = production({
  key: "oblique",
  elevation: 35,
  views: [{ name: "oblique", azimuth: 315 }],
  pixelsPerUnit: 64,
  ...LIGHTING,
});
export const top = production({
  key: "top",
  elevation: 90,
  views: [{ name: "top", azimuth: 0 }],
  pixelsPerUnit: 64,
  ...LIGHTING,
});
export const detail = production({
  key: "detail",
  elevation: 35,
  views: [{ name: "detail", azimuth: 315 }],
  pixelsPerUnit: 128,
  ...LIGHTING,
});
