// Stationary grip: a turned worker with a turned chest brings the left hand's grip frame to a
// full target transform (position and rotation) and holds it; the contrast clip asks for a point
// two meters further forward, which no arm reaches.
import {
  animation,
  composePose,
  composition,
  easedPoseKeys,
  instance,
  orientedReach,
  type Pose,
  rotate,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { humanoidRig, worker } from "../../library/model/humanoid/rig";
import { review } from "../motion_reference/profiles";

export { review, worker };

export const CHEST_YAW = 12;
export const ACTOR_YAW = 30;
/** The authored hand frame relative to the wrist joint (m). */
export const HAND_GRIP: Pose = {
  position: [0, -0.06, 0.02],
  rotation: [0, 0, 0],
};
/** Desired wrist pose in the actor's asset space. */
export const WRIST_TARGET: Pose = {
  position: [0.24, 1.12, 0.34],
  rotation: [-35, 20, 15],
};
export const GRIP_TARGET = composePose(WRIST_TARGET, HAND_GRIP);
/** The grip where forward kinematics puts it with the chest turned: the reach starts there. */
export const GRIP_REST = composePose(
  { position: [0, 1.24, 0], rotation: [0, CHEST_YAW, 0] },
  { position: [0.22, 0.82 - 1.24, 0.04], rotation: [0, 0, 0] },
);

const chestKeys = [
  [0, [0, CHEST_YAW, 0]],
  [1, [0, CHEST_YAW, 0]],
] as const;

const gripClip = (key: string, target: Pose) =>
  animation({
    key,
    contract: humanoidRig.contract,
    duration: 1,
    loop: false,
    tracks: [
      rotate("chest", chestKeys),
      orientedReach(
        "left_arm",
        "asset",
        easedPoseKeys([
          [0, GRIP_REST.position, GRIP_REST.rotation],
          [0.6, target.position, target.rotation],
          [1, target.position, target.rotation],
        ]),
        { anchor: "left_grip" },
      ),
    ],
  });

export const grip = gripClip("oriented_grip", GRIP_TARGET);
const far: Vec3 = [
  GRIP_TARGET.position[0],
  GRIP_TARGET.position[1],
  GRIP_TARGET.position[2] + 2,
];
export const gripFar = gripClip("oriented_grip_unreachable", {
  position: far,
  rotation: GRIP_TARGET.rotation,
});

const scene = (key: string, clip: typeof grip) =>
  composition({
    key,
    duration: 1,
    instances: [
      instance("actor", worker, {
        rotation: [0, ACTOR_YAW, 0],
        play: { animation: clip, start: 0 },
      }),
    ],
  });
export const gripScene = scene("stationary_grip", grip);
export const gripFarScene = scene("stationary_grip_unreachable", gripFar);
