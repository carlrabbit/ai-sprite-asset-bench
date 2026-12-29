// Disposable test scenes of M0028-A2. Every scene is a list of parts; each part is produced on its
// own for the composite, and the same parts are produced as one model for the reference. Colours are
// flat and distinct per part, so a composite pixel names the surface that won.

export type Vec = readonly [number, number, number];

export interface Box {
  readonly minCm: Vec;
  readonly sizeCm: Vec;
}

export interface Part {
  readonly boxes: readonly Box[];
  /** Origin in metres. */
  readonly at: Vec;
  /** A free object: may stand anywhere. Everything else is connected terrain on the 1 m grid. */
  readonly free?: boolean;
}

export const COLOURS = [
  "#C0504D",
  "#4F81BD",
  "#9BBB59",
  "#8064A2",
  "#4BACC6",
  "#F79646",
  "#C9B48C",
  "#77933C",
  "#B65C9E",
  "#5A7D7C",
  "#D4A017",
  "#6D6AA8",
  "#A0522D",
  "#3C8D5A",
  "#E0E0E0",
  "#303030",
  "#FF6F91",
  "#2F4B7C",
] as const;

const box = (minCm: Vec, sizeCm: Vec): Box => ({ minCm, sizeCm });
/** A square slab of `size` cm whose top is y = 0 of its origin. */
const slab = (size: number, thick = 50): Box[] => [
  box([-size / 2, -thick, -size / 2], [size, thick, size]),
];
const tiles = (thick: number): Part[] =>
  [-2, 0, 2].flatMap((x) =>
    [-2, 0, 2].map((z): Part => ({ boxes: slab(200, thick), at: [x, 0, z] })),
  );

/** 2 m tiles and 4 m patches, the latter centred one metre off the tile centres. */
const GROUND: readonly Part[] = [
  ...[-3, -1, 1, 3].flatMap((x) =>
    [-1, 1].map((z): Part => ({ boxes: slab(200), at: [x, 0, z] })),
  ),
  { boxes: slab(400), at: [-2, 0, -4] },
  { boxes: slab(400), at: [2, 0, -4] },
];

/** A 40 cm hole inside one tile and a 10 cm slot along one join: both must stay open. */
const OPEN: readonly Part[] = [
  {
    boxes: [
      box([-100, -5, -100], [200, 5, 80]),
      box([-100, -5, 20], [200, 5, 80]),
      box([-100, -5, -20], [80, 5, 40]),
      box([20, -5, -20], [80, 5, 40]),
    ],
    at: [-1, 0, -1],
  },
  { boxes: [box([-100, -5, -100], [190, 5, 200])], at: [1, 0, -1] },
  { boxes: slab(200, 5), at: [3, 0, -1] },
  { boxes: slab(200, 5), at: [-1, 0, 1] },
  { boxes: slab(200, 5), at: [1, 0, 1] },
  { boxes: slab(200, 5), at: [3, 0, 1] },
];

/** Surfaces that meet across different origin heights: 10 cm, 50 cm and 1 m. */
const RAISED: readonly Part[] = [
  { boxes: slab(200), at: [-3, 0, 0] },
  { boxes: slab(200), at: [-1, 0, 0] },
  // A 1 m block standing on the datum, and tiles authored with their origin at its top.
  { boxes: [box([-100, -50, -100], [200, 150, 200])], at: [1, 0, 0] },
  { boxes: slab(200), at: [3, 1, 0] },
  { boxes: slab(200), at: [1, 1, -2] },
  { boxes: slab(200), at: [3, 1, -2] },
  // 50 cm and 10 cm steps, each continued by a part at the matching origin height.
  { boxes: [box([-100, -50, -100], [200, 100, 200])], at: [-3, 0, -2] },
  { boxes: slab(200), at: [-1, 0.5, -2] },
  { boxes: [box([-100, -50, -100], [200, 60, 200])], at: [-3, 0, 2] },
  { boxes: slab(200), at: [-1, 0.1, 2] },
];

const post = (at: Vec): Part => ({
  boxes: [box([-5, 0, -5], [10, 200, 10])],
  at,
  free: true,
});
const cube = (at: Vec): Part => ({
  boxes: [box([-30, 0, -30], [60, 60, 60])],
  at,
  free: true,
});
const plank = (at: Vec): Part => ({
  boxes: [box([-75, 0, -10], [150, 10, 20])],
  at,
  free: true,
});

/** Objects across the joins of the ground scene, on and off the grid. */
const OBJECTS: readonly Part[] = [
  ...GROUND,
  post([0, 0, 0]),
  cube([2, 0, 0]),
  post([-2.03, 0, 0.13]),
  cube([0.37, 0, -1.81]),
  plank([1.96, 0, 1.48]),
  plank([-2.37, 0, -0.04]),
  post([2.71, 0, -2.29]),
  cube([-3.91, 0, 1.07]),
];

export const SCENES: Readonly<Record<string, readonly Part[]>> = {
  ground: GROUND,
  thin: tiles(2),
  open: OPEN,
  raised: RAISED,
  objects: OBJECTS,
};
