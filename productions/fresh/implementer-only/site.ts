// Store dimensions (cm) and the ground: interior floor, front pavement and rear service apron.
// The origin is the middle of the footprint at floor level; +Z is the storefront.
import { model } from "ai-sprite-asset-bench/author";
import { faceRegion, paint } from "../../../library/model/shared/faces";

export const HALF_W = 500;
export const HALF_D = 400;
export const WALL = 20;
export const CLEAR = 325;
export const PALETTE = {
  plaster: "#D9C9A3",
  green: "#2F6B4A",
  cream: "#F1E9D2",
  interior: "#EDE7D6",
  dark: "#28332F",
} as const;

const floorSize = [2 * HALF_W, 10, 2 * HALF_D] as const;
const floorMin = [-HALF_W, -10, -HALF_D] as const;

/** Cell (u, v) of the floor region for a world (x, z): v runs from the storefront to the back. */
const floorRect = (
  x0: number,
  x1: number,
  z0: number,
  z1: number,
): [number, number, number, number] => [
  x0 + HALF_W,
  HALF_D - z1,
  x1 + HALF_W,
  HALF_D - z0,
];

export const floor = model({
  key: "floor",
  pieces: [
    { key: "slab", minCm: floorMin, sizeCm: floorSize, material: "#D3CAB3" },
  ],
  regions: [
    faceRegion("top", "top", floorMin, floorSize, 10, "surface_region"),
  ],
  effects: [
    {
      region: "top",
      use: "detailing.pattern",
      parameters: {
        kind: "checker",
        tile_cm: [50, 50],
        colors: [null, "#B9AF98"],
      },
    },
    // stockroom: sealed concrete instead of tiles
    paint("top", "#9A9C97", floorRect(120, 480, -380, -130)),
    {
      region: "top",
      use: "detailing.variation",
      parameters: { seed: 41, amplitude: 5, feature_cm: [50, 50] },
    },
    // traffic wear: entrance, checkout front and the two shopping aisles
    {
      region: "top",
      use: "detailing.wear",
      parameters: {
        seed: 7,
        intensity: 0.45,
        darken: 16,
        centers_cm: [
          [660, 60, 170],
          [760, 200, 110],
          [320, 420, 150],
          [560, 380, 170],
          [710, 620, 90],
        ],
      },
    },
    // entrance mat
    paint("top", "#2E4438", floorRect(90, 230, 310, 370)),
    paint("top", "#51705C", floorRect(100, 220, 320, 360)),
  ],
});

const paveMin = [-540, -10, HALF_D] as const;
const paveSize = [1080, 10, 200] as const;

export const pavement = model({
  key: "pavement",
  pieces: [
    { key: "slabs", minCm: paveMin, sizeCm: paveSize, material: "#A5A39B" },
  ],
  regions: [faceRegion("top", "top", paveMin, paveSize, 1, "ground_surface")],
  effects: [
    {
      region: "top",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [60, 40],
        mortar_cm: 2,
        colors: [null, "#807E77"],
        origin_cm: [0, 20],
      },
    },
    {
      region: "top",
      use: "detailing.variation",
      parameters: { seed: 5, amplitude: 9, feature_cm: [60, 40] },
    },
    // kerb stones along the street edge
    paint("top", "#C4C1B6", [0, 0, 1080, 16]),
    {
      region: "top",
      use: "detailing.crack",
      parameters: {
        start: [190, 180],
        direction: "-v",
        length: 130,
        width: 2,
        turn_probability: 0.3,
        branch_probability: 0.03,
        branch_max_length: 30,
        max_branches: 3,
        seed: 19,
        color: "#5E5C56",
      },
    },
  ],
});

const apronMin = [40, -10, -580] as const;
const apronSize = [480, 10, 180] as const;

export const apron = model({
  key: "apron",
  pieces: [
    { key: "slab", minCm: apronMin, sizeCm: apronSize, material: "#908F88" },
  ],
  regions: [faceRegion("top", "top", apronMin, apronSize, 1, "ground_surface")],
  effects: [
    {
      region: "top",
      use: "detailing.pattern",
      parameters: {
        kind: "brick",
        brick_cm: [160, 90],
        mortar_cm: 2,
        colors: [null, "#6F6E68"],
      },
    },
    // yellow keep-clear hatching in front of the delivery door (world x 160..280)
    paint("top", "#D7B23C", [118, 0, 122, 170]),
    paint("top", "#D7B23C", [238, 0, 242, 170]),
    {
      region: "top",
      use: "detailing.crack",
      parameters: {
        start: [340, 40],
        direction: "+u",
        length: 110,
        width: 2,
        turn_probability: 0.35,
        seed: 3,
        color: "#55544F",
      },
    },
  ],
});
