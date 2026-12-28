// M0028 landscape kit: production-local palette, finishes and cell helpers.
// Geometry bookkeeping reuses the terrain references' 10 cm `Solid`; every shape and finish here is
// authored for this collection. +Y up, +Z front, centimetres. Camera of the common profile looks
// from the front left, so +Z and -X faces are the visible ones.

import type { PieceInput, RegionInput } from "ai-sprite-asset-bench/author";
import { model } from "ai-sprite-asset-bench/author";
import {
  CELL,
  type Cell,
  type Facing,
  jitter,
  type Layer,
  Solid,
} from "../terrain_reference/solid";

export { CELL, type Cell, type Facing, jitter, type Layer, Solid };

/** Unlit base colours (design seed). */
export const MAT = {
  earth: "#99593B",
  earthDark: "#77412F",
  earthLight: "#AD7049",
  earthPale: "#BF875D",
  basalt: "#494B46",
  basaltDark: "#343633",
  basaltMid: "#60615A",
  basaltLight: "#77776C",
  sand: "#C9B48C",
  sandDark: "#B6A17D",
  sandLight: "#DDCAA4",
  dryGrass: "#88824A",
  dryGrassDark: "#66683A",
  dryGrassLight: "#AAA05B",
  straw: "#C3B478",
  leafDark: "#354B30",
  leaf: "#4F6638",
  leafMid: "#68834A",
  leafLight: "#84985A",
  gravel: "#A39D8D",
  paving: "#C1B8A4",
  asphalt: "#535754",
  concrete: "#737570",
  bark: "#6E5038",
  barkDark: "#54402F",
  barkLight: "#8A6B4C",
  palmTrunk: "#8C775A",
  palmTrunkDark: "#6F5C45",
  coconut: "#7A6436",
} as const;

const vary = (
  seed: number,
  feature: readonly [number, number],
  palette: readonly string[],
): Layer => ({ seed, feature_cm: feature, palette });
const grain = (seed: number, amplitude: number): Layer => ({
  seed,
  feature_cm: [10, 10],
  amplitude,
});

/** Named surface finishes: broad broken colour plus a restrained 10 cm grain. */
export const FINISHES: Readonly<Record<string, readonly Layer[]>> = {
  // One field per ground material. Tile variants are different windows of the same field
  // (`phaseCm`), and features divide the 2 m module so that any two windows meet on a feature edge.
  earth: [
    vary(11, [40, 20], ["#99593B", "#94553A", "#9F5F40", "#99593B"]),
    grain(12, 7),
  ],
  sand: [
    vary(21, [40, 20], ["#C9B48C", "#CDB991", "#C4AE86", "#D2BF99"]),
    grain(22, 5),
  ],
  basalt: [
    vary(31, [40, 20], ["#494B46", "#3F413D", "#54564F", "#494B46"]),
    grain(32, 10),
  ],
  grass: [
    vary(41, [20, 40], ["#88824A", "#938C52", "#7C7843", "#9A8E55"]),
    grain(42, 9),
  ],
  gravel: [
    vary(51, [20, 20], ["#A39D8D", "#99937F", "#ABA595", "#A39D8D"]),
    grain(52, 9),
  ],
  paving: [vary(53, [40, 30], ["#C1B8A4", "#B9B09C", "#C8BFAB"]), grain(54, 5)],
  joint: [grain(55, 5)],
  asphalt: [
    vary(57, [40, 40], ["#535754", "#505451", "#575B58"]),
    grain(58, 4),
  ],
  wheel: [vary(59, [30, 40], ["#5C605C", "#595D59"]), grain(58, 4)],
  cap: [vary(61, [20, 10], ["#8A5036", "#93573A", "#80492F"]), grain(62, 7)],
  // Geological bands of exposed faces.
  stratumDark: [
    vary(71, [40, 10], ["#343633", "#3A3C38", "#2F312E"]),
    grain(72, 7),
  ],
  stratum: [
    vary(73, [30, 20], ["#494B46", "#50524C", "#434540"]),
    grain(72, 9),
  ],
  stratumMid: [
    vary(75, [40, 20], ["#60615A", "#67685F", "#595A54"]),
    grain(72, 9),
  ],
  stratumLight: [
    vary(77, [30, 10], ["#77776C", "#6E6E64", "#7E7D71"]),
    grain(72, 8),
  ],
  ledge: [
    vary(79, [30, 20], ["#77776C", "#706F65", "#827F70", "#8B7A62"]),
    grain(72, 9),
  ],
  redseam: [vary(81, [30, 10], ["#77412F", "#825039"]), grain(72, 8)],
  soilFace: [
    vary(83, [40, 10], ["#77412F", "#845038", "#6E3D2D", "#8A5539"]),
    grain(84, 8),
  ],
  soilFaceDark: [vary(85, [20, 10], ["#66382A", "#77412F"]), grain(84, 7)],
  masonry: [
    vary(91, [20, 10], ["#60615A", "#66675F", "#595A54"]),
    grain(92, 8),
  ],
  masonryB: [
    vary(93, [20, 10], ["#494B46", "#50524C", "#434540"]),
    grain(92, 8),
  ],
  masonryC: [
    vary(95, [20, 10], ["#77776C", "#6E6E64", "#7C7A6D"]),
    grain(92, 8),
  ],
  mortar: [grain(97, 4)],
  copestone: [vary(99, [30, 10], ["#A39D8D", "#989283"]), grain(92, 6)],
};

/** Base colour of the cells carrying each finish. */
export const BASE: Readonly<Record<string, string>> = {
  earth: MAT.earth,
  sand: MAT.sand,
  basalt: MAT.basalt,
  grass: MAT.dryGrass,
  gravel: MAT.gravel,
  paving: MAT.paving,
  joint: "#8C8575",
  asphalt: MAT.asphalt,
  wheel: "#595D59",
  cap: "#8A5036",
  stratumDark: MAT.basaltDark,
  stratum: MAT.basalt,
  stratumMid: MAT.basaltMid,
  stratumLight: MAT.basaltLight,
  ledge: MAT.basaltLight,
  redseam: MAT.earthDark,
  soilFace: MAT.earthDark,
  soilFaceDark: "#6E3D2D",
  masonry: MAT.basaltMid,
  masonryB: MAT.basalt,
  masonryC: MAT.basaltLight,
  mortar: MAT.basaltDark,
  copestone: MAT.gravel,
};

/** Occupied 10 cm cells, each naming its finish per face role. */
export class Mass {
  readonly solid = new Solid();
  private readonly tags = new Map<string, { top: string; side: string }>();

  set(x: number, y: number, z: number, top: string, side: string = top): void {
    this.tags.set(`${x},${y},${z}`, { top, side });
    this.solid.set(x, y, z, BASE[side] ?? MAT.basalt);
  }
  has(x: number, y: number, z: number): boolean {
    return this.solid.has(x, y, z);
  }
  remove(x: number, y: number, z: number): void {
    this.solid.remove(x, y, z);
    this.tags.delete(`${x},${y},${z}`);
  }
  tag(x: number, y: number, z: number) {
    return this.tags.get(`${x},${y},${z}`);
  }
  /** Fill [x0,x1) x [y0,y1) x [z0,z1) in cm. */
  fill(
    [x0, y0, z0]: Cell,
    [x1, y1, z1]: Cell,
    top: string,
    side: string = top,
  ): void {
    for (let x = x0 / CELL; x < x1 / CELL; x++)
      for (let y = y0 / CELL; y < y1 / CELL; y++)
        for (let z = z0 / CELL; z < z1 / CELL; z++)
          this.set(x, y, z, top, side);
  }

  /**
   * Box pieces and finished planar regions of the mass. `override` may replace the finish of one
   * exposed face (for strata that depend on position). `phaseCm` is the [x, z] position of the
   * mass origin in the surface pattern fields: it selects which window of each field is shown and
   * never moves geometry. Two masses whose phases differ by exactly their placement difference show
   * one continuous field.
   */
  build(
    prefix: string,
    override?: (facing: Facing, cell: Cell, finish: string) => string,
    phaseCm: readonly [number, number] = [0, 0],
  ) {
    const { regions, effects } = this.solid.surfaces(
      [phaseCm[0], 0, phaseCm[1]],
      1600,
      FINISHES,
      (facing, cell) => {
        const tag = this.tags.get(cell.join(","));
        const own = facing === "top" ? tag?.top : tag?.side;
        if (own === undefined) return null;
        return override ? override(facing, cell, own) : own;
      },
    );
    return {
      pieces: this.solid.pieces(prefix),
      regions: regions as RegionInput[],
      effects,
    };
  }
}

/** One component (child) of an asset made from a mass. */
export const component = (
  asset: string,
  key: string,
  parts: {
    pieces: readonly PieceInput[];
    regions?: readonly RegionInput[];
    effects?: readonly unknown[];
  },
) => ({
  key,
  use: model({
    key: `${asset}_${key}`,
    pieces: parts.pieces as PieceInput[],
    regions: (parts.regions ?? []) as RegionInput[],
    effects: (parts.effects ?? []) as never,
  }),
});

export const frame = (
  id: string,
  positionCm: readonly [number, number, number],
): RegionInput => ({
  id,
  kind: "frame",
  role: "attachment_frame",
  positionCm,
});

/** A flat support face at height y over [x0,x1] x [z0,z1] cm. */
export const support = (
  id: string,
  x0: number,
  x1: number,
  y: number,
  z0: number,
  z1: number,
): RegionInput => ({
  id,
  kind: "face",
  role: "support_face",
  positionCm: [x0, y, z1],
  sizeCm: [x1 - x0, z1 - z0],
  frame: { up: "+y", front: "+z" },
});

/** Deterministic 0..1 noise. */
export const noise = (a: number, b: number, c = 0): number => jitter(a, b, c);
