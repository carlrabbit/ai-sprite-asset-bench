// The removable roof (deck, parapet, coping, access hatch) and, separately, the plant on it.
import { model } from "ai-sprite-asset-bench/author";
import { condenserUnit } from "../../../library/model/condenser_unit/model";
import { roofVent } from "../../../library/model/roof_vent/model";
import { faceRegion, paint } from "../../../library/model/shared/faces";
import { CLEAR, HALF_D, HALF_W, PALETTE, WALL } from "./site";

export const DECK_TOP = CLEAR + 15;
const PARAPET_TOP = 400;
const rise = PARAPET_TOP - CLEAR;

const deckMin = [-(HALF_W - WALL), CLEAR, -(HALF_D - WALL)] as const;
const deckSize = [2 * (HALF_W - WALL), 15, 2 * (HALF_D - WALL)] as const;

const ring = (
  name: string,
  y: number,
  h: number,
  out: number,
  width: number,
  material: string,
) => {
  const x = HALF_W + out;
  const z = HALF_D + out;
  return [
    {
      key: `${name}_front`,
      minCm: [-x, y, z - width] as const,
      sizeCm: [2 * x, h, width] as const,
      material,
    },
    {
      key: `${name}_back`,
      minCm: [-x, y, -z] as const,
      sizeCm: [2 * x, h, width] as const,
      material,
    },
    {
      key: `${name}_left`,
      minCm: [-x, y, -z + width] as const,
      sizeCm: [width, h, 2 * (z - width)] as const,
      material,
    },
    {
      key: `${name}_right`,
      minCm: [x - width, y, -z + width] as const,
      sizeCm: [width, h, 2 * (z - width)] as const,
      material,
    },
  ];
};

// the parapet faces carry one dark green band; regions are whole 10 cm cells
const bandMin = [-HALF_W, 320, -HALF_D] as const;
const bandSize = [2 * HALF_W, 80, 2 * HALF_D] as const;

export const roof = model({
  key: "roof",
  pieces: [
    { key: "deck", minCm: deckMin, sizeCm: deckSize, material: "#5A5E62" },
    ...ring("parapet", CLEAR, rise, 0, WALL, PALETTE.plaster),
    ...ring("coping", PARAPET_TOP, 8, 4, WALL + 8, "#8C8674"),
    {
      key: "hatch_curb",
      minCm: [200, DECK_TOP, -300],
      sizeCm: [90, 14, 90],
      material: "#70767A",
    },
    {
      key: "hatch_lid",
      minCm: [196, DECK_TOP + 14, -304],
      sizeCm: [98, 6, 98],
      material: "#A8AEB0",
    },
    {
      key: "hatch_handle",
      minCm: [234, DECK_TOP + 20, -230],
      sizeCm: [22, 4, 4],
      material: "#2E3336",
    },
  ],
  regions: [
    faceRegion("deck", "top", deckMin, deckSize, 10, "roof_surface"),
    faceRegion("front", "front", bandMin, bandSize, 10, "exterior_surface"),
    faceRegion("back", "back", bandMin, bandSize, 10, "exterior_surface"),
    faceRegion("left", "left", bandMin, bandSize, 10, "exterior_surface"),
    faceRegion("right", "right", bandMin, bandSize, 10, "exterior_surface"),
  ],
  effects: [
    {
      region: "deck",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        width_cm: 10,
        period_cm: 160,
        color: "#474B4F",
      },
    },
    {
      region: "deck",
      use: "detailing.variation",
      parameters: { seed: 23, amplitude: 7, feature_cm: [40, 40] },
    },
    // two repair patches and staining around the drainage corner
    paint("deck", "#6D7175", [110, 90, 210, 150]),
    paint("deck", "#4A4E52", [640, 560, 700, 640]),
    {
      region: "deck",
      use: "detailing.wear",
      parameters: {
        seed: 31,
        intensity: 0.7,
        darken: 22,
        centers_cm: [
          [60, 60, 180],
          [900, 720, 140],
        ],
      },
    },
    ...["front", "back", "left", "right"].map((r) =>
      paint(r, PALETTE.green, [
        0,
        40,
        r === "front" || r === "back" ? 2 * HALF_W : 2 * HALF_D,
        60,
      ]),
    ),
  ],
});

/** Roof-mounted plant; every item stands on the deck or on a support that does. */
export const roofPlant = model({
  key: "roof_plant",
  children: [
    {
      key: "condenser_a",
      use: condenserUnit,
      positionCm: [-330, DECK_TOP, -220],
    },
    {
      key: "condenser_b",
      use: condenserUnit,
      parameters: { fans: 1 },
      positionCm: [-140, DECK_TOP, -220],
    },
    { key: "vent_a", use: roofVent, positionCm: [-360, DECK_TOP, 150] },
    { key: "vent_b", use: roofVent, positionCm: [150, DECK_TOP, 60] },
    { key: "vent_c", use: roofVent, positionCm: [330, DECK_TOP, -60] },
  ],
  pieces: [
    // ventilation duct from the small condenser to the vent above the chillers
    {
      key: "duct_foot_a",
      minCm: [-60, DECK_TOP, -200],
      sizeCm: [20, 10, 30],
      material: "#656C6F",
    },
    {
      key: "duct_foot_b",
      minCm: [60, DECK_TOP, -200],
      sizeCm: [20, 10, 30],
      material: "#656C6F",
    },
    {
      key: "duct",
      minCm: [-70, DECK_TOP + 10, -200],
      sizeCm: [170, 26, 30],
      material: "#AEB5B6",
    },
    {
      key: "duct_drop",
      minCm: [100, DECK_TOP, -200],
      sizeCm: [30, 36, 30],
      material: "#AEB5B6",
    },
  ],
});
