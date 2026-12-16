import { model } from "ai-sprite-asset-bench/author";

type Cm3 = [number, number, number];

/** Large vertical wall fields use the 10 cm grid; a thin 1 cm strip preserves exact odd heights. */
const verticalPanel = (
  key: string,
  minCm: Cm3,
  sizeCm: Cm3,
  material: string,
) => {
  const [x, y, z] = minCm;
  const [width, height, depth] = sizeCm;
  const coarseHeight = Math.floor(height / 10) * 10;
  return [
    ...(coarseHeight > 0
      ? [
          {
            key: `${key}_field`,
            minCm: [x, y, z] as Cm3,
            sizeCm: [width, coarseHeight, depth] as Cm3,
            material,
            cellCm: 10 as const,
          },
        ]
      : []),
    ...(coarseHeight < height
      ? [
          {
            key: `${key}_top`,
            minCm: [x, y + coarseHeight, z] as Cm3,
            sizeCm: [width, height - coarseHeight, depth] as Cm3,
            material,
            cellCm: 1 as const,
          },
        ]
      : []),
  ];
};

const shellPieces = [
  ...verticalPanel("west_wall", [0, 0, 0], [20, 325, 800], "#D8D1BF"),
  ...verticalPanel("east_wall", [980, 0, 0], [20, 325, 800], "#D8D1BF"),
  ...verticalPanel("rear_wall_west", [20, 0, 0], [730, 325, 20], "#D8D1BF"),
  ...verticalPanel("rear_wall_east", [920, 0, 0], [60, 325, 20], "#D8D1BF"),
  ...verticalPanel("rear_door_head", [750, 230, 0], [170, 95, 20], "#D8D1BF"),
  {
    key: "rear_door_leaf_parked",
    minCm: [920, 0, 5] as [number, number, number],
    sizeCm: [6, 220, 4] as [number, number, number],
    material: "#315844",
  },
  {
    key: "rear_jamb_w",
    minCm: [748, 0, 0] as [number, number, number],
    sizeCm: [5, 230, 20] as [number, number, number],
    material: "#315844",
  },
  {
    key: "rear_jamb_e",
    minCm: [917, 0, 0] as [number, number, number],
    sizeCm: [5, 230, 20] as [number, number, number],
    material: "#315844",
  },
  ...verticalPanel("divider_west", [20, 0, 200], [730, 325, 20], "#C9C1AD"),
  ...verticalPanel("divider_east", [920, 0, 200], [60, 325, 20], "#C9C1AD"),
  ...verticalPanel("divider_head", [750, 220, 200], [170, 105, 20], "#C9C1AD"),
  {
    key: "divider_jamb_w",
    minCm: [748, 0, 200] as [number, number, number],
    sizeCm: [5, 220, 20] as [number, number, number],
    material: "#46534D",
  },
  {
    key: "divider_jamb_e",
    minCm: [917, 0, 200] as [number, number, number],
    sizeCm: [5, 220, 20] as [number, number, number],
    material: "#46534D",
  },
  {
    key: "divider_door_leaf_parked",
    minCm: [742, 0, 208] as [number, number, number],
    sizeCm: [6, 215, 4] as [number, number, number],
    material: "#46534D",
  },
  ...verticalPanel("front_west", [20, 0, 780], [70, 325, 20], "#315844"),
  ...verticalPanel(
    "front_between_windows",
    [330, 0, 780],
    [60, 325, 20],
    "#315844",
  ),
  ...verticalPanel("front_east", [630, 0, 780], [120, 325, 20], "#315844"),
  ...verticalPanel(
    "front_door_west_return",
    [750, 0, 780],
    [30, 325, 20],
    "#315844",
  ),
  ...verticalPanel("front_door_east", [940, 0, 780], [40, 325, 20], "#315844"),
  ...verticalPanel(
    "front_window_w_lower",
    [90, 0, 780],
    [240, 85, 20],
    "#D8D1BF",
  ),
  ...verticalPanel(
    "front_window_w_upper",
    [90, 247, 780],
    [240, 78, 20],
    "#D8D1BF",
  ),
  ...verticalPanel(
    "front_window_e_lower",
    [390, 0, 780],
    [240, 85, 20],
    "#D8D1BF",
  ),
  ...verticalPanel(
    "front_window_e_upper",
    [390, 247, 780],
    [240, 78, 20],
    "#D8D1BF",
  ),
  {
    key: "front_window_w_sill",
    minCm: [90, 85, 780] as [number, number, number],
    sizeCm: [240, 12, 20] as [number, number, number],
    material: "#C6BDA8",
  },
  {
    key: "front_window_w_head",
    minCm: [90, 235, 780] as [number, number, number],
    sizeCm: [240, 12, 20] as [number, number, number],
    material: "#C6BDA8",
  },
  {
    key: "front_window_w_jamb_l",
    minCm: [90, 97, 780] as [number, number, number],
    sizeCm: [8, 138, 20] as [number, number, number],
    material: "#C6BDA8",
  },
  {
    key: "front_window_w_jamb_r",
    minCm: [322, 97, 780] as [number, number, number],
    sizeCm: [8, 138, 20] as [number, number, number],
    material: "#C6BDA8",
  },
  {
    key: "front_window_e_sill",
    minCm: [390, 85, 780] as [number, number, number],
    sizeCm: [240, 12, 20] as [number, number, number],
    material: "#C6BDA8",
  },
  {
    key: "front_window_e_head",
    minCm: [390, 235, 780] as [number, number, number],
    sizeCm: [240, 12, 20] as [number, number, number],
    material: "#C6BDA8",
  },
  {
    key: "front_window_e_jamb_l",
    minCm: [390, 97, 780] as [number, number, number],
    sizeCm: [8, 138, 20] as [number, number, number],
    material: "#C6BDA8",
  },
  {
    key: "front_window_e_jamb_r",
    minCm: [622, 97, 780] as [number, number, number],
    sizeCm: [8, 138, 20] as [number, number, number],
    material: "#C6BDA8",
  },
  {
    key: "front_door_leaf_parked",
    minCm: [768, 0, 784] as [number, number, number],
    sizeCm: [6, 220, 4] as [number, number, number],
    material: "#264A37",
  },
  {
    key: "front_door_jamb_w",
    minCm: [775, 0, 780] as [number, number, number],
    sizeCm: [5, 230, 20] as [number, number, number],
    material: "#D0C8B6",
  },
  {
    key: "front_door_jamb_e",
    minCm: [940, 0, 780] as [number, number, number],
    sizeCm: [5, 230, 20] as [number, number, number],
    material: "#D0C8B6",
  },
  ...verticalPanel(
    "front_door_head",
    [780, 230, 780],
    [160, 95, 20],
    "#315844",
  ),
  {
    key: "front_awning",
    minCm: [70, 245, 795] as [number, number, number],
    sizeCm: [680, 12, 75] as [number, number, number],
    material: "#234B38",
  },
  ...[0, 1, 2, 3, 4, 5].map((i) => ({
    key: `awning_band_${i}`,
    minCm: [105 + i * 105, 245, 867] as [number, number, number],
    sizeCm: [45, 12, 4] as [number, number, number],
    material: "#EEE3CE",
  })),
  {
    key: "west_downpipe",
    minCm: [24, 0, 770] as [number, number, number],
    sizeCm: [7, 300, 7] as [number, number, number],
    material: "#46534D",
  },
];

const signboard = model({
  key: "fresh_signboard",
  pieces: [
    { key: "board", sizeCm: [420, 42, 18], material: "#234B38" },
    {
      key: "emblem_leaf_a",
      minCm: [25, 10, 18],
      sizeCm: [23, 15, 2],
      material: "#7F9B5E",
    },
    {
      key: "emblem_leaf_b",
      minCm: [39, 20, 18],
      sizeCm: [17, 18, 2],
      material: "#A8B66F",
    },
  ],
  regions: [
    {
      id: "face",
      kind: "planar_region",
      role: "signage_surface",
      positionCm: [0, 0, 18],
      sizeCm: [420, 42],
      stepCm: 1,
    },
  ],
  effects: [
    {
      region: "face",
      use: "detailing.text",
      parameters: {
        text: "FRESH",
        origin_cm: [70, 10],
        scale: 3,
        color: "#F4EBDD",
      },
    },
  ],
});

export const shell = model({
  key: "fresh_shell",
  pieces: shellPieces,
  regions: [
    {
      id: "entry_opening",
      kind: "box",
      role: "opening_volume",
      positionCm: [780, 0, 780],
      sizeCm: [160, 20, 230],
    },
    {
      id: "delivery_opening",
      kind: "box",
      role: "opening_volume",
      positionCm: [750, 0, 0],
      sizeCm: [170, 20, 230],
    },
  ],
  children: [{ key: "sign", use: signboard, positionCm: [240, 270, 800] }],
  intent: {
    purpose:
      "cream masonry grocery shell with open windows, parked flush door leaves, striped awning and mounted FRESH sign",
  },
});
