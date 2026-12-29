// The three representative review compositions of M0028, stated as placements of independently
// produced packages: [package id, x, y, z] in metres (package origin). They are examples of reuse,
// not complete landscapes, and are composed from the delivered sprites by `compose.ts`.

import { cellHash } from "../../src/authoring/rng";

export type Placement = readonly [id: string, x: number, y: number, z: number];

export interface Composition {
  readonly name: string;
  readonly brief: string;
  readonly placements: readonly Placement[];
}

/** The consumer's selection: a seeded hash of the tile position among the published variants. */
export function chosen(id: string, x: number, z: number): string {
  const h = cellHash(2029, x, z);
  const uniform = /^(ground_(earth|sand|basalt|grass))_[a-d]$/.exec(id);
  if (uniform) return `${uniform[1]}_${"abcd"[h % 4]}`;
  if (id === "ground_gravel_a") return `ground_gravel_${"ab"[h % 2]}`;
  if (/^(earth_sand|sand_basalt|earth_grass)_straight_r\d+$/.test(id))
    return h % 2 ? `${id}_b` : id;
  return id;
}

/** Ground rows of 2 m tiles: `z` is the row centre, `x0` the first tile centre. */
const row = (z: number, x0: number, ids: readonly string[]): Placement[] =>
  ids.map((id, i): Placement => {
    const x = x0 + 2 * i;
    return [chosen(id, x, z), x, 0, z];
  });

const E = "ground_earth_a";
const F = "ground_earth_b";
const G = "ground_grass_a";
const H = "ground_grass_b";
const S = "ground_sand_a";
const T = "ground_sand_b";
const B = "ground_basalt_a";
const C = "ground_basalt_b";

export const HII: Composition = {
  name: "hii_flats",
  brief:
    "dry volcanic hillside: stepped path through an escarpment onto a plateau",
  placements: [
    ["cliff_end_left", -8, 0, -4],
    ["cliff_a", -4, 0, -4],
    ["cliff_path", 0, 0, -4],
    ["cliff_b", 4, 0, -4],
    ["cliff_return_right", 8, 0, -4],
    // Square blocks continue the escarpment top; free-standing masses end it irregularly.
    ["plateau_200", -7.6, 0, -7.6],
    ["plateau_fill_200", -4, 0, -8],
    ["plateau_fill_200_b", 0, 0, -8],
    ["plateau_fill_200", 4, 0, -8],
    ["plateau_200", 7.6, 0, -7.8],
    ...row(-1, -9, [E, F, G, "earth_grass_straight_r180", E, F, E, G, H, E]),
    ...row(1, -9, [
      G,
      H,
      "earth_grass_corner_r0",
      F,
      E,
      "earth_basalt_corner_r180",
      "earth_basalt_corner_r90",
      E,
      F,
      G,
    ]),
    ...row(3, -9, [
      F,
      E,
      E,
      F,
      E,
      "earth_basalt_corner_r270",
      "earth_basalt_corner_r0",
      F,
      G,
      H,
    ]),
    ["grass_dry_a", -8.4, 0, 0.6],
    ["grass_dry_b", -7.6, 0, 1.3],
    ["grass_dry_a", -6.2, 0, -0.9],
    ["shrub_dry_a", -5.4, 0, 0.4],
    ["grass_dry_b", -2.9, 0, -0.7],
    ["grass_dry_a", -2.2, 0, 2.4],
    ["boulder_large", -5.6, 0, -2.1],
    ["boulder_small", -4.2, 0, -1.7],
    ["boulder_medium", 3.6, 0, -1.9],
    ["shrub_dry_b", 6.1, 0, -0.9],
    ["grass_dry_a", 5.1, 0, -1.6],
    ["grass_dry_b", 8.2, 0, 0.9],
    ["boulder_small", 1.9, 0, 0.9],
    ["grass_dry_a", 1.6, 0, 3.1],
    ["shrub_dry_a", -8.1, 0, 3.3],
    ["tree_dryland", -5.2, 2, -7.4],
    ["shrub_dry_a", 3.4, 2, -5.4],
    ["grass_dry_b", -2.6, 2, -5.0],
    ["grass_dry_a", 2.7, 2, -6.4],
    ["grass_dry_b", 5.3, 2, -4.8],
    ["boulder_medium", 5.8, 2, -7.6],
  ],
};

export const COAST: Composition = {
  name: "hulopoe_manele",
  brief:
    "dry coast: red earth inland, sand bay, basalt headland and shelves, palms and scrub",
  placements: [
    ...row(-5, -9, [E, F, E, F, E, E, F, E, F, E]),
    ...row(-3, -9, [
      F,
      E,
      F,
      "earth_sand_corner_r180",
      "earth_sand_straight_r90",
      "earth_sand_straight_r90",
      "earth_sand_corner_r90",
      E,
      F,
      E,
    ]),
    ...row(-1, -9, [
      "earth_sand_straight_r90",
      "earth_sand_straight_r90",
      "earth_sand_straight_r90",
      "earth_sand_inner_r0",
      S,
      T,
      "earth_sand_inner_r270",
      "earth_sand_straight_r90",
      "earth_sand_straight_r90",
      "earth_sand_straight_r90",
    ]),
    ...row(1, -9, [S, T, S, S, T, S, T, S, S, T]),
    ...row(3, -9, [
      T,
      S,
      "sand_basalt_corner_r180",
      "sand_basalt_straight_r90",
      "sand_basalt_corner_r90",
      S,
      T,
      S,
      T,
      S,
    ]),
    ...row(5, -9, [
      "sand_basalt_straight_r90",
      "sand_basalt_straight_r90",
      "sand_basalt_inner_r0",
      B,
      "sand_basalt_inner_r270",
      "sand_basalt_straight_r90",
      "sand_basalt_straight_r90",
      "sand_basalt_straight_r90",
      "sand_basalt_straight_r90",
      "sand_basalt_straight_r90",
    ]),
    ...row(7, -9, [B, C, B, C, B, C, B, C, B, C]),
    ["embankment", -5, 0, -5.6],
    ["embankment", 1, 0, -5.8],
    ["shelf_long", -3.4, 0, 6.2],
    ["shelf_low", 5.6, 0, 6.4],
    ["boulder_large", 2.2, 0, 5.4],
    ["boulder_medium", -8, 0, 4.6],
    ["boulder_small", 3.8, 0, 4.2],
    ["boulder_small", -6.3, 0, 5.3],
    ["palm_coast_a", -7, 0, -1.2],
    ["palm_coast_b", 7, 0, -0.6],
    ["palm_coast_b", 4.6, 0, -2.8],
    ["scrub_coast_a", -4.6, 0, -2.6],
    ["scrub_coast_b", -3.2, 0, -2.2],
    ["scrub_coast_a", 8.4, 0, 1.4],
    ["scrub_coast_b", -8.6, 0, 1.2],
    ["grass_dry_a", -5.6, 0, -1.6],
    ["grass_dry_a", 2.6, 0, -3.4],
    ["grass_dry_b", 6.0, 0, -3.6],
    ["shrub_dry_a", -1.2, 1.0, -6.2],
  ],
};

export const KOELE: Composition = {
  name: "koele",
  brief:
    "graded settlement: road and verges, paved walk, level pad, retained terrace and stair",
  placements: [
    ["road_ew", -8, 0, 4],
    ["road_ew", -4, 0, 4],
    ["road_ew", 0, 0, 4],
    ["road_ew", 4, 0, 4],
    ["road_ew", 8, 0, 4],
    ["walk_ns", -3, 0, -1],
    // The ground grid runs under everything except the pad, terrace, walk and walls, which occupy
    // exactly the tiles left out.
    ...row(-7, -9, [G, H]),
    ...row(-5, -9, [H, G]),
    ...row(-3, -9, [G, H]),
    ...row(-1, -9, [G, H, G]),
    ...row(-7, 1, [H]),
    ...row(-5, 1, [G]),
    ...row(-7, 7, [G, H]),
    ...row(-3, 1, [H, "ground_gravel_a", "ground_gravel_a", G, H]),
    ...row(-1, -1, [H, G, "ground_gravel_a", "ground_gravel_a", G, H]),
    ["pad_600", -3, 0, -5],
    ["terrace_400", 4, 0, -6],
    ["stair_paved_100", 4, 0, -3],
    ["wall_straight", 7, 0, -5],
    ["wall_corner_right", 9, 0, -5],
    ["tree_shade", -8, 0, -6],
    ["tree_shade", -8.2, 0, -0.6],
    ["tree_shade", 8.8, 0, -1.6],
    ["shrub_dry_b", 4.8, 1, -7],
    ["grass_dry_a", -6.4, 0, -2.4],
    ["grass_dry_b", 0.6, 0, -2.2],
    ["grass_dry_a", 6.6, 0, -2.6],
    ["boulder_small", 7.4, 0, -1.4],
    ["grass_dry_b", -9, 0, 7.4],
    ["grass_dry_a", 3.6, 0, 7.6],
  ],
};

/** Supplementary: the ramp and stair against the 1 m plateau and the retaining corners. */
export const CONNECTIONS: Composition = {
  name: "connections",
  brief: "ramp and stair against matching 1 m supports",
  placements: [
    ["plateau_low", -3, 0, -2],
    ["slope_100", -3, 0, 3],
    ["wall_corner_left", 2, 0, -1],
    ["wall_straight", 4, 0, -1],
    ["wall_corner_right", 6, 0, -1],
    ["stair_100", 4, 0, 1],
  ],
};

/** Vertex columns and rows of the expanse: 14 x 12 tiles of 2 m. */
export const EXPANSE_TILES = { x: 14, z: 12 } as const;

/** Material at a tile corner (vertex) of the expanse; earth elsewhere. */
const vertex = (i: number, k: number): "earth" | "grass" | "sand" => {
  const within = (cx: number, cz: number, rx: number, rz: number) =>
    ((i - cx) / rx) ** 2 + ((k - cz) / rz) ** 2 <= 1;
  if (within(4, 3.5, 3.2, 2.6) || within(6, 4.5, 2.4, 2.2)) return "grass";
  if (within(10.5, 9, 3.2, 2.4) || k >= 11) return "sand";
  return "earth";
};

/**
 * Tile for four corner materials [north-west, north-east, south-east, south-west], following the
 * turns of the published transition tiles.
 */
export function tileFor(corners: readonly string[]): string {
  const other = corners.find((c) => c !== "earth");
  if (!other) return "ground_earth_a";
  if (corners.some((c) => c !== "earth" && c !== other))
    throw new Error(`three materials meet: ${corners}`);
  const at = corners.map((c) => (c === "earth" ? "a" : "b")).join("");
  const pair = `earth_${other}`;
  const found: Record<string, string> = {
    bbbb: `ground_${other}_a`,
    baab: `${pair}_straight_r0`,
    aabb: `${pair}_straight_r90`,
    abba: `${pair}_straight_r180`,
    bbaa: `${pair}_straight_r270`,
    baaa: `${pair}_corner_r0`,
    aaab: `${pair}_corner_r90`,
    aaba: `${pair}_corner_r180`,
    abaa: `${pair}_corner_r270`,
    abbb: `${pair}_inner_r0`,
    bbba: `${pair}_inner_r90`,
    bbab: `${pair}_inner_r180`,
    babb: `${pair}_inner_r270`,
  };
  const id = found[at];
  if (!id) throw new Error(`no tile for diagonal corners ${at}`);
  return id;
}

/** A continuous ground of independent tiles: two material regions in red earth. */
export const EXPANSE: Composition = {
  name: "ground_expanse",
  brief: "28 x 24 m of earth, grass and sand from independent 2 m tiles",
  placements: Array.from({ length: EXPANSE_TILES.z }, (_, k) =>
    Array.from({ length: EXPANSE_TILES.x }, (_, i): Placement => {
      const id = tileFor([
        vertex(i, k),
        vertex(i + 1, k),
        vertex(i + 1, k + 1),
        vertex(i, k + 1),
      ]);
      const [x, z] = [2 * i - 13, 2 * k - 11];
      return [chosen(id, x, z), x, 0, z];
    }),
  ).flat(),
};

export const COMPOSITIONS = [HII, COAST, KOELE, CONNECTIONS, EXPANSE];
