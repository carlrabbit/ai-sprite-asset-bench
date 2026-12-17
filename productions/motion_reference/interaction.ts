// A worker crouches, takes the cupboard's handle with the left hand, pulls the leaf to 35 degrees
// while the wrist follows the handle, lets go and stands up. Both feet stay planted.

import {
  animation,
  composition,
  easedKeys,
  follow,
  instance,
  type KeyInput,
  plant,
  reach,
  rotate,
  translate,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { cabinet } from "../../library/model/cupboard/rig";
import { humanoidRig, worker } from "../../library/model/humanoid/rig";
import { open35 } from "./doors";
import { LEG, levelFoot } from "./humanoid";

export { review } from "./profiles";
export { cabinet, open35, worker };

export const DURATION = 2.4;
export const ACTOR_AT: Vec3 = [-0.46, 0, 0.16];
export const CABINET_AT: Vec3 = [0, 0, 0.72];
/** The cabinet's door clip starts here, when the hand has arrived. */
export const PULL_START = 0.75;
export const FOLLOW: readonly [number, number] = [0.75, 1.55];
/** Wrist contact relative to the hinge (cabinet frame, m): along the leaf and in front of it. */
const ALONG = 0.66;
const OUT = 0.075;

/**
 * The wrist contact with the leaf opened by `degrees`, in the actor's asset space. The cabinet is
 * turned to face the actor, so its local X and Z are mirrored in the scene.
 */
export function wristAt(degrees: number): Vec3 {
  const a = (-degrees * Math.PI) / 180;
  const x = -0.36 + ALONG * Math.cos(a) + OUT * Math.sin(a);
  const z = 0.225 - ALONG * Math.sin(a) + OUT * Math.cos(a);
  return [
    CABINET_AT[0] - x - ACTOR_AT[0],
    0.8,
    CABINET_AT[2] - z - ACTOR_AT[2],
  ];
}

const crouch: readonly KeyInput[] = easedKeys([
  [0, [0, 0, 0]],
  [0.25, [0, -0.09, 0]],
  [0.45, [0, -0.2, 0]],
  [1.75, [0, -0.2, 0]],
  [DURATION, [0, 0, 0]],
]);

const feet = (["left", "right"] as const).map((side) =>
  rotate(
    `${side}_foot`,
    crouch.map(
      ([t, v]): KeyInput => [
        t,
        [levelFoot(v[1], [LEG.ankle[0], LEG.ankle[1]]), 0, 0],
      ],
    ),
  ),
);

export const openCupboard = animation({
  key: "open_cupboard",
  contract: humanoidRig.contract,
  duration: DURATION,
  loop: false,
  tracks: [
    translate("pelvis", crouch),
    ...feet,
    reach(
      "left_arm",
      "asset",
      easedKeys([
        [0, [0.22, 0.88, 0.02]],
        [0.25, [0.22, 0.79, 0.02]],
        [0.45, [0.22, 0.7, 0.08]],
        [PULL_START, wristAt(0)],
        [1.15, wristAt(17.5)],
        [FOLLOW[1], wristAt(35)],
        [1.75, [0.23, 0.71, 0.04]],
        [DURATION, [0.22, 0.88, 0.02]],
      ]),
    ),
    rotate(
      "head",
      easedKeys([
        [0, [0, 0, 0]],
        [0.45, [32, 28, 0]],
        [1.75, [28, 20, 0]],
        [DURATION, [0, 0, 0]],
      ]),
    ),
    rotate(
      "right_forearm",
      easedKeys([
        [0, [0, 0, 0]],
        [0.45, [-18, 0, 0]],
        [1.75, [-18, 0, 0]],
        [DURATION, [0, 0, 0]],
      ]),
    ),
  ],
  events: [
    { time: PULL_START, name: "grip" },
    { time: FOLLOW[1], name: "release" },
  ],
});

export const openCupboardScene = composition({
  key: "cupboard_interaction",
  duration: DURATION,
  instances: [
    instance("actor", worker, {
      position: ACTOR_AT,
      play: { animation: openCupboard, start: 0 },
    }),
    instance("cabinet", cabinet, {
      position: CABINET_AT,
      rotation: [0, 180, 0],
      play: { animation: open35, start: PULL_START },
    }),
  ],
  constraints: [
    follow(
      "actor",
      "left_arm",
      { instance: "cabinet", anchor: "wrist_contact" },
      FOLLOW[0],
      FOLLOW[1],
    ),
    plant("actor", "left_leg", 0, DURATION),
    plant("actor", "right_leg", 0, DURATION),
  ],
});
