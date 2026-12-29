// What the raster investigation produces: for every scene its independent parts and, per profile,
// the combined reference renders they are compared with.

import { cameraBasis, project, type Vec3 } from "../../src/preview/camera";
import { ENTRIES } from "../landscape/catalogue";
import { EXPANSE, EXPANSE_TILES, HII } from "../landscape/compositions";
import { CANDIDATES, type Candidate } from "./lattice";
import { type Part, SCENES } from "./scenes";

/**
 * World offsets (cm, x and z) at which the current profile is compared with the truth. Authoring
 * takes whole centimetres, so camera phases are the exact pixel fractions of these offsets.
 */
export const OFFSETS = [
  [0, 0],
  [7, 0],
  [0, 9],
  [13, -4],
] as const;

export interface Placed {
  readonly asset: string;
  readonly at: Vec3;
}

export interface Scene {
  readonly key: string;
  readonly parts: readonly Placed[];
  /** Delivered landscape assets instead of flat test parts. */
  readonly real: boolean;
}

const FREE = new Set(["woody", "tuft", "boulder"]);
type Placement = (typeof HII.placements)[number];
/**
 * Delivered content. `hii` is the whole composition, with overlapping and off-grid pieces.
 * `tiles` (a 6 x 6 window of the ground expanse with both boundaries) and `cliffs` (the Hii
 * escarpment and the ground in front of it) are connected grid modules only, without overlap.
 */
const REAL: Readonly<Record<string, readonly Placement[]>> = {
  tiles: EXPANSE.placements.filter((_, n) => {
    const [i, k] = [n % EXPANSE_TILES.x, Math.floor(n / EXPANSE_TILES.x)];
    return i >= 5 && i < 11 && k >= 4 && k < 10;
  }),
  cliffs: HII.placements.filter(
    ([id, , , z]) =>
      (id.startsWith("cliff_") && z === -4) ||
      (/^(ground_|earth_)/.test(id) && z >= -1),
  ),
  hii: HII.placements,
};
export const REAL_IDS = [
  ...new Set(Object.values(REAL).flatMap((list) => list.map(([id]) => id))),
];
export const isFree = (id: string) =>
  FREE.has(ENTRIES.find((e) => e.id === id)?.family ?? "");

export const PLAN: readonly Scene[] = [
  ...Object.entries(SCENES).map(([key, parts]) => ({
    key,
    real: false,
    parts: parts.map((p: Part, i) => ({ asset: `part_${key}_${i}`, at: p.at })),
  })),
  ...Object.entries(REAL).map(([key, list]) => ({
    key,
    real: true,
    parts: list.map(
      ([id, x, y, z]): Placed => ({
        asset: `real_${id}`,
        at: [x, y, z],
      }),
    ),
  })),
];

/** Profiles that also render the delivered-content scene. */
export const REAL_PROFILES = [
  "base",
  "h1",
  "h05",
  "hv05",
  "v10",
  "tf50",
  "tf100",
  "base64",
];
export const profilesOf = (scene: Scene): readonly Candidate[] =>
  CANDIDATES.filter((c) => !scene.real || REAL_PROFILES.includes(c.key));

export const projected = (c: Candidate, at: Vec3) =>
  project(at, [0, 0, 0], cameraBasis(315, c.elevation), c.pixelsPerUnit);

export interface Reference {
  readonly asset: string;
  readonly scene: Scene;
  readonly profile: Candidate;
  /** `p0`..`p3`: the true scene moved by one of `OFFSETS`. */
  readonly variant: string;
  /** That offset in metres. */
  readonly offset: Vec3;
  readonly parts: readonly Placed[];
}

export const REFERENCES: readonly Reference[] = PLAN.flatMap((scene) =>
  profilesOf(scene).flatMap((profile) => {
    // Only the current profile is examined away from its own lattice; the delivered content is
    // large, so it has one reference.
    const count = scene.real || !profile.key.startsWith("base") ? 1 : 4;
    return OFFSETS.slice(0, count).map(([dx, dz], n): Reference => {
      const offset: Vec3 = [dx / 100, 0, dz / 100];
      return {
        asset: `all_${scene.key}_${profile.key}_p${n}`,
        scene,
        profile,
        variant: `p${n}`,
        offset,
        parts: scene.parts.map((q) => ({
          asset: q.asset,
          at: [q.at[0] + offset[0], q.at[1], q.at[2] + offset[2]] as Vec3,
        })),
      };
    });
  }),
);
