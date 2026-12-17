// The worker's walk, breathing and run carried to two other rigs by explicit retargeting. Nothing
// is matched by name alone: every joint correspondence is listed, and the leg targets of the
// shorter figure are replaced by oriented targets scaled to its legs and shoes.
import {
  type AnimationDef,
  cyclePhase,
  orientedReach,
  type PoseKeyInput,
  type Replacement,
  type RigDef,
  retargetClip,
  sameJoints,
  type Track,
} from "ai-sprite-asset-bench/author";
import { SEGMENTS, type Segment } from "../../library/model/humanoid/parts";
import { HUMANOID_JOINTS, humanoidRig } from "../../library/model/humanoid/rig";
import { OFFSETS, pitch, run } from "../m0018/run";
import { breathe, walk } from "../motion_reference/humanoid";
import {
  COMPACT_JOINTS,
  COMPACT_SEGMENTS,
  compactWorker,
  SIDES,
  spineWorker,
} from "./rigs";

export { review } from "../motion_reference/profiles";
export { compactWorker, spineWorker };

const RAD = Math.PI / 180;
const at = (joints: typeof HUMANOID_JOINTS, name: string) => {
  const row = joints.find(([n]) => n === name);
  if (!row) throw new Error(`no joint '${name}'`);
  return row[2];
};

/** Thigh plus shin length of a figure, cm (sagittal). */
const legLength = (joints: typeof HUMANOID_JOINTS): number => {
  const [hip, knee, ankle] = ["left_thigh", "left_shin", "left_foot"].map((n) =>
    at(joints, n),
  ) as unknown as [number[], number[], number[]];
  const len = (a: readonly number[], b: readonly number[]) =>
    Math.hypot(
      (a[1] as number) - (b[1] as number),
      (a[2] as number) - (b[2] as number),
    );
  return len(hip, knee) + len(knee, ankle);
};
/** Compact over worker leg length: the one scale of the locomotion adaptation. */
export const LEG_RATIO = legLength(COMPACT_JOINTS) / legLength(HUMANOID_JOINTS);

/**
 * Ankle height (m) at which the lowest corner of a figure's shoe, pitched by `degrees`, touches
 * the ground.
 */
export function shoeSupport(
  segments: readonly Segment[],
  joints: typeof HUMANOID_JOINTS,
  degrees: number,
): number {
  const ankle = at(joints, "left_foot");
  const boxes = segments
    .filter((s) => s.key === "left_foot" || s.key === "left_toe")
    .flatMap((s) => s.boxes.map(([, box]) => box));
  const y = Math.min(...boxes.map((b) => b[1])) - ankle[1];
  const top = Math.max(...boxes.map((b) => b[4])) - ankle[1];
  const z = [
    Math.min(...boxes.map((b) => b[2])) - ankle[2],
    Math.max(...boxes.map((b) => b[5])) - ankle[2],
  ];
  const corners = [y, top].flatMap((cy) =>
    z.map((cz) => cy * Math.cos(degrees * RAD) - cz * Math.sin(degrees * RAD)),
  );
  return -Math.min(...corners) / 100;
}

const FOOT_X = (at(COMPACT_JOINTS, "left_foot")[0] as number) / 100;

/** The source leg targets rebuilt for the compact legs, with the foot's world pitch stated. */
function compactLegs(
  clip: AnimationDef,
  footPitch: (side: "left" | "right", time: number) => number,
): Replacement {
  const sides = SIDES.map((side) => {
    const source = (clip.tracks ?? []).find(
      (t) => t.property === "target" && t.target === `${side}_leg`,
    ) as Track;
    const keys = source.keys.map((k): PoseKeyInput => {
      const [, y, z] = k.value as readonly [number, number, number];
      const a = footPitch(side, k.time);
      const lift = y - shoeSupport(SEGMENTS, HUMANOID_JOINTS, a);
      return [
        k.time,
        [
          side === "left" ? FOOT_X : -FOOT_X,
          shoeSupport(COMPACT_SEGMENTS, COMPACT_JOINTS, a) + LEG_RATIO * lift,
          LEG_RATIO * z,
        ],
        [a, 0, 0],
      ];
    });
    return orientedReach(`${side}_leg`, "asset", keys);
  });
  return {
    channels: SIDES.flatMap((side) => [
      { property: "target" as const, target: `${side}_leg` },
      { property: "rotate" as const, target: `${side}_foot` },
    ]),
    tracks: sides,
    rationale:
      "shorter legs and smaller shoes: stride and lift scale with leg length, ankle height follows the target shoe's own support under the same foot pitch",
  };
}

const worker = sameJoints(HUMANOID_JOINTS.map(([name]) => name));
const pelvisScale = [LEG_RATIO, LEG_RATIO, LEG_RATIO] as const;

const compact = (
  key: string,
  clip: AnimationDef,
  footPitch: (side: "left" | "right", time: number) => number,
): AnimationDef =>
  retargetClip({
    key,
    clip,
    source: humanoidRig,
    target: compactWorker.rig as RigDef,
    joints: worker,
    translations: { pelvis: { scale: pelvisScale } },
    replace: [compactLegs(clip, footPitch)],
  });

export const compactWalk = compact("compact_walk", walk, () => 0);
export const compactRun = compact("compact_run", run, (side, time) =>
  pitch(cyclePhase(time / run.duration + OFFSETS[side])),
);

/** The source lower spine's turn, shared by two serial spine joints. */
const spine = {
  ...worker,
  lower_spine: {
    split: [
      { to: "lower_spine", weight: 0.5 },
      { to: "middle_spine", weight: 0.5 },
    ],
  },
};
// Same proportions: the walk's actor-space ankle targets are kept as they are.
export const spineWalk = retargetClip({
  key: "spine_walk",
  clip: walk,
  source: humanoidRig,
  target: spineWorker.rig as RigDef,
  joints: spine,
  translations: { pelvis: { scale: [1, 1, 1] } },
  chains: {
    left_leg: { to: "left_leg", intent: "external" },
    right_leg: { to: "right_leg", intent: "external" },
  },
});
export const spineBreathe = retargetClip({
  key: "spine_breathe",
  clip: breathe,
  source: humanoidRig,
  target: spineWorker.rig as RigDef,
  joints: spine,
});
