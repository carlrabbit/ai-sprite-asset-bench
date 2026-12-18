// A worker holds a shipping case with both hands: the case lifts, comes forward and yaws a little,
// and both hand frames follow its two side grips for the whole clip.
import {
  animation,
  composePose,
  composition,
  configure,
  follow,
  instance,
  jointRig,
  type KeyInput,
  type Pose,
  physicalAsset,
  rotate,
  translate,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { humanoidRig, worker } from "../../library/model/humanoid/rig";
import { stockBox } from "../../library/model/shipping_case/model";

export { review } from "../motion_reference/profiles";
export { worker };

/** The case's middle, relative to its root corner (m). */
const MIDDLE: Vec3 = [0.2, 0.15, 0.15];
export const CASE_AT: Vec3 = [-0.2, 0.91, 0.25];
export const LIFT: Pose = { position: [0, 0.1, 0.04], rotation: [0, 10, 0] };
export const DURATION = 2;

const caseRig = jointRig({
  key: "carried_case",
  joints: [["root", null, [0, 0, 0]]],
  anchors: [
    { name: "grip_left", bone: "root", position: [0.4, 0.15, 0.15] },
    { name: "grip_right", bone: "root", position: [0, 0.15, 0.15] },
  ],
});
export const carriedCase = physicalAsset({
  key: "carried_case",
  model: configure(stockBox, { mark: "UP" }),
  rig: caseRig,
});

/** Each hand's grip frame relative to its case anchor: palm on the side face, fingers forward. */
export const LEFT_OFFSET: Pose = {
  position: [0.02, 0, 0],
  rotation: [-90, 0, 90],
};
export const RIGHT_OFFSET: Pose = {
  position: [-0.02, 0, 0],
  rotation: [-90, 0, -90],
};

// eased up in one second and down in one; the turn is about the case's middle
const STEPS = 12;
const samples = Array.from({ length: STEPS * 2 + 1 }, (_, i) => {
  const t = i / STEPS;
  const u = t <= 1 ? t : 2 - t;
  const w = u * u * (3 - 2 * u);
  const yaw: Vec3 = [0, LIFT.rotation[1] * w, 0];
  const turned = composePose(
    { position: [0, 0, 0], rotation: yaw },
    { position: MIDDLE, rotation: [0, 0, 0] },
  ).position;
  const at: Vec3 = [
    LIFT.position[0] * w + MIDDLE[0] - turned[0],
    LIFT.position[1] * w + MIDDLE[1] - turned[1],
    LIFT.position[2] * w + MIDDLE[2] - turned[2],
  ];
  return { t, at, yaw };
});

export const liftCase = animation({
  key: "lift_case",
  contract: caseRig.contract,
  duration: DURATION,
  loop: false,
  tracks: [
    translate(
      "root",
      samples.map((s): KeyInput => [s.t, s.at]),
    ),
    rotate(
      "root",
      samples.map((s): KeyInput => [s.t, s.yaw]),
    ),
  ],
});

/** The head looks down at the case. */
export const lookDown = animation({
  key: "look_at_case",
  contract: humanoidRig.contract,
  duration: DURATION,
  loop: false,
  tracks: [rotate("head", [[0, [18, 0, 0]]])],
});

export const caseScene = composition({
  key: "shipping_case_lift",
  duration: DURATION,
  instances: [
    instance("actor", worker, { play: { animation: lookDown, start: 0 } }),
    instance("case", carriedCase, {
      position: CASE_AT,
      play: { animation: liftCase, start: 0 },
    }),
  ],
  constraints: [
    follow(
      "actor",
      "left_arm",
      { instance: "case", anchor: "grip_left" },
      0,
      DURATION,
      { anchor: "left_grip", offset: LEFT_OFFSET },
    ),
    follow(
      "actor",
      "right_arm",
      { instance: "case", anchor: "grip_right" },
      0,
      DURATION,
      { anchor: "right_grip", offset: RIGHT_OFFSET },
    ),
  ],
});
