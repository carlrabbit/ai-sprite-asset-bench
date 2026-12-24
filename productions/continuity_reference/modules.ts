// Modular continuity references (M0025): walls, terrain slabs and paving patches that are authored
// and produced on their own and still show one continuous pattern.
//
// Two things are the author's: geometry that fits (attachment frames; nothing is stitched or
// adjusted automatically) and the pattern coordinate of each surface (`sample_offset_cm`). A module
// states only its own offset; it never looks at a neighbor. All lengths are centimeters.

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

type Cm = readonly [number, number, number];
type UV = readonly [number, number];

export const BRICK = {
  kind: "brick",
  brick_cm: [20, 10],
  mortar_cm: 2,
  colors: ["#A65B42", "#D8C7AD"],
} as const;
export const GRASS = {
  seed: 73,
  feature_cm: [9, 7],
  palette: ["#70834B", "#788B51", "#82935A", "#687C45"],
} as const;
export const PAVING = {
  kind: "checker",
  tile_cm: [7, 11],
  colors: ["#A39B8C", "#77736B"],
} as const;

const WALL_HEIGHT = 60;
const WALL_THICKNESS = 10;
const SLAB_THICKNESS = 10;
const SLAB_WIDTH = 60;
const PAVING_THICKNESS = 5;
/** Depth of the whole paving reference: pattern V counts from the far edge of this area. */
export const PAVING_DEPTH = 50;

const frameRegion = (
  id: string,
  positionCm: Cm,
  rotation?: Cm,
): RegionInput => ({
  id,
  kind: "frame",
  role: "attachment_frame",
  positionCm,
  ...(rotation ? { rotation } : {}),
});

/** The top face of a slab lying on y = 0 with its far edge at z = 0: U along +x, V along -z. */
const topRegion = (length: number, width: number): RegionInput => ({
  id: "top",
  kind: "planar_region",
  role: "exterior_surface",
  positionCm: [0, 0, width],
  frame: { up: "+y", front: "+z" },
  sizeCm: [length, width],
  stepCm: 1,
});

/**
 * A straight wall run along +x with its brick face toward +z. `start` and `end` are the front
 * corners, so attaching `start` to a neighbor's `end` (same heading) or `turn` (an inner corner,
 * the wall continuing toward +z) joins the visible front edges. `return_post` closes the
 * thickness-square that an inner corner otherwise leaves behind the two faces; it is never
 * patterned. `solid: false` keeps only the frames, so a module can be produced at its place in a
 * run without its neighbors.
 */
export const wallModule = defineModel(
  {
    length: integer({ required: true, min: 1 }),
    offset_cm: list<number>({ required: true }),
    return_post: integer({ default: 0, min: 0, max: 1 }),
    solid: integer({ default: 1, min: 0, max: 1 }),
  },
  (p) => ({
    regions: [
      frameRegion("start", [0, 0, WALL_THICKNESS]),
      frameRegion("end", [p.length, 0, WALL_THICKNESS]),
      frameRegion("turn", [p.length, 0, WALL_THICKNESS], [0, -90, 0]),
      ...(p.solid
        ? [
            {
              id: "front",
              kind: "planar_region",
              role: "exterior_surface",
              positionCm: [0, 0, WALL_THICKNESS],
              sizeCm: [p.length, WALL_HEIGHT],
              stepCm: 1,
            } as const,
          ]
        : []),
    ],
    pieces: p.solid
      ? [
          {
            key: "slab",
            sizeCm: [p.length, WALL_HEIGHT, WALL_THICKNESS] as const,
            material: BRICK.colors[1],
          },
          ...(p.return_post
            ? [
                {
                  key: "post",
                  minCm: [-WALL_THICKNESS, 0, 0] as const,
                  sizeCm: [
                    WALL_THICKNESS,
                    WALL_HEIGHT,
                    WALL_THICKNESS,
                  ] as const,
                  material: BRICK.colors[1],
                },
              ]
            : []),
        ]
      : [],
    effects: p.solid
      ? [
          {
            region: "front",
            use: "detailing.pattern",
            parameters: { ...BRICK, sample_offset_cm: p.offset_cm },
          },
        ]
      : [],
  }),
);

/** A rigid terrain slab with its top on y = 0; `rise` is the next slab's frame at its far end. */
export const terrainSlab = defineModel(
  {
    length: integer({ required: true, min: 1 }),
    offset_cm: list<number>({ required: true }),
    solid: integer({ default: 1, min: 0, max: 1 }),
  },
  (p) => ({
    regions: [
      frameRegion("start", [0, 0, 0]),
      frameRegion("rise", [p.length, 0, 0], [0, 0, 30]),
      ...(p.solid ? [topRegion(p.length, SLAB_WIDTH)] : []),
    ],
    pieces: p.solid
      ? [
          {
            key: "slab",
            minCm: [0, -SLAB_THICKNESS, 0] as const,
            sizeCm: [p.length, SLAB_THICKNESS, SLAB_WIDTH] as const,
            material: GRASS.palette[0],
          },
        ]
      : [],
    effects: p.solid
      ? [
          {
            region: "top",
            use: "detailing.variation",
            parameters: { ...GRASS, sample_offset_cm: p.offset_cm },
          },
        ]
      : [],
  }),
);

/** A paving patch from its own origin (x 0..width, z 0..depth). */
export const pavingPatch = defineModel(
  {
    width: integer({ required: true, min: 1 }),
    depth: integer({ required: true, min: 1 }),
    offset_cm: list<number>({ required: true }),
  },
  (p) => ({
    regions: [topRegion(p.width, p.depth)],
    pieces: [
      {
        key: "slab",
        minCm: [0, -PAVING_THICKNESS, 0],
        sizeCm: [p.width, PAVING_THICKNESS, p.depth],
        material: PAVING.colors[1],
      },
    ],
    effects: [
      {
        region: "top",
        use: "detailing.pattern",
        parameters: { ...PAVING, sample_offset_cm: p.offset_cm },
      },
    ],
  }),
);

// ---- walls -------------------------------------------------------------------------------------

export const WALLS = {
  a: { length: 73, offset: [0, 0] },
  b: { length: 91, offset: [73, 0] },
  c: { length: 67, offset: [164, 0] },
} as const;
export type WallName = keyof typeof WALLS;

export function wallUse(
  name: WallName,
  solid = true,
  offset: UV = WALLS[name].offset,
) {
  return configure(wallModule, {
    length: WALLS[name].length,
    offset_cm: [...offset],
    return_post: name === "c" ? 1 : 0,
    solid: solid ? 1 : 0,
  });
}

/** The run a, b, then c around an inner corner; only `present` modules carry geometry. */
export function wallRun(
  present: readonly WallName[],
  offsets: Partial<Record<WallName, UV>> = {},
) {
  const use = (n: WallName) =>
    wallUse(n, present.includes(n), offsets[n] ?? WALLS[n].offset);
  const children: ChildInput[] = [
    { key: "a", use: use("a") },
    { key: "b", use: use("b"), attach: { frame: "start", to: "a:end" } },
    { key: "c", use: use("c"), attach: { frame: "start", to: "b:turn" } },
  ];
  return model({
    key: `m0025_wall_run_${present.join("")}`,
    partitions: [{ name: "wall", priority: 0 }],
    partition: "wall",
    children: present.includes("c") ? children : children.slice(0, 2),
  });
}

const asset = (
  key: string,
  target: Parameters<typeof physicalAsset>[0]["model"],
) => physicalAsset({ key, model: target });

const single = (key: string, use: ReturnType<typeof wallUse>) =>
  model({ key: `m0025_${key}`, children: [{ key: "segment", use }] });

/** Each module alone at its own origin: a finite reusable sprite, placed by metric translation. */
export const wall_a = asset("wall_a", single("wall_a", wallUse("a")));
export const wall_b = asset("wall_b", single("wall_b", wallUse("b")));
/** Each module produced alone at its place in the run, and the whole run as one reference. */
export const wall_b_placed = asset("wall_b_placed", wallRun(["b"]));
export const wall_b_reset = asset(
  "wall_b_reset",
  wallRun(["b"], { b: [0, 0] }),
);
export const wall_c_placed = asset("wall_c_placed", wallRun(["c"]));
export const wall_pair = asset("wall_pair", wallRun(["a", "b"]));
export const wall_combined = asset("wall_combined", wallRun(["a", "b", "c"]));

/** Segment b detached and turned by angles that are no multiple of a quarter turn. */
export const DETACHED = {
  rotation: [12, 25, 8],
  positionCm: [0, 0, 0],
} as const;
export const wall_b_detached = asset(
  "wall_b_detached",
  model({
    key: "m0025_wall_b_detached",
    children: [{ key: "segment", use: wallUse("b"), ...DETACHED }],
  }),
);

// ---- terrain -----------------------------------------------------------------------------------

export const TERRAIN = {
  flat: { length: 80, offset: [0, 0] },
  incline: { length: 70, offset: [80, 0] },
} as const;

export function terrainRun(present: readonly (keyof typeof TERRAIN)[]) {
  const use = (n: keyof typeof TERRAIN) =>
    configure(terrainSlab, {
      length: TERRAIN[n].length,
      offset_cm: [...TERRAIN[n].offset],
      solid: present.includes(n) ? 1 : 0,
    });
  return model({
    key: `m0025_terrain_${present.join("_")}`,
    partitions: [{ name: "terrain", priority: 0 }],
    partition: "terrain",
    children: [
      { key: "flat", use: use("flat") },
      {
        key: "incline",
        use: use("incline"),
        attach: { frame: "start", to: "flat:rise" },
      },
    ],
  });
}

export const terrain_flat = asset("terrain_flat", terrainRun(["flat"]));
export const terrain_incline = asset(
  "terrain_incline",
  terrainRun(["incline"]),
);
export const terrain_combined = asset(
  "terrain_combined",
  terrainRun(["flat", "incline"]),
);

// ---- paving ------------------------------------------------------------------------------------

/** A 60 x 50 area cut at u = 23 and v = 19, neither a tile boundary. */
export const PATCHES = {
  p00: { u: 0, v: 0, width: 23, depth: 19 },
  p10: { u: 23, v: 0, width: 37, depth: 19 },
  p01: { u: 0, v: 19, width: 23, depth: 31 },
  p11: { u: 23, v: 19, width: 37, depth: 31 },
} as const;
export type PatchName = keyof typeof PATCHES;

/** Where the patch's own origin lies in the whole area (cm). */
export const patchPosition = (name: PatchName): Cm => {
  const p = PATCHES[name];
  return [p.u, 0, PAVING_DEPTH - p.v - p.depth];
};

const patchUse = (name: PatchName) =>
  configure(pavingPatch, {
    width: PATCHES[name].width,
    depth: PATCHES[name].depth,
    offset_cm: [PATCHES[name].u, PATCHES[name].v],
  });
const patchAlone = (name: PatchName) =>
  asset(
    `paving_${name}`,
    model({
      key: `m0025_paving_${name}`,
      children: [{ key: "patch", use: patchUse(name) }],
    }),
  );

export const paving_p00 = patchAlone("p00");
export const paving_p10 = patchAlone("p10");
export const paving_p01 = patchAlone("p01");
export const paving_p11 = patchAlone("p11");
export const paving_combined = asset(
  "paving_combined",
  model({
    key: "m0025_paving_combined",
    partitions: [{ name: "paving", priority: 0 }],
    partition: "paving",
    children: (Object.keys(PATCHES) as PatchName[]).map((name) => ({
      key: name,
      use: patchUse(name),
      positionCm: patchPosition(name),
    })),
  }),
);

// ---- profiles ----------------------------------------------------------------------------------

/** Unlit, so decoded colors are the authored ones. 2 px per cm: whole-cm translations are exact. */
const base = {
  pixelsPerUnit: 200,
  fps: 1,
  depthRange: [-3, 3] as [number, number],
  channels: ["color", "depth"] as ("color" | "depth")[],
};

export const front = production({
  key: "front",
  ...base,
  elevation: 0,
  views: [{ name: "front", azimuth: 0 }],
});
export const top = production({
  key: "top",
  ...base,
  elevation: 90,
  views: [{ name: "top", azimuth: 0 }],
});
/** Looks into the inner wall corner: both headings face the camera. */
export const corner = production({
  key: "corner",
  ...base,
  elevation: 20,
  views: [{ name: "corner", azimuth: 320 }],
});
/** Looks at the face of the incline, which leans toward -x. */
export const oblique = production({
  key: "oblique",
  ...base,
  elevation: 35,
  views: [{ name: "oblique", azimuth: 330 }],
});
