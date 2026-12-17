import {
  configure,
  type JointRow,
  jointRig,
  physicalAsset,
} from "ai-sprite-asset-bench/author";
import { humanoidBody } from "./model";
import { SEGMENTS } from "./parts";

const trunk: JointRow[] = [
  ["root", null, [0, 0, 0]],
  ["pelvis", "root", [0, 88, 0]],
  ["lower_spine", "pelvis", [0, 102, 0]],
  ["chest", "lower_spine", [0, 124, 0]],
  ["neck", "chest", [0, 145, 0]],
  ["head", "neck", [0, 153, 0]],
];

const limbs = (side: "left" | "right"): JointRow[] => {
  const s = side === "left" ? 1 : -1;
  const n = (name: string): string => `${side}_${name}`;
  return [
    [n("clavicle"), "chest", [6 * s, 139, 0]],
    [n("upper_arm"), n("clavicle"), [20 * s, 142, 0]],
    [n("forearm"), n("upper_arm"), [24 * s, 114, -2]],
    [n("hand"), n("forearm"), [22 * s, 88, 2]],
    [n("thigh"), "pelvis", [10 * s, 88, 0]],
    [n("shin"), n("thigh"), [10 * s, 47, 5]],
    [n("foot"), n("shin"), [10 * s, 9, 0]],
    [n("toe"), n("foot"), [10 * s, 4, 12]],
  ];
};

export const HUMANOID_JOINTS: readonly JointRow[] = [
  ...trunk,
  ...limbs("left"),
  ...limbs("right"),
];

const SIDES = ["left", "right"] as const;

export const humanoidRig = jointRig({
  key: "humanoid_reference",
  joints: HUMANOID_JOINTS,
  anchors: [
    ...SIDES.flatMap((side) => [
      // filled from the hand's authored grip frame by the physical asset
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
      {
        name: `${side}_sole`,
        bone: `${side}_foot`,
        position: [0, -0.09, 0.04] as const,
      },
      {
        name: `${side}_toe_tip`,
        bone: `${side}_toe`,
        position: [0, -0.04, 0.09] as const,
      },
    ]),
    { name: "head_look", bone: "head", position: [0, 0.1, 0.09] },
  ],
  chains: SIDES.flatMap((side) => {
    const s = side === "left" ? 1 : -1;
    return [
      {
        name: `${side}_arm`,
        root: `${side}_upper_arm`,
        end: `${side}_hand`,
        pole: [0.45 * s, 1.15, -0.32] as const,
      },
      {
        name: `${side}_leg`,
        root: `${side}_thigh`,
        end: `${side}_foot`,
        pole: [0.1 * s, 0.47, 0.48] as const,
      },
    ];
  }),
});

export const humanoidBindings: Readonly<Record<string, string>> =
  Object.fromEntries(SEGMENTS.map((s) => [s.key, s.bone]));

export const humanoidAnchors: Readonly<Record<string, string>> = {
  left_grip: "left_hand:grip",
  right_grip: "right_hand:grip",
};

/** Green work shirt. */
export const worker = physicalAsset({
  key: "worker",
  model: humanoidBody,
  rig: humanoidRig,
  bindings: humanoidBindings,
  anchors: humanoidAnchors,
});

/** The same rig and clips with a navy jacket, short sleeves and lighter shoes. */
export const visitor = physicalAsset({
  key: "visitor",
  model: configure(humanoidBody, {
    shirt: "#3E5978",
    sleeves: "short",
    shoe: "#8A6A4A",
    trousers: "#55524C",
    badge: "#D8E6F0",
  }),
  rig: humanoidRig,
  bindings: humanoidBindings,
  anchors: humanoidAnchors,
});
