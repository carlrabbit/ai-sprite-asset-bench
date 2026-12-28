// The delivered asset identities of M0028: one package per configuration. `family` selects the
// production profile (common visual settings plus that family's physical maps).

import {
  ascentAsset,
  padAsset,
  roadAsset,
  terraceAsset,
  walkAsset,
} from "./constructed";
import { type GroundKind, groundAsset, type Turn } from "./ground";
import { boulderAsset, cliffAsset, shelfAsset } from "./landform";
import {
  coastalScrub,
  dryGrass,
  drylandTree,
  dryShrub,
  palm,
  shadeTree,
} from "./vegetation";

export type Family =
  | "ground"
  | "cliff"
  | "path"
  | "landform"
  | "embankment"
  | "boulder"
  | "ascent"
  | "terrace"
  | "pad"
  | "road"
  | "walk"
  | "woody"
  | "tuft";

export interface Entry {
  readonly id: string;
  readonly family: Family;
  readonly use: string;
  readonly build: () => Asset;
}

type Asset = ReturnType<typeof groundAsset>;

const entry = (
  id: string,
  family: Family,
  use: string,
  build: (name: string) => Asset,
): Entry => ({ id, family, use, build: () => build(id) });

const ground: Entry[] = [];
const uniform = (
  kind: GroundKind,
  id: string,
  sizeCm: 200 | 400,
  use: string,
) =>
  ground.push(
    entry(id, "ground", use, (name) => groundAsset({ name, a: kind, sizeCm })),
  );
uniform("earth", "ground_earth_a", 200, "red volcanic earth, 2 m");
uniform("earthB", "ground_earth_b", 200, "red earth variant to break repeats");
uniform("earth", "ground_earth_400", 400, "red earth coverage, 4 m");
uniform("sand", "ground_sand_a", 200, "dry beach sand, 2 m");
uniform("sandB", "ground_sand_b", 200, "sand variant to break repeats");
uniform("sand", "ground_sand_400", 400, "sand coverage, 4 m");
uniform("basalt", "ground_basalt_a", 200, "exposed flat basalt, 2 m");
uniform("basaltB", "ground_basalt_b", 200, "basalt variant");
uniform("grass", "ground_grass_a", 200, "dry grass cover, 2 m");
uniform("grassB", "ground_grass_b", 200, "dry grass variant");
uniform("grass", "ground_grass_400", 400, "dry grass coverage, 4 m");
uniform("gravel", "ground_gravel_a", 200, "compacted constructed ground, 2 m");

const TURNS = [0, 1, 2, 3] as const satisfies readonly Turn[];
/** [pair name, material a, material b, include the swapped (inner) corner]. */
const PAIRS: readonly [string, GroundKind, GroundKind, boolean][] = [
  ["earth_sand", "earth", "sand", true],
  ["sand_basalt", "sand", "basalt", true],
  ["earth_grass", "earth", "grass", true],
  ["earth_basalt", "earth", "basalt", false],
  ["grass_gravel", "grass", "gravel", false],
];
for (const [pair, a, b, inner] of PAIRS) {
  const forms = [
    ["straight", a, b, "straight"],
    ["corner", a, b, "corner"],
    ...(inner ? [["inner", b, a, "corner"] as const] : []),
  ] as const;
  for (const [form, first, second, boundary] of forms)
    for (const turn of TURNS)
      ground.push(
        entry(
          `${pair}_${form}_r${turn * 90}`,
          "ground",
          `${pair.replace("_", " to ")} ${form} boundary, yaw ${turn * 90}`,
          (name) =>
            groundAsset({
              name,
              a: first as GroundKind,
              b: second as GroundKind,
              boundary,
              turn,
            }),
        ),
      );
}

const cliffs: Entry[] = [
  entry("cliff_a", "cliff", "2 m escarpment section A", (name) =>
    cliffAsset({ name, seed: 5 }),
  ),
  entry("cliff_b", "cliff", "2 m escarpment section B", (name) =>
    cliffAsset({ name, seed: 23 }),
  ),
  entry("cliff_path", "path", "escarpment section with stepped path", (name) =>
    cliffAsset({ name, form: "path", seed: 8 }),
  ),
  entry("cliff_return_left", "cliff", "outer corner, faces +Z and -X", (name) =>
    cliffAsset({ name, form: "return_left", seed: 11 }),
  ),
  entry(
    "cliff_return_right",
    "cliff",
    "outer corner, faces +Z and +X",
    (name) => cliffAsset({ name, form: "return_right", seed: 13 }),
  ),
  entry("cliff_end_left", "cliff", "termination descending toward -X", (name) =>
    cliffAsset({ name, form: "end_left", seed: 31 }),
  ),
  entry(
    "cliff_end_right",
    "cliff",
    "termination descending toward +X",
    (name) => cliffAsset({ name, form: "end_right", seed: 37 }),
  ),
  entry("cliff_west", "cliff", "2 m section facing -X, runs along Z", (name) =>
    cliffAsset({ name, seed: 5, facingWest: true }),
  ),
  entry("cliff_tall_a", "cliff", "3 m escarpment section A", (name) =>
    cliffAsset({ name, heightCm: 300, seed: 43 }),
  ),
  entry("cliff_tall_b", "cliff", "3 m escarpment section B", (name) =>
    cliffAsset({ name, heightCm: 300, seed: 47 }),
  ),
];

const landforms: Entry[] = [
  entry("shelf_low", "landform", "low irregular basalt shelf, 0.5 m", (name) =>
    shelfAsset({
      name,
      kind: "shelf",
      widthCm: 400,
      depthCm: 300,
      heightCm: 50,
      seed: 3,
    }),
  ),
  entry("shelf_long", "landform", "long coastal basalt shelf, 0.3 m", (name) =>
    shelfAsset({
      name,
      kind: "shelf",
      widthCm: 600,
      depthCm: 260,
      heightCm: 30,
      seed: 19,
    }),
  ),
  entry("embankment", "embankment", "eroded red-soil embankment, 1 m", (name) =>
    shelfAsset({
      name,
      kind: "embankment",
      widthCm: 600,
      depthCm: 300,
      heightCm: 100,
      seed: 7,
    }),
  ),
  entry(
    "plateau_low",
    "landform",
    "1 m plateau with straight +Z connection edge",
    (name) =>
      shelfAsset({
        name,
        kind: "plateau",
        widthCm: 400,
        depthCm: 400,
        heightCm: 100,
        seed: 15,
        straightFront: true,
      }),
  ),
  entry(
    "plateau_fill_200",
    "landform",
    "square 2 m plateau block that continues the escarpment top",
    (name) =>
      shelfAsset({
        name,
        kind: "plateau",
        widthCm: 400,
        depthCm: 400,
        heightCm: 200,
        seed: 33,
        square: true,
      }),
  ),
  entry("plateau_200", "landform", "2 m free-standing plateau mass", (name) =>
    shelfAsset({
      name,
      kind: "plateau",
      widthCm: 400,
      depthCm: 400,
      heightCm: 200,
      seed: 27,
    }),
  ),
  entry("boulder_small", "boulder", "basalt boulder about 0.6 m", (name) =>
    boulderAsset(name, 70, 50, 60, 4),
  ),
  entry("boulder_medium", "boulder", "basalt boulder about 1.3 m", (name) =>
    boulderAsset(name, 140, 100, 110, 12),
  ),
  entry("boulder_large", "boulder", "basalt boulder about 2.3 m", (name) =>
    boulderAsset(name, 240, 160, 180, 21),
  ),
];

const constructed: Entry[] = [
  entry("slope_100", "ascent", "1 m ramp over 6 m in ten steps", (name) =>
    ascentAsset({
      name,
      treads: 10,
      treadCm: 60,
      riseCm: 10,
      widthCm: 200,
      surface: "earth",
    }),
  ),
  entry("stair_100", "ascent", "natural stair, five 20 cm rises", (name) =>
    ascentAsset({
      name,
      treads: 5,
      treadCm: 40,
      riseCm: 20,
      widthCm: 200,
      surface: "earth",
      stoneRisers: true,
    }),
  ),
  entry(
    "stair_paved_100",
    "ascent",
    "settlement stair, five 20 cm rises",
    (name) =>
      ascentAsset({
        name,
        treads: 5,
        treadCm: 40,
        riseCm: 20,
        widthCm: 200,
        surface: "gravel",
        stoneRisers: true,
      }),
  ),
  entry("wall_straight", "terrace", "retaining wall segment 2 m", (name) =>
    terraceAsset({ name, widthCm: 200, depthCm: 200 }),
  ),
  entry("wall_corner_left", "terrace", "retaining corner, +Z and -X", (name) =>
    terraceAsset({ name, widthCm: 200, depthCm: 200, leftWall: true }),
  ),
  entry("wall_corner_right", "terrace", "retaining corner, +Z and +X", (name) =>
    terraceAsset({ name, widthCm: 200, depthCm: 200, rightWall: true }),
  ),
  entry(
    "terrace_400",
    "terrace",
    "retained terrace 4 x 4 m, three walls",
    (name) =>
      terraceAsset({
        name,
        widthCm: 400,
        depthCm: 400,
        leftWall: true,
        rightWall: true,
      }),
  ),
  entry("pad_400", "pad", "level building pad 4 m", (name) =>
    padAsset(name, 400),
  ),
  entry("pad_600", "pad", "level building pad 6 m", (name) =>
    padAsset(name, 600),
  ),
  entry("road_ns", "road", "road segment along Z", (name) =>
    roadAsset(name, "ns"),
  ),
  entry("road_ew", "road", "road segment along X", (name) =>
    roadAsset(name, "ew"),
  ),
  entry("walk_ns", "walk", "paved walk along Z", (name) =>
    walkAsset(name, "ns"),
  ),
  entry("walk_ew", "walk", "paved walk along X", (name) =>
    walkAsset(name, "ew"),
  ),
];

const vegetation: Entry[] = [
  entry("grass_dry_a", "tuft", "dry grass tuft 0.4 m", (name) =>
    dryGrass(name, 40, 70, 80, 3),
  ),
  entry("grass_dry_b", "tuft", "taller sparse dry grass 0.6 m", (name) =>
    dryGrass(name, 60, 80, 64, 17),
  ),
  entry("scrub_coast_a", "woody", "wind-shaped coastal scrub", (name) =>
    coastalScrub(name, 60, 120, 6),
  ),
  entry("scrub_coast_b", "woody", "smaller coastal scrub", (name) =>
    coastalScrub(name, 40, 90, 16),
  ),
  entry("shrub_dry_a", "woody", "open dry shrub 1 m", (name) =>
    dryShrub(name, 100, 140, 2),
  ),
  entry("shrub_dry_b", "woody", "open dry shrub 1.4 m", (name) =>
    dryShrub(name, 140, 160, 14),
  ),
  entry("tree_dryland", "woody", "spreading dryland tree 4.5 m", (name) =>
    drylandTree(name, 450, 500, 9),
  ),
  entry("palm_coast_a", "woody", "coastal palm 7 m", (name) =>
    palm(name, 700, 350, 90, 4),
  ),
  entry("palm_coast_b", "woody", "coastal palm 5.5 m, leaning west", (name) =>
    palm(name, 550, 320, -110, 12),
  ),
  entry("tree_shade", "woody", "settlement shade tree 5 m", (name) =>
    shadeTree(name, 500, 400, 5),
  ),
];

export const ENTRIES: readonly Entry[] = [
  ...ground,
  ...cliffs,
  ...landforms,
  ...constructed,
  ...vegetation,
];
