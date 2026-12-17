/**
 * The humanoid's body as data: one component per bone segment and partition, boxes in the rest
 * coordinates of the whole figure (cm, +X anatomical left, +Y up, +Z forward, soles at y = 0).
 * Segments overlap a few centimeters at the joints so that rotation does not open gaps.
 */

/** Half-open box [x0, y0, z0, x1, y1, z1]. */
export type Box = readonly [number, number, number, number, number, number];
export type Paint =
  | "skin"
  | "hair"
  | "shirt"
  | "sleeve"
  | "trousers"
  | "belt"
  | "shoe"
  | "sole"
  | "eye";
export interface Segment {
  readonly key: string;
  readonly bone: string;
  readonly partition: "body" | "hair" | "shirt" | "trousers" | "shoes";
  /** One entry per paint. */
  readonly boxes: readonly (readonly [Paint, Box])[];
}

/** The same box on the anatomical right side. */
const mirrored = ([x0, y0, z0, x1, y1, z1]: Box): Box => [
  -x1,
  y0,
  z0,
  -x0,
  y1,
  z1,
];

const sides = (
  key: string,
  bone: string,
  partition: Segment["partition"],
  left: readonly (readonly [Paint, Box])[],
): Segment[] => [
  { key: `left_${key}`, bone: `left_${bone}`, partition, boxes: left },
  {
    key: `right_${key}`,
    bone: `right_${bone}`,
    partition,
    boxes: left.map(([paint, box]) => [paint, mirrored(box)] as const),
  },
];

export const SEGMENTS: readonly Segment[] = [
  {
    key: "pelvis",
    bone: "pelvis",
    partition: "trousers",
    boxes: [
      ["trousers", [-15, 81, -10, 15, 99, 9]],
      ["belt", [-16, 91, -11, 16, 96, 11]],
    ],
  },
  {
    key: "waist",
    bone: "lower_spine",
    partition: "shirt",
    boxes: [["shirt", [-14, 96, -9, 14, 125, 10]]],
  },
  {
    key: "chest",
    bone: "chest",
    partition: "shirt",
    boxes: [["shirt", [-18, 119, -11, 18, 145, 11]]],
  },
  {
    key: "neck",
    bone: "neck",
    partition: "body",
    boxes: [["skin", [-5, 143, -5, 5, 155, 5]]],
  },
  {
    key: "head",
    bone: "head",
    partition: "body",
    boxes: [
      ["skin", [-9, 151, -9, 9, 175, 10]],
      ["skin", [-2, 158, 10, 2, 162, 13]],
      ["eye", [3, 163, 10, 6, 166, 11]],
      ["eye", [-6, 163, 10, -3, 166, 11]],
    ],
  },
  {
    key: "hair",
    bone: "head",
    partition: "hair",
    boxes: [
      ["hair", [-10, 170, -10, 10, 177, 11]],
      ["hair", [-10, 158, -11, 10, 171, -7]],
    ],
  },
  ...sides("shoulder", "upper_arm", "shirt", [
    ["shirt", [17, 130, -5, 27, 146, 5]],
  ]),
  ...sides("arm", "upper_arm", "shirt", [
    ["sleeve", [19, 113, -6, 28, 131, 3]],
  ]),
  ...sides("forearm", "forearm", "shirt", [
    ["sleeve", [20, 101, -5, 27, 116, 2]],
    ["sleeve", [19, 87, -2, 25, 102, 5]],
  ]),
  ...sides("hand", "hand", "body", [["skin", [18, 74, -1, 26, 88, 6]]]),
  ...sides("thigh", "thigh", "trousers", [
    ["trousers", [2, 68, -7, 16, 90, 8]],
    ["trousers", [4, 46, -3, 15, 69, 10]],
  ]),
  ...sides("shin", "shin", "trousers", [
    ["trousers", [5, 28, -1, 15, 49, 10]],
    ["trousers", [6, 11, -4, 14, 29, 6]],
  ]),
  ...sides("foot", "foot", "shoes", [
    ["shoe", [5, 2, -6, 15, 12, 13]],
    ["sole", [5, 0, -6, 15, 2, 13]],
  ]),
  ...sides("toe", "toe", "shoes", [
    ["shoe", [5, 2, 13, 15, 7, 21]],
    ["sole", [5, 0, 13, 15, 2, 21]],
  ]),
];
