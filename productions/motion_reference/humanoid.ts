// Humanoid reference motions: a looping walk (leg IK with analytic foot compensation, arm and
// trunk FK), a right-hand reach and a breathing idle. Everything is generated from a few named
// numbers with the shared motion helpers; the keys are ordinary explicit tracks.

import {
  animation,
  cyclePhase,
  easedKeys,
  periodicKeys,
  pitchBetween,
  reach,
  rotate,
  type Step,
  stepBreakpoints,
  stepOffset,
  translate,
  twoBoneJoint,
  type YZ,
} from "ai-sprite-asset-bench/author";
import { humanoidRig } from "../../library/model/humanoid/rig";

export { visitor, worker } from "../../library/model/humanoid/rig";
export { review } from "./profiles";

const contract = humanoidRig.contract;
const TAU = 2 * Math.PI;

/** Rest joints in the sagittal plane (y, z), meters. */
export const LEG = {
  hip: [0.88, 0],
  knee: [0.47, 0.05],
  ankle: [0.09, 0],
  footX: 0.1,
} as const;
const UPPER = Math.hypot(LEG.hip[0] - LEG.knee[0], LEG.knee[1] - LEG.hip[1]);
const LOWER = Math.hypot(
  LEG.knee[0] - LEG.ankle[0],
  LEG.knee[1] - LEG.ankle[1],
);
const SHIN_REST: YZ = [LEG.ankle[0] - LEG.knee[0], LEG.ankle[1] - LEG.knee[1]];

/**
 * Foot rotation that keeps the sole level (plus `pitch`) while the two-bone leg reaches from a
 * hip displaced by `drop` to an ankle at `ankle`: the opposite of the shin's own rotation.
 */
export function levelFoot(drop: number, ankle: YZ, pitch = 0): number {
  const hip: YZ = [LEG.hip[0] + drop, LEG.hip[1]];
  const knee = twoBoneJoint(hip, ankle, UPPER, LOWER, 1);
  return pitch - pitchBetween(SHIN_REST, knee, ankle);
}

// ---- walk -------------------------------------------------------------------------------------

export const WALK_DURATION = 1;
export const WALK_STEP: Step = { duty: 0.62, halfStroke: 0.2, lift: 0.1 };
export const WALK_OFFSETS = { left: 0, right: 0.5 } as const;
const walkSampling = {
  samples: 24,
  breakpoints: Object.values(WALK_OFFSETS).flatMap((o) =>
    stepBreakpoints(WALK_STEP.duty, o),
  ),
};
const walkDrop = (p: number): number => -0.05 + 0.008 * Math.cos(2 * TAU * p);
const walkKeys = (value: (p: number) => readonly [number, number, number]) =>
  periodicKeys(WALK_DURATION, walkSampling, value);

const walkSide = (side: "left" | "right") => {
  const x = side === "left" ? LEG.footX : -LEG.footX;
  const phaseOf = (p: number): number => cyclePhase(p + WALK_OFFSETS[side]);
  const ankle = (p: number): YZ => {
    const [dy, dz] = stepOffset(phaseOf(p), WALK_STEP);
    return [LEG.ankle[0] + dy, LEG.ankle[1] + dz];
  };
  return [
    reach(
      `${side}_leg`,
      "asset",
      walkKeys((p) => [x, ankle(p)[0], ankle(p)[1]]),
    ),
    rotate(
      `${side}_foot`,
      walkKeys((p) => [levelFoot(walkDrop(p), ankle(p)), 0, 0]),
    ),
    // each arm swings opposite to the leg of its own side
    rotate(
      `${side}_upper_arm`,
      walkKeys((p) => [18 * Math.cos(TAU * phaseOf(p)), 0, 0]),
    ),
    rotate(
      `${side}_forearm`,
      walkKeys((p) => [-12 + 6 * Math.cos(TAU * phaseOf(p)), 0, 0]),
    ),
  ];
};

export const walk = animation({
  key: "humanoid_walk",
  contract,
  duration: WALK_DURATION,
  loop: true,
  tracks: [
    translate(
      "pelvis",
      walkKeys((p) => [0, walkDrop(p), 0]),
    ),
    rotate(
      "chest",
      walkKeys((p) => [0, 3 * Math.cos(TAU * p), 2 * Math.sin(TAU * p)]),
    ),
    rotate(
      "head",
      walkKeys((p) => [0, -2 * Math.cos(TAU * p), 0]),
    ),
    ...walkSide("left"),
    ...walkSide("right"),
  ],
});

// ---- reach ------------------------------------------------------------------------------------

export const reachRight = animation({
  key: "humanoid_reach",
  contract,
  duration: 1.2,
  loop: false,
  tracks: [
    reach(
      "right_arm",
      "asset",
      easedKeys([
        [0, [-0.22, 0.88, 0.02]],
        [0.2, [-0.24, 0.98, 0.12]],
        [0.6, [-0.25, 1.14, 0.42]],
        [0.85, [-0.25, 1.14, 0.42]],
        [1.2, [-0.25, 1.14, 0.42]],
      ]),
    ),
    rotate(
      "head",
      easedKeys([
        [0, [0, 0, 0]],
        [0.2, [2, -4, 0]],
        [0.6, [4, -8, 0]],
        [1.2, [4, -8, 0]],
      ]),
    ),
    rotate(
      "chest",
      easedKeys([
        [0, [0, 0, 0]],
        [0.4, [0, 0, 0]],
        [0.85, [0, 4, 0]],
        [1.2, [0, 4, 0]],
      ]),
    ),
    rotate(
      "right_hand",
      easedKeys([
        [0, [0, 0, 0]],
        [0.6, [-25, 0, 0]],
        [1.2, [-25, 0, 0]],
      ]),
    ),
  ],
  events: [{ time: 0.6, name: "contact" }],
});

// ---- breathing --------------------------------------------------------------------------------

export const BREATH_DURATION = 3;
const breathKeys = (amplitude: number, axis: 0 | 2 = 0) =>
  periodicKeys(BREATH_DURATION, { samples: 12 }, (p) => {
    const b = (amplitude * (1 - Math.cos(TAU * p))) / 2;
    return axis === 0 ? [b, 0, 0] : [0, 0, b];
  });

export const breathe = animation({
  key: "humanoid_breathe",
  contract,
  duration: BREATH_DURATION,
  loop: true,
  tracks: [
    rotate("chest", breathKeys(-1)),
    rotate("lower_spine", breathKeys(-0.6)),
    rotate("neck", breathKeys(0.8)),
    rotate("left_clavicle", breathKeys(1, 2)),
    rotate("right_clavicle", breathKeys(-1, 2)),
  ],
});
