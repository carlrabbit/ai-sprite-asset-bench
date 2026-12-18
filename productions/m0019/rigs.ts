// The two retargeting targets of the worker, as ordinary authored assets: a smaller, differently
// proportioned figure with the same joint hierarchy (its own concrete rig and contract), and the
// worker's proportions with one more spine joint. Neither rig is matched to the worker by name;
// the retargeting maps state every correspondence.
import {
  configure,
  type JointRow,
  jointRig,
  physicalAsset,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { figureModel } from "../../library/model/humanoid/model";
import {
  type Box,
  SEGMENTS,
  type Segment,
} from "../../library/model/humanoid/parts";
import { HUMANOID_JOINTS } from "../../library/model/humanoid/rig";

export const SIDES = ["left", "right"] as const;

// ---- compact proportions -----------------------------------------------------------------------

type Knots = readonly (readonly [number, number])[];
/** Source height to compact height (cm), piecewise linear between joint rest heights. */
const BODY_Y: Knots = [
  [0, 0],
  [9, 8],
  [47, 42],
  [88, 78],
  [102, 91],
  [124, 112],
  [145, 132],
  [153, 140],
  [177, 164],
];
const ARM_Y: Knots = [
  [74, 68],
  [88, 81],
  [114, 104],
  [142, 129],
  [146, 133],
];
export const WIDTH_SCALE = 0.9;
export const SHOE_SCALE = 0.9;

const piecewise = (knots: Knots, y: number): number => {
  let i = 1;
  while (i < knots.length - 1 && y > (knots[i] as [number, number])[0]) i++;
  const [a0, b0] = knots[i - 1] as readonly [number, number];
  const [a1, b1] = knots[i] as readonly [number, number];
  return b0 + ((y - a0) * (b1 - b0)) / (a1 - a0);
};
const down = (v: number): number => Math.floor(v + 1e-9);
const up = (v: number): number => Math.ceil(v - 1e-9);

/** Every box remapped, rounded outward to whole centimeters so that joints keep their overlap. */
const compact = (s: Segment): Segment => {
  const y = /shoulder|arm|hand/.test(s.key) ? ARM_Y : BODY_Y;
  const z = /foot|toe/.test(s.key) ? SHOE_SCALE : 1;
  return {
    ...s,
    boxes: s.boxes.map(([paint, [x0, y0, z0, x1, y1, z1]]) => [
      paint,
      [
        down(x0 * WIDTH_SCALE),
        down(piecewise(y, y0)),
        down(z0 * z),
        up(x1 * WIDTH_SCALE),
        up(piecewise(y, y1)),
        up(z1 * z),
      ] as Box,
    ]),
  };
};
export const COMPACT_SEGMENTS: readonly Segment[] = SEGMENTS.map(compact);

const compactSide = (side: "left" | "right"): JointRow[] => {
  const s = side === "left" ? 1 : -1;
  const n = (name: string): string => `${side}_${name}`;
  return [
    [n("clavicle"), "chest", [6 * s, 126, 0]],
    [n("upper_arm"), n("clavicle"), [18 * s, 129, 0]],
    [n("forearm"), n("upper_arm"), [21 * s, 104, -2]],
    [n("hand"), n("forearm"), [20 * s, 81, 2]],
    [n("thigh"), "pelvis", [9 * s, 78, 0]],
    [n("shin"), n("thigh"), [9 * s, 42, 4]],
    [n("foot"), n("shin"), [9 * s, 8, 0]],
    [n("toe"), n("foot"), [9 * s, 4, 11]],
  ];
};
export const COMPACT_JOINTS: readonly JointRow[] = [
  ["root", null, [0, 0, 0]],
  ["pelvis", "root", [0, 78, 0]],
  ["lower_spine", "pelvis", [0, 91, 0]],
  ["chest", "lower_spine", [0, 112, 0]],
  ["neck", "chest", [0, 132, 0]],
  ["head", "neck", [0, 140, 0]],
  ...compactSide("left"),
  ...compactSide("right"),
];

// ---- structural variant ------------------------------------------------------------------------

/** The worker's joints with a middle spine between lower spine and chest. */
export const SPINE_JOINTS: readonly JointRow[] = HUMANOID_JOINTS.flatMap(
  (row): JointRow[] =>
    row[0] === "chest"
      ? [
          ["middle_spine", "lower_spine", [0, 113, 0]],
          ["chest", "middle_spine", row[2]],
        ]
      : [row],
);
export const SPINE_SEGMENTS: readonly Segment[] = SEGMENTS.flatMap(
  (s): Segment[] =>
    s.key === "waist"
      ? [
          { ...s, boxes: [["shirt", [-14, 96, -9, 14, 114, 10]]] },
          {
            ...s,
            key: "upper_waist",
            bone: "middle_spine",
            boxes: [["shirt", [-14, 112, -9, 14, 125, 10]]],
          },
        ]
      : [s],
);

// ---- rigs and assets ---------------------------------------------------------------------------

interface Proportions {
  readonly sole: Vec3;
  readonly toeTip: Vec3;
  readonly headLook: Vec3;
  readonly armPole: Vec3;
  readonly legPole: Vec3;
}

const figureRig = (key: string, joints: readonly JointRow[], p: Proportions) =>
  jointRig({
    key,
    joints,
    anchors: [
      ...SIDES.flatMap((side) => [
        { name: `${side}_grip`, bone: `${side}_hand` },
        {
          name: `${side}_wrist`,
          bone: `${side}_hand`,
          position: [0, 0, 0] as const,
        },
        {
          name: `${side}_ankle`,
          bone: `${side}_foot`,
          position: [0, 0, 0] as const,
        },
        { name: `${side}_sole`, bone: `${side}_foot`, position: p.sole },
        { name: `${side}_toe_tip`, bone: `${side}_toe`, position: p.toeTip },
      ]),
      { name: "head_look", bone: "head", position: p.headLook },
    ],
    chains: SIDES.flatMap((side) => {
      const s = side === "left" ? 1 : -1;
      return [
        {
          name: `${side}_arm`,
          root: `${side}_upper_arm`,
          end: `${side}_hand`,
          pole: [p.armPole[0] * s, p.armPole[1], p.armPole[2]] as const,
        },
        {
          name: `${side}_leg`,
          root: `${side}_thigh`,
          end: `${side}_foot`,
          pole: [p.legPole[0] * s, p.legPole[1], p.legPole[2]] as const,
        },
      ];
    }),
  });

const compactRig = figureRig("humanoid_compact", COMPACT_JOINTS, {
  sole: [0, -0.08, 0.036],
  toeTip: [0, -0.04, 0.08],
  headLook: [0, 0.09, 0.08],
  armPole: [0.4, 1.04, -0.3],
  legPole: [0.09, 0.42, 0.44],
});
const spineRig = figureRig("humanoid_spine", SPINE_JOINTS, {
  sole: [0, -0.09, 0.04],
  toeTip: [0, -0.04, 0.09],
  headLook: [0, 0.1, 0.09],
  armPole: [0.45, 1.15, -0.32],
  legPole: [0.1, 0.47, 0.48],
});

const bindings = (segments: readonly Segment[]) =>
  Object.fromEntries(segments.map((s) => [s.key, s.bone]));
const anchors = {
  left_grip: "left_hand:grip",
  right_grip: "right_hand:grip",
};

/** Plum shirt. */
export const compactWorker = physicalAsset({
  key: "compact_worker",
  model: configure(
    figureModel(COMPACT_SEGMENTS, {
      chest: {
        positionCm: [-17, 107, 11],
        sizeCm: [34, 25],
        badgeCm: [22, 13, 28, 18],
        placketCm: [16, 0, 18, 25],
      },
      leftGripCm: [20, 75, 4],
    }),
    { shirt: "#8A4F6B", trousers: "#3F4A55" },
  ),
  rig: compactRig,
  bindings: bindings(COMPACT_SEGMENTS),
  anchors,
});

/** Ochre shirt. */
export const spineWorker = physicalAsset({
  key: "spine_worker",
  model: configure(
    figureModel(SPINE_SEGMENTS, {
      chest: {
        positionCm: [-18, 119, 11],
        sizeCm: [36, 26],
        badgeCm: [23, 14, 30, 19],
        placketCm: [17, 0, 19, 26],
      },
      leftGripCm: [22, 82, 4],
    }),
    { shirt: "#B7743C" },
  ),
  rig: spineRig,
  bindings: bindings(SPINE_SEGMENTS),
  anchors,
});
