import {
  type JointRow,
  jointRig,
  physicalAsset,
} from "ai-sprite-asset-bench/author";
import { quadrupedBody } from "./model";
import { SEGMENTS } from "./parts";

const trunk: JointRow[] = [
  ["root", null, [0, 0, 0]],
  ["pelvis", "root", [0, 55, -26]],
  ["lower_spine", "pelvis", [0, 57, -12]],
  ["chest", "lower_spine", [0, 59, 15]],
  ["neck", "chest", [0, 61, 31]],
  ["head", "neck", [0, 67, 43]],
  ["jaw", "head", [0, 63, 49]],
  ["muzzle", "head", [0, 65, 56]],
  ["left_ear", "head", [7, 74, 43]],
  ["right_ear", "head", [-7, 74, 43]],
  ["tail_base", "pelvis", [0, 57, -39]],
  ["tail_mid", "tail_base", [0, 60, -53]],
  ["tail_tip", "tail_mid", [0, 66, -66]],
];

const legs = (side: "left" | "right"): JointRow[] => {
  const s = side === "left" ? 1 : -1;
  const n = (name: string): string => `${side}_${name}`;
  return [
    [n("scapula"), "chest", [7 * s, 60, 20]],
    [n("fore_upper"), n("scapula"), [9 * s, 59, 25]],
    [n("fore_lower"), n("fore_upper"), [9 * s, 35, 21]],
    [n("fore_paw"), n("fore_lower"), [9 * s, 6, 25]],
    [n("hind_thigh"), "pelvis", [10 * s, 55, -26]],
    [n("hind_shin"), n("hind_thigh"), [10 * s, 35, -13]],
    [n("hind_hock"), n("hind_shin"), [10 * s, 16, -28]],
    [n("hind_paw"), n("hind_hock"), [10 * s, 6, -22]],
  ];
};

export const QUADRUPED_JOINTS: readonly JointRow[] = [
  ...trunk,
  ...legs("left"),
  ...legs("right"),
];

const SIDES = ["left", "right"] as const;

/**
 * Forelegs reach with the paw joint. Hind legs reach with the hock: the last segment (hock to
 * paw) is authored, so that the sole stays level without solving a three-segment chain.
 */
export const quadrupedRig = jointRig({
  key: "quadruped_reference",
  joints: QUADRUPED_JOINTS,
  anchors: [
    ...SIDES.flatMap((side) => [
      {
        name: `${side}_fore_sole`,
        bone: `${side}_fore_paw`,
        position: [0, -0.06, 0.02] as const,
      },
      {
        name: `${side}_hind_sole`,
        bone: `${side}_hind_paw`,
        position: [0, -0.06, 0.02] as const,
      },
    ]),
    { name: "nose", bone: "muzzle", position: [0, 0, 0.08] },
  ],
  chains: SIDES.flatMap((side) => {
    const s = side === "left" ? 1 : -1;
    return [
      {
        name: `${side}_foreleg`,
        root: `${side}_fore_upper`,
        end: `${side}_fore_paw`,
        pole: [0.09 * s, 0.34, -0.08] as const,
      },
      {
        name: `${side}_hindleg`,
        root: `${side}_hind_thigh`,
        end: `${side}_hind_hock`,
        pole: [0.1 * s, 0.35, 0.07] as const,
      },
    ];
  }),
});

export const quadrupedBindings: Readonly<Record<string, string>> =
  Object.fromEntries(SEGMENTS.map((s) => [s.key, s.bone]));

export const dog = physicalAsset({
  key: "dog",
  model: quadrupedBody,
  rig: quadrupedRig,
  bindings: quadrupedBindings,
});
