import {
  type EffectInput,
  model,
  type PieceInput,
  type RegionInput,
  type Vec3,
} from "ai-sprite-asset-bench/author";

const pine = "#23594B";
const oak = "#B98C52";
const dark = "#303B3B";
const gold = "#DDA34D";
const cream = "#F2ECD7";

const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({
  key,
  minCm,
  sizeCm,
  material,
});

const islandPieces: PieceInput[] = [
  box("plinth", [4, 0, 4], [72, 10, 182], dark),
  box("base", [0, 10, 0], [80, 5, 190], oak),
  box("spine", [38, 15, 0], [4, 85, 190], pine),
  box("cap", [35, 100, 0], [10, 5, 190], oak),
  box("end_south", [0, 15, 186], [80, 75, 4], pine),
  box("end_north", [0, 15, 0], [80, 75, 4], pine),
];
const islandRegions: RegionInput[] = [];
const islandEffects: EffectInput[] = [];
const levels = [15, 53];
for (const [i, y] of levels.entries()) {
  const height = (levels[i + 1] ?? 90) - y - 3;
  for (const west of [true, false]) {
    const key = `${west ? "west" : "east"}_${i}`;
    islandPieces.push(
      box(`${key}_board`, [west ? 0 : 42, y, 4], [38, 3, 182], oak),
      box(`${key}_rail`, [west ? 0 : 78, y + 3, 4], [2, 3, 182], gold),
    );
    islandRegions.push({
      id: key,
      kind: "box",
      role: "storage_volume",
      support: true,
      positionCm: west ? [3, y + 3, 4] : [77, y + 3, 186],
      sizeCm: [182, 34, height],
      frame: { up: "+y", front: west ? "-x" : "+x" },
    });
  }
}
for (const [id, positionCm, quarterTurns] of [
  ["south_end", [0, 15, 190], [0, 0, 0]],
  ["north_end", [80, 15, 0], [0, 2, 0]],
] as const) {
  islandRegions.push({
    id,
    positionCm,
    quarterTurns,
    kind: "planar_region",
    role: "exterior_surface",
    sizeCm: [80, 75],
    stepCm: 1,
  });
  islandEffects.push(
    {
      region: id,
      use: "detailing.text",
      parameters: {
        text: "DEALS",
        color: cream,
        scale: 2,
        origin_cm: [11, 40],
      },
    },
    {
      region: id,
      use: "detailing.pattern",
      parameters: {
        kind: "fill",
        color: gold,
        rect_cm: [8, 24, 72, 29],
      },
    },
  );
}

export const promotionIsland = model({
  key: "promotion_island",
  pieces: islandPieces,
  regions: islandRegions,
  effects: islandEffects,
});

// Coordinates are local to the checkout. The tray fits behind the belt and its guides.
export const impulseTray = model({
  key: "impulse_tray",
  pieces: [
    box("tray", [0, 0, 0], [60, 3, 13], pine),
    box("back", [0, 3, 0], [60, 12, 1], pine),
    box("front", [0, 3, 12], [60, 3, 1], gold),
    box("left", [0, 3, 1], [1, 6, 11], pine),
    box("right", [59, 3, 1], [1, 6, 11], pine),
  ],
  regions: [
    {
      id: "cans",
      kind: "box",
      role: "storage_volume",
      support: true,
      positionCm: [1, 3, 12],
      sizeCm: [58, 11, 12],
      frame: { up: "+y", front: "+z" },
    },
  ],
});

export const receiptRoll = model({
  key: "receipt_roll",
  pieces: [
    box("paper_base", [1, 0, 1], [7, 1, 5], cream),
    box("paper_body", [1, 1, 0], [7, 5, 7], cream),
    box("paper_crown", [1, 6, 1], [7, 1, 5], cream),
    box("spindle", [0, 2, 2], [1, 3, 3], "#987553"),
    box("paper_tail", [2, 0, 6], [5, 1, 6], cream),
  ],
});
