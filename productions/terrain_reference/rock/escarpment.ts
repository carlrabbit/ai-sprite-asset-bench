// Weathered escarpment and stone ascent (M0025 A1, design seed
// docs/milestones/seeds/M0025-A1-rock-terrain.md): a mossy layered cliff of two modules, a
// descending return, a stone stair with rough shoulders, a low terrace, a boulder ledge and a
// ground apron, about 900 x 800 x 300 cm. +Y up, +Z front, camera from front left.
//
// Each family is authored here: the cliff takes its strip profile, buttresses and shelves; the
// stair its rise, run and shoulder rocks. Module boundaries meet because the composition states
// the same profile on both sides of a seam and derives the terrace from the cliff front: nothing
// is stitched at run time. All lengths are cm on a 10 cm lattice.

import {
  type ChildInput,
  configure,
  defineModel,
  integer,
  list,
  model,
  physicalAsset,
  production,
  type RegionInput,
} from "ai-sprite-asset-bench/author";
import {
  CELL,
  type Cell,
  type Facing,
  jitter,
  type Layer,
  LIGHTING,
  Solid,
} from "../solid";

/** Far edge of the scene's top-face pattern: V = REF - world z. */
const REF = 800;

export const MATERIAL = {
  rock: "#656760",
  turf: "#627C37",
  tread: "#929386",
  earth: "#5E5B45",
} as const;

// ---- appearance --------------------------------------------------------------------------------

const fine = (seed: number, amplitude = 8): Layer => ({
  seed,
  feature_cm: [10, 10],
  amplitude,
});
/** 20 x 40 cm broken colour with a restrained 10 cm additive grain. */
const stone = (seed: number, palette: readonly string[]): Layer[] => [
  { seed, feature_cm: [40, 20], palette },
  fine(182),
];

export const FINISHES: Readonly<Record<string, readonly Layer[]>> = {
  rock: stone(181, ["#656760", "#6D7066", "#60635C", "#656760"]),
  mid: stone(183, ["#73766B", "#6E7167", "#797B70"]),
  dark: stone(185, ["#50534E", "#565953", "#4B4E49"]),
  ledge: stone(187, ["#8A8B7D", "#828477", "#909183"]),
  moss: [
    {
      seed: 201,
      feature_cm: [30, 20],
      palette: ["#627C37", "#789444", "#4E662E", "#627C37"],
    },
    fine(202, 6),
  ],
  turf: [
    {
      seed: 205,
      feature_cm: [40, 30],
      palette: ["#627C37", "#698339", "#5A7233", "#627C37"],
    },
    fine(202, 7),
  ],
  seep: [
    { seed: 209, feature_cm: [20, 20], palette: ["#4E662E", "#56702F"] },
    fine(202, 6),
  ],
  turf_edge: [
    { seed: 207, feature_cm: [20, 10], palette: ["#4E662E", "#56702F"] },
    fine(202, 5),
  ],
  tread: stone(191, ["#929386", "#8B8C80", "#95968A"]),
  worn: stone(193, ["#A09F91", "#999989", "#A4A395"]),
  riser: stone(195, ["#64665F", "#5C5F58", "#696B63"]),
  earth: [
    {
      seed: 197,
      feature_cm: [40, 30],
      palette: ["#5E5B45", "#565A3C", "#66614A", "#5A5741"],
    },
    fine(198, 6),
  ],
};

/** Irregular authored moss: [centre a, centre b, radius a, radius b] in world cm. */
export const MOSS_TOPS: readonly (readonly number[])[] = [
  // terrace and boulder
  [40, 420, 70, 60],
  [210, 560, 60, 40],
  [130, 350, 50, 30],
  [60, 700, 60, 50],
  // shoulders, under the cliff and on ledges
  [365, 340, 30, 80],
  [540, 470, 30, 60],
  [370, 680, 30, 40],
  [120, 300, 90, 30],
  [320, 300, 50, 30],
  [680, 300, 80, 40],
  // ground
  [300, 620, 50, 90],
  [580, 340, 90, 50],
  [760, 380, 120, 60],
];
export const MOSS_FACES: readonly (readonly number[])[] = [
  // ledge-line streaks, each with a drip toward one end, and wet feet
  [110, 172, 65, 12],
  [72, 152, 14, 24],
  [334, 84, 18, 38],
  [352, 58, 26, 14],
  [562, 172, 44, 12],
  [590, 150, 12, 26],
  [652, 54, 60, 16],
  [800, 16, 55, 16],
];
/** Rock outcrops in the plateau turf, same form as the moss patches. */
export const BARE_TOPS: readonly (readonly number[])[] = [
  [90, 220, 70, 40],
  [250, 90, 50, 70],
  [330, 230, 90, 45],
  [470, 250, 45, 50],
  [580, 110, 40, 90],
  [650, 260, 60, 40],
];
/** Whether the cell centre lies in one of the patches, with a ragged 10 cm edge. */
const mossy = (
  patches: number[],
  a: number,
  b: number,
  ragged = 0.9,
): boolean => {
  for (let i = 0; i + 3 < patches.length; i += 4) {
    const [ca, cb, ra, rb] = patches.slice(i, i + 4) as [
      number,
      number,
      number,
      number,
    ];
    const d = ((a - ca) / ra) ** 2 + ((b - cb) / rb) ** 2;
    if (d < 1 + ragged * (jitter(a, b, 11) - 0.5)) return true;
  }
  return false;
};

/** Geological banding by world elevation, stepping by a cell every 80 cm along the face. */
const stratum = (along: number, y: number): "rock" | "mid" | "dark" => {
  const shift = Math.floor(jitter(Math.floor(along / 80), 3) * 3) - 1;
  const row = (Math.floor(y / CELL) + shift + 6) % 6;
  return row === 5 ? "dark" : row === 2 || row === 3 ? "mid" : "rock";
};

interface Appearance {
  readonly world: Cell;
  readonly tops: number[];
  readonly faces: number[];
  /** Where bare rock shows through turf. */
  readonly bare: number[];
}

/** The finish of one exposed rock or turf cell face, from its world position. */
function rockFinish(
  look: Appearance,
  facing: Facing,
  [x, y, z]: Cell,
  turf: boolean,
): string {
  const wx = look.world[0] + x * CELL + CELL / 2;
  const wy = look.world[1] + y * CELL + CELL / 2;
  const wz = look.world[2] + z * CELL + CELL / 2;
  if (facing === "top") {
    if (turf) return mossy(look.bare, wx, wz) ? "ledge" : "turf";
    return mossy(look.tops, wx, wz) ? "moss" : "ledge";
  }
  if (turf) return "turf_edge";
  const along = facing === "front" || facing === "back" ? wx : wz;
  if (facing === "front" && mossy(look.faces, wx, wy, 1.6)) return "seep";
  return stratum(along, wy);
}

const surfaced = (
  solid: Solid,
  look: Appearance,
  finish: (facing: Facing, cell: Cell) => string | null,
) => solid.surfaces(look.world, REF, FINISHES, finish);

const frame = (
  id: string,
  positionCm: readonly [number, number, number],
): RegionInput => ({
  id,
  kind: "frame",
  role: "attachment_frame",
  positionCm,
});

const appearanceParams = {
  phase_cm: list<number>({ required: true }),
  moss_tops: list<number>({ default: [] }),
  moss_faces: list<number>({ default: [] }),
  bare_tops: list<number>({ default: [] }),
};
const lookOf = (p: {
  phase_cm?: unknown;
  moss_tops?: unknown;
  moss_faces?: unknown;
  bare_tops?: unknown;
}): Appearance => {
  const [x, z] = p.phase_cm as [number, number];
  return {
    world: [x, 0, z],
    tops: p.moss_tops as number[],
    faces: p.moss_faces as number[],
    bare: p.bare_tops as number[],
  };
};

// ---- cliff -------------------------------------------------------------------------------------

/** Height of one profile band; strips are 20 cm wide. */
export const BAND = 60;
export const STRIP = 20;

/**
 * A cliff segment from its rear left foot (x 0..width, z 0 to the front profile). Per 20 cm strip:
 * `front_cm` holds the front boundary of the four 60 cm height bands, `top_cm` the strip height.
 * `buttresses` are [x0, x1, y0, y1, front] projections, `shelves` [x0, x1, z0, z1, height] rocks
 * standing on the plateau, `cuts` [x0, x1, y0, y1, z0, z1] clefts broken out of an open end. Frames: `start` and `end` at y 240, z 0; `base` at the nominal front
 * foot; `landing` (when `landing_cm` >= 0) at the nominal front top.
 */
export const cliff = defineModel(
  {
    width_cm: integer({ required: true, min: STRIP }),
    front_cm: list<number>({ required: true }),
    top_cm: list<number>({ required: true }),
    buttresses: list<number>({ default: [] }),
    shelves: list<number>({ default: [] }),
    cuts: list<number>({ default: [] }),
    landing_cm: integer({ default: -1 }),
    ...appearanceParams,
  },
  (p) => {
    const front = p.front_cm as number[];
    const tops = p.top_cm as number[];
    const solid = new Solid();
    tops.forEach((height, s) => {
      for (let y = 0; y < height; y += CELL)
        solid.fill(
          [s * STRIP, y, 0],
          [(s + 1) * STRIP, y + CELL, front[s * 4 + Math.floor(y / BAND)] ?? 0],
          y === height - CELL && height === 240 ? MATERIAL.turf : MATERIAL.rock,
        );
    });
    const boxes = (flat: number[]) =>
      Array.from({ length: flat.length / 5 }, (_, i) =>
        flat.slice(i * 5, i * 5 + 5),
      ) as [number, number, number, number, number][];
    for (const [x0, x1, y0, y1, z1] of boxes(p.buttresses as number[]))
      for (let x = x0 / CELL; x < x1 / CELL; x++)
        for (let y = y0 / CELL; y < y1 / CELL; y++)
          for (let z = 0; z < z1 / CELL; z++)
            if (!solid.has(x, y, z)) solid.set(x, y, z, MATERIAL.rock);
    for (const [x0, x1, z0, z1, h] of boxes(p.shelves as number[]))
      solid.fill([x0, 240, z0], [x1, 240 + h, z1], MATERIAL.rock);
    const cuts = p.cuts as number[];
    for (let i = 0; i < cuts.length; i += 6) {
      const [x0, x1, y0, y1, z0, z1] = cuts.slice(i, i + 6) as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      for (let x = x0 / CELL; x < x1 / CELL; x++)
        for (let y = y0 / CELL; y < y1 / CELL; y++)
          for (let z = z0 / CELL; z < z1 / CELL; z++) solid.remove(x, y, z);
    }
    const look = lookOf(p);
    const turfed = new Set<string>();
    tops.forEach((height, s) => {
      if (height !== 240) return;
      for (let x = 0; x < STRIP / CELL; x++)
        turfed.add(`${(s * STRIP) / CELL + x},${height / CELL - 1}`);
    });
    const { regions, effects } = surfaced(solid, look, (facing, cell) =>
      rockFinish(look, facing, cell, turfed.has(`${cell[0]},${cell[1]}`)),
    );
    return {
      regions: [
        frame("start", [0, 240, 0]),
        frame("end", [p.width_cm, 240, 0]),
        frame("base", [0, 0, 300]),
        ...(p.landing_cm >= 0
          ? [frame("landing", [p.landing_cm, 240, 300])]
          : []),
        ...regions,
      ],
      pieces: solid.pieces("r"),
      effects,
    };
  },
);

// ---- stair -------------------------------------------------------------------------------------

export const STAIR = {
  rise: 20,
  run: 40,
  count: 12,
  width: 140,
  shoulder: 20,
} as const;
const STAIR_TOTAL = STAIR.width + 2 * STAIR.shoulder;

/**
 * A straight stair descending toward +Z from its top at local z 0. Step i (from the top) is a solid
 * column with a level tread; `left` and `right` give the extra height of the shoulder rock beside
 * each step; `flank` are [z0, z1, height, depth] rocks leaning against the left side. Frame `top`: the landing edge centre, at full height.
 */
export const stair = defineModel(
  {
    rise_cm: integer({ required: true, min: CELL }),
    run_cm: integer({ required: true, min: CELL }),
    width_cm: integer({ required: true, min: CELL }),
    shoulder_cm: integer({ required: true, min: CELL }),
    left: list<number>({ required: true }),
    right: list<number>({ required: true }),
    flank: list<number>({ default: [] }),
    ...appearanceParams,
  },
  (p) => {
    const count = (p.left as number[]).length;
    const total = p.width_cm + 2 * p.shoulder_cm;
    const height = count * p.rise_cm;
    const solid = new Solid();
    for (let i = 0; i < count; i++) {
      const top = height - i * p.rise_cm;
      const z0 = i * p.run_cm;
      solid.fill(
        [p.shoulder_cm, 0, z0],
        [p.shoulder_cm + p.width_cm, top, z0 + p.run_cm],
        MATERIAL.tread,
      );
      const sides = [
        [0, (p.left as number[])[i] ?? 0, 0],
        [
          p.shoulder_cm + p.width_cm,
          (p.right as number[])[i] ?? 0,
          total - CELL,
        ],
      ] as const;
      for (const [x, extra, outer] of sides) {
        solid.fill(
          [x, 0, z0],
          [x + p.shoulder_cm, top, z0 + p.run_cm],
          MATERIAL.rock,
        );
        // a rock on the shoulder, set back from one end of the step
        const back = i % 2 === 0 ? 0 : CELL;
        solid.fill(
          [x, top, z0 + back],
          [x + p.shoulder_cm, top + extra, z0 + p.run_cm - CELL + back],
          MATERIAL.rock,
        );
        // chipped outer arris on every third rock
        if (i % 3 === 1)
          solid.remove(
            outer / CELL,
            (top + extra) / CELL - 1,
            (z0 + p.run_cm - CELL + back) / CELL - 1,
          );
      }
    }
    const flank = p.flank as number[];
    for (let i = 0; i < flank.length; i += 4) {
      const [z0, z1, h, depth] = flank.slice(i, i + 4) as [
        number,
        number,
        number,
        number,
      ];
      solid.fill([-depth, 0, z0], [0, h, z1], MATERIAL.rock);
    }
    const look = lookOf(p);
    const inner = [
      p.shoulder_cm / CELL,
      (p.shoulder_cm + p.width_cm) / CELL,
    ] as const;
    const { regions, effects } = surfaced(solid, look, (facing, cell) => {
      const [x] = cell;
      if (x < inner[0] || x >= inner[1])
        return rockFinish(look, facing, cell, false);
      if (facing === "top")
        return x >= inner[0] + 4 && x < inner[1] - 4 ? "worn" : "tread";
      return "riser";
    });
    return {
      regions: [frame("top", [total / 2, height, 0]), ...regions],
      pieces: solid.pieces("s"),
      effects,
    };
  },
);

// ---- terrace, boulder, ground ------------------------------------------------------------------

/** 10 cm levels of the terrace's rear joint. */
const LEVELS = 10;

/**
 * A low ledge in front of a cliff. Per 30 cm strip `top_cm`, `front_cm` and `break_cm` (from there
 * forward the slab lies 20 cm lower, never below 40 cm); `rear_cm` gives, per
 * 10 cm column, the rear boundary of each 10 cm level up to 100 cm, so that it meets the cliff face.
 * Local z 0 is the cliff's nominal front; negative z reaches into its recesses. Frame `rear`.
 */
export const terrace = defineModel(
  {
    top_cm: list<number>({ required: true }),
    front_cm: list<number>({ required: true }),
    rear_cm: list<number>({ required: true }),
    break_cm: list<number>({ required: true }),
    ...appearanceParams,
  },
  (p) => {
    const tops = p.top_cm as number[];
    const rear = p.rear_cm as number[];
    const solid = new Solid();
    tops.forEach((height, s) => {
      for (let c = 0; c < 3; c++) {
        const column = s * 3 + c;
        const front = (p.front_cm as number[])[s] ?? 0;
        const broken = (p.break_cm as number[])[s] ?? front;
        for (let y = 0; y < height; y += CELL)
          solid.fill(
            [column * CELL, y, rear[column * LEVELS + y / CELL] ?? 0],
            [
              (column + 1) * CELL,
              y + CELL,
              y < Math.max(40, height - 20) ? front : broken,
            ],
            MATERIAL.rock,
          );
      }
    });
    const look = lookOf(p);
    const { regions, effects } = surfaced(solid, look, (facing, cell) =>
      rockFinish(look, facing, cell, false),
    );
    return {
      regions: [frame("rear", [0, 0, 0]), ...regions],
      pieces: solid.pieces("t"),
      effects,
    };
  },
);

/** Boulder strata: per layer [y0, y1] and, per 10 cm row toward the front, the x extent. */
const BOULDER: readonly {
  readonly y: readonly [number, number];
  readonly first: number;
  readonly rows: readonly (readonly [number, number])[];
}[] = [
  {
    y: [0, 40],
    first: 0,
    // biome-ignore format: one row per 10 cm
    rows: [
      [40, 150], [30, 170], [20, 180], [10, 190], [10, 200], [0, 200],
      [0, 210], [0, 210], [10, 220], [10, 220], [20, 210], [20, 200],
      [30, 190], [30, 180], [40, 160], [60, 150], [70, 130],
    ],
  },
  {
    y: [40, 70],
    first: 2,
    // biome-ignore format: one row per 10 cm
    rows: [
      [40, 130], [30, 150], [20, 160], [20, 170], [10, 170], [20, 180],
      [20, 180], [30, 170], [30, 190], [40, 190], [40, 170], [50, 140],
    ],
  },
  {
    y: [70, 100],
    first: 3,
    // biome-ignore format: one row per 10 cm
    rows: [
      [50, 100], [40, 120], [30, 130], [30, 130], [40, 140], [50, 140],
      [60, 120],
    ],
  },
];

export const boulder = defineModel({ ...appearanceParams }, (p) => {
  const solid = new Solid();
  for (const layer of BOULDER)
    layer.rows.forEach(([x0, x1], i) => {
      const z = (layer.first + i) * CELL;
      solid.fill(
        [x0, layer.y[0], z],
        [x1, layer.y[1], z + CELL],
        MATERIAL.rock,
      );
    });
  const look = lookOf(p);
  const { regions, effects } = surfaced(solid, look, (facing, cell) =>
    rockFinish(look, facing, cell, false),
  );
  return { regions, pieces: solid.pieces("b"), effects };
});

/** A 10 cm apron below y 0 with its top at y 0, from its own rear left corner. */
export const ground = defineModel(
  {
    width_cm: integer({ required: true, min: CELL }),
    depth_cm: integer({ required: true, min: CELL }),
    ...appearanceParams,
  },
  (p) => {
    const solid = new Solid();
    solid.fill([0, -CELL, 0], [p.width_cm, 0, p.depth_cm], MATERIAL.earth);
    const look = lookOf(p);
    const { regions, effects } = surfaced(solid, look, (facing, [x, , z]) =>
      facing === "top" &&
      mossy(
        look.tops,
        look.world[0] + x * CELL + CELL / 2,
        look.world[2] + z * CELL + CELL / 2,
      )
        ? "moss"
        : "earth",
    );
    return { regions, pieces: solid.pieces("g"), effects };
  },
);

// ---- the scene ---------------------------------------------------------------------------------

/** Front boundary of the four height bands of an undisturbed strip. */
const NOMINAL = [300, 280, 290, 260] as const;
/** The profile both neighbours state at a seam. */
const SEAM = [300, 280, 290, 300] as const;
/** The cliff stays at its nominal front behind the stair: nothing enters the stair's volume. */
const LANDING = [300, 300, 300, 300] as const;

/** World x of each module's left edge and the authored strip offsets. */
export const CLIFFS = {
  cliff_a: {
    x: 0,
    offsets: [0, -20, -10, 10, 20, 0, -10, 10, -20, 0, 10, -10, 0],
    tops: Array<number>(13).fill(240),
  },
  cliff_b: {
    x: 260,
    offsets: [
      0, 10, -20, -10, 20, 10, 0, -20, -10, 0, 10, 20, -10, 0, -10, 10, 0,
    ],
    tops: Array<number>(17).fill(240),
  },
  cliff_return: {
    x: 600,
    offsets: [0, 0, -10, 20, 10, -20, 0, 10, -10, 20, 0, -20, 10, 0, -10],
    tops: [240, 200, 160, 120, 80].flatMap((h) => [h, h, h]),
  },
} as const;
export type CliffName = keyof typeof CLIFFS;

const SEAMS = [260, 600];
const inStair = (x: number) => x + STRIP > 360 && x < 360 + STAIR_TOTAL;
const atSeam = (x: number) => SEAMS.some((s) => x === s || x + STRIP === s);

/** Share of the strip offset per band: one direction per strip, so strips read as rock columns. */
const BAND_SHARE = [1, 0.5, 1, 0.5] as const;

/** Band fronts of the strip at world x: nominal, plus a share of its offset. */
function profile(x: number, offset: number): readonly number[] {
  if (atSeam(x)) return SEAM;
  if (inStair(x)) return LANDING;
  // half the offset beside a seam or the stair
  const taper =
    atSeam(x - STRIP) ||
    atSeam(x + STRIP) ||
    inStair(x - STRIP) ||
    inStair(x + STRIP)
      ? 0.5
      : 1;
  return NOMINAL.map(
    (z, band) =>
      z + Math.round((offset * taper * (BAND_SHARE[band] ?? 0)) / CELL) * CELL,
  );
}

/** Ledges and buttresses in world coordinates: [x0, x1, y0, y1, front]. */
export const BUTTRESSES: readonly (readonly number[])[] = [
  [40, 100, 0, 100, 330],
  [150, 200, 40, 140, 320],
  [300, 350, 100, 180, 320],
  [620, 690, 0, 80, 330],
  [740, 780, 40, 120, 310],
];
/** Raised rocks on the plateau in world coordinates: [x0, x1, z0, z1, height]. */
export const SHELVES: readonly (readonly number[])[] = [
  [40, 120, 40, 110, 20],
  [130, 180, 60, 100, 10],
  [430, 520, 30, 90, 20],
  [500, 550, 90, 130, 10],
];

/** Clefts in the open left end of the escarpment, in cliff_a's own coordinates. */
export const END_CUTS = [
  [0, 20, 0, 60, 40, 110],
  [0, 10, 60, 120, 160, 250],
  [0, 20, 130, 180, 90, 130],
  [0, 10, 180, 230, 190, 280],
  [0, 10, 120, 230, 20, 50],
].flat();

const within = (name: CliffName, x: number) =>
  x >= CLIFFS[name].x &&
  x < CLIFFS[name].x + CLIFFS[name].offsets.length * STRIP;
const local = (name: CliffName, all: readonly (readonly number[])[]) =>
  all
    .filter(([x0]) => within(name, x0 as number))
    .flatMap(([x0, x1, ...rest]) => [
      (x0 as number) - CLIFFS[name].x,
      (x1 as number) - CLIFFS[name].x,
      ...rest,
    ]);

const MOSS = {
  moss_tops: MOSS_TOPS.flat(),
  moss_faces: MOSS_FACES.flat(),
  bare_tops: BARE_TOPS.flat(),
};

export function cliffConfig(name: CliffName) {
  const c = CLIFFS[name];
  return {
    width_cm: c.offsets.length * STRIP,
    front_cm: c.offsets.flatMap((o, s) => [...profile(c.x + s * STRIP, o)]),
    top_cm: [...c.tops],
    buttresses: local(name, BUTTRESSES),
    shelves: local(name, SHELVES),
    cuts: name === "cliff_a" ? END_CUTS : [],
    landing_cm: name === "cliff_b" ? 450 - c.x : -1,
    phase_cm: [c.x, 0],
    ...MOSS,
  };
}

/** The cliff's front face at world x and height y (strips plus buttresses). */
export function cliffFront(x: number, y: number): number {
  const name: CliffName =
    x < 260 ? "cliff_a" : x < 600 ? "cliff_b" : "cliff_return";
  const s = Math.floor((x - CLIFFS[name].x) / STRIP);
  const base =
    profile(CLIFFS[name].x + s * STRIP, CLIFFS[name].offsets[s] ?? 0)[
      Math.floor(y / BAND)
    ] ?? 0;
  return Math.max(
    base,
    ...BUTTRESSES.filter(
      ([x0, x1, y0, y1]) =>
        x >= (x0 as number) &&
        x < (x1 as number) &&
        y >= (y0 as number) &&
        y < (y1 as number),
    ).map((b) => b[4] as number),
  );
}

export const TERRACE = {
  tops: [60, 80, 80, 100, 80, 80, 60, 80, 60, 40],
  // level under the boulder (x < 220), then drawing back
  fronts: [300, 300, 300, 300, 300, 300, 300, 300, 280, 260],
  breaks: [150, 190, 110, 170, 220, 130, 200, 90, 160, 140],
};

export function terraceConfig() {
  const rear = Array.from(
    { length: TERRACE.tops.length * 3 * LEVELS },
    (_, i) =>
      cliffFront(Math.floor(i / LEVELS) * CELL, (i % LEVELS) * CELL) - 300,
  );
  return {
    top_cm: TERRACE.tops,
    front_cm: TERRACE.fronts,
    rear_cm: rear,
    break_cm: TERRACE.breaks,
    phase_cm: [0, 300],
    ...MOSS,
  };
}

export const SHOULDERS = {
  left: [20, 10, 30, 20, 10, 20, 30, 10, 20, 10, 30, 20],
  right: [10, 30, 10, 20, 30, 10, 20, 20, 10, 30, 10, 20],
};
/** Rocks at the foot of the open (left) flank, clear of the walking width. */
export const FLANK = [
  [20, 130, 90, 20],
  [130, 260, 60, 30],
  [260, 300, 90, 10],
  [320, 400, 40, 20],
].flat();
const stairConfig = () => ({
  rise_cm: STAIR.rise,
  run_cm: STAIR.run,
  width_cm: STAIR.width,
  shoulder_cm: STAIR.shoulder,
  ...SHOULDERS,
  flank: FLANK,
  phase_cm: [360, 300],
  ...MOSS,
});
const boulderConfig = () => ({ phase_cm: [0, 600], ...MOSS });
export const GROUND = { x: 0, z: 240, width: 900, depth: 560 } as const;
const groundConfig = () => ({
  width_cm: GROUND.width,
  depth_cm: GROUND.depth,
  phase_cm: [GROUND.x, GROUND.z],
  ...MOSS,
});

export const MODULES = [
  "cliff_a",
  "cliff_b",
  "cliff_return",
  "stair",
  "terrace",
  "boulder",
  "ground",
] as const;
export type ModuleName = (typeof MODULES)[number];

const uses = {
  cliff_a: () => configure(cliff, cliffConfig("cliff_a")),
  cliff_b: () => configure(cliff, cliffConfig("cliff_b")),
  cliff_return: () => configure(cliff, cliffConfig("cliff_return")),
  stair: () => configure(stair, stairConfig()),
  terrace: () => configure(terrace, terraceConfig()),
  boulder: () => configure(boulder, boulderConfig()),
  ground: () => configure(ground, groundConfig()),
};

/** Cliffs chain by their frames, stair and terrace hang from them; the rest is placed. */
function children(): Record<ModuleName, ChildInput> {
  const child = (key: ModuleName, at: Partial<ChildInput>): ChildInput =>
    ({ key, use: uses[key](), ...at }) as ChildInput;
  return {
    cliff_a: child("cliff_a", {}),
    cliff_b: child("cliff_b", {
      attach: { frame: "start", to: "cliff_a:end" },
    }),
    cliff_return: child("cliff_return", {
      attach: { frame: "start", to: "cliff_b:end" },
    }),
    stair: child("stair", {
      attach: { frame: "top", to: "cliff_b:landing" },
    }),
    terrace: child("terrace", {
      attach: { frame: "rear", to: "cliff_a:base" },
    }),
    boulder: child("boulder", { positionCm: [0, 0, 600] }),
    ground: child("ground", { positionCm: [GROUND.x, 0, GROUND.z] }),
  };
}

function escarpment(independent: boolean) {
  const all = children();
  return model({
    key: `m0025_escarpment${independent ? "_modules" : ""}`,
    partitions: independent
      ? MODULES.map((name, priority) => ({ name, priority }))
      : [{ name: "escarpment", priority: 0 }],
    partition: independent ? "cliff_a" : "escarpment",
    children: MODULES.map((name) => ({
      ...all[name],
      ...(independent ? { partition: name } : {}),
    })),
  });
}

export const escarpment_combined = physicalAsset({
  key: "escarpment_combined",
  model: escarpment(false),
});
export const escarpment_modules = physicalAsset({
  key: "escarpment_modules",
  model: escarpment(true),
});

/** Each module alone at its own origin: the reusable sprites. */
const alone = (name: ModuleName) =>
  physicalAsset({
    key: `${name}_alone`,
    model: model({
      key: `m0025_${name}_alone`,
      children: [{ key: name, use: uses[name]() }],
    }),
  });
export const cliff_a_alone = alone("cliff_a");
export const cliff_b_alone = alone("cliff_b");
export const cliff_return_alone = alone("cliff_return");
export const stair_alone = alone("stair");
export const terrace_alone = alone("terrace");
export const boulder_alone = alone("boulder");
export const ground_alone = alone("ground");

export const oblique = production({
  key: "oblique",
  elevation: 35,
  views: [{ name: "oblique", azimuth: 315 }],
  pixelsPerUnit: 64,
  ...LIGHTING,
});
export const front = production({
  key: "front",
  elevation: 0,
  views: [{ name: "front", azimuth: 0 }],
  pixelsPerUnit: 64,
  ...LIGHTING,
});
export const side = production({
  key: "side",
  elevation: 0,
  views: [{ name: "side", azimuth: 270 }],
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
