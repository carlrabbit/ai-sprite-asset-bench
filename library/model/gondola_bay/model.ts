import { defineModel, integer, string } from "ai-sprite-asset-bench/author";

type Vec = [number, number, number];
const part = (key: string, minCm: Vec, sizeCm: Vec, material: string) => ({
  key,
  minCm,
  sizeCm,
  material,
});
const decks = [
  { y: 15, reach: 39 },
  { y: 52, reach: 37 },
  { y: 88, reach: 34 },
  { y: 124, reach: 30 },
];
export const asset = defineModel(
  {
    width_cm: integer({ default: 100, min: 80, max: 125 }),
    steel: string({ default: "#586256" }),
    deck: string({ default: "#D1CCB8" }),
    rail: string({ default: "#577668" }),
  },
  ({ width_cm: w, steel, deck, rail }) => ({
    pieces: [
      part("kick", [2, 0, 4], [w - 4, 10, 72], steel),
      part("spine", [4, 10, 38], [w - 8, 150, 4], "#888B79"),
      part("post_left", [0, 10, 36], [4, 154, 8], steel),
      part("post_right", [w - 4, 10, 36], [4, 154, 8], steel),
      part("top_cap", [0, 160, 36], [w, 4, 8], steel),
      ...decks.flatMap(({ y, reach }, i) => {
        const front = 40 + reach,
          back = 40 - reach;
        return [
          part(`front_board_${i}`, [0, y - 3, 42], [w, 3, front - 42], deck),
          part(`back_board_${i}`, [0, y - 3, back], [w, 3, 38 - back], deck),
          part(`front_rail_${i}`, [0, y - 2, front - 2], [w, 4, 2], rail),
          part(`back_rail_${i}`, [0, y - 2, back], [w, 4, 2], rail),
          ...[5, w - 10].flatMap((x, j) => [
            part(`front_bracket_${i}_${j}`, [x, y - 8, 42], [5, 5, 16], steel),
            part(`back_bracket_${i}_${j}`, [x, y - 8, 22], [5, 5, 16], steel),
          ]),
        ];
      }),
    ],
    regions: [
      ...decks.flatMap(({ y, reach }, i) => {
        const height = (decks[i + 1]?.y ?? 161) - y - 8;
        return [
          {
            id: `front_${i}`,
            kind: "box" as const,
            role: "storage_volume",
            positionCm: [4, y, 38 + reach] as Vec,
            frame: { up: "+y", front: "+z" } as const,
            sizeCm: [w - 8, reach - 6, height] as Vec,
            support: true,
          },
          {
            id: `back_${i}`,
            kind: "box" as const,
            role: "storage_volume",
            positionCm: [w - 4, y, 42 - reach] as Vec,
            frame: { up: "+y", front: "-z" } as const,
            sizeCm: [w - 8, reach - 6, height] as Vec,
            support: true,
          },
          {
            id: `price_front_${i}`,
            kind: "planar_region" as const,
            role: "exterior_surface",
            positionCm: [0, y - 2, 40 + reach] as Vec,
            sizeCm: [w, 4] as [number, number],
            stepCm: 1 as const,
          },
          {
            id: `price_back_${i}`,
            kind: "planar_region" as const,
            role: "exterior_surface",
            positionCm: [w, y - 2, 40 - reach] as Vec,
            quarterTurns: [0, 2, 0] as Vec,
            sizeCm: [w, 4] as [number, number],
            stepCm: 1 as const,
          },
        ];
      }),
      {
        id: "peg_front",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [4, 17, 42],
        sizeCm: [w - 8, 141],
        stepCm: 1,
      },
      {
        id: "peg_back",
        kind: "planar_region",
        role: "exterior_surface",
        positionCm: [w - 4, 17, 38],
        quarterTurns: [0, 2, 0],
        sizeCm: [w - 8, 141],
        stepCm: 1,
      },
    ],
    effects: [
      ...["peg_front", "peg_back"].map((region) => ({
        region,
        use: "detailing.pattern",
        parameters: {
          kind: "rows",
          rows: [
            "X     ",
            "X     ",
            "      ",
            "      ",
            "      ",
            "      ",
            "      ",
          ].map((row) =>
            row
              .replaceAll(" ", ".")
              .repeat(Math.ceil((w - 8) / 6))
              .slice(0, w - 8),
          ),
          symbols: { X: "#5F675A" },
        },
      })),
      ...decks.flatMap((_, i) =>
        ["front", "back"].map((side) => ({
          region: `price_${side}_${i}`,
          use: "detailing.pattern",
          parameters: {
            kind: "stripes",
            width_cm: 8,
            period_cm: 24,
            color: "#E3D6AC",
          },
        })),
      ),
    ],
  }),
);
