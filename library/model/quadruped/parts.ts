/**
 * A dog-like quadruped as data: boxes in the rest coordinates of the whole animal (cm, +X
 * anatomical left, +Y up, +Z forward, paws at y = 0), one component per bone segment.
 */

/** Half-open box [x0, y0, z0, x1, y1, z1]. */
export type Box = readonly [number, number, number, number, number, number];
export type Paint = "coat" | "cream" | "dark" | "collar";
export interface Segment {
  readonly key: string;
  readonly bone: string;
  readonly partition: "body" | "coating" | "collar";
  readonly boxes: readonly (readonly [Paint, Box])[];
}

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
  left: readonly (readonly [Paint, Box])[],
): Segment[] => [
  { key: `left_${key}`, bone: `left_${bone}`, partition: "body", boxes: left },
  {
    key: `right_${key}`,
    bone: `right_${bone}`,
    partition: "body",
    boxes: left.map(([paint, box]) => [paint, mirrored(box)] as const),
  },
];

const coat = (key: string, bone: string, ...boxes: Box[]): Segment => ({
  key,
  bone,
  partition: "body",
  boxes: boxes.map((b) => ["coat", b] as const),
});

export const SEGMENTS: readonly Segment[] = [
  coat("hips", "pelvis", [-12, 43, -39, 12, 64, -13]),
  coat("waist", "lower_spine", [-9, 45, -17, 9, 63, 5]),
  coat("ribcage", "chest", [-14, 38, -2, 14, 66, 30]),
  {
    key: "bib",
    bone: "chest",
    partition: "coating",
    boxes: [["cream", [-8, 39, 30, 8, 56, 32]]],
  },
  coat("neck", "neck", [-10, 52, 23, 10, 70, 35], [-7, 58, 33, 7, 74, 44]),
  {
    key: "head",
    bone: "head",
    partition: "body",
    boxes: [
      ["coat", [-10, 57, 37, 10, 76, 55]],
      ["dark", [3, 68, 55, 6, 71, 56]],
      ["dark", [-6, 68, 55, -3, 71, 56]],
    ],
  },
  {
    key: "snout",
    bone: "muzzle",
    partition: "coating",
    boxes: [
      ["cream", [-7, 61, 55, 7, 68, 64]],
      ["dark", [-3, 65, 64, 3, 69, 66]],
    ],
  },
  {
    key: "jaw",
    bone: "jaw",
    partition: "coating",
    boxes: [["cream", [-5, 57, 50, 5, 61, 62]]],
  },
  ...sides("ear", "ear", [["coat", [5, 75, 40, 9, 84, 45]]]),
  coat("tail_base", "tail_base", [-4, 54, -54, 4, 61, -38]),
  coat("tail_mid", "tail_mid", [-3, 57, -67, 3, 63, -52]),
  coat("tail_tip", "tail_tip", [-2, 62, -73, 2, 68, -65]),
  ...sides("scapula", "scapula", [["coat", [5, 54, 16, 12, 63, 27]]]),
  ...sides("fore_upper", "fore_upper", [
    ["coat", [6, 44, 18, 15, 61, 28]],
    ["coat", [7, 33, 17, 13, 46, 25]],
  ]),
  ...sides("fore_lower", "fore_lower", [
    ["coat", [6, 18, 19, 12, 37, 25]],
    ["coat", [7, 6, 22, 11, 19, 27]],
  ]),
  ...sides("fore_paw", "fore_paw", [["coat", [5, 0, 21, 13, 8, 32]]]),
  ...sides("thigh", "hind_thigh", [
    ["coat", [5, 44, -32, 16, 60, -19]],
    ["coat", [6, 33, -21, 14, 46, -10]],
  ]),
  ...sides("shin", "hind_shin", [
    ["coat", [6, 24, -22, 13, 37, -11]],
    ["coat", [7, 15, -30, 12, 25, -18]],
  ]),
  ...sides("hock", "hind_hock", [["coat", [8, 6, -28, 12, 17, -22]]]),
  ...sides("hind_paw", "hind_paw", [["coat", [6, 0, -26, 14, 8, -15]]]),
  {
    key: "collar",
    bone: "neck",
    partition: "collar",
    boxes: [["collar", [-11, 55, 27, 11, 72, 30]]],
  },
];
