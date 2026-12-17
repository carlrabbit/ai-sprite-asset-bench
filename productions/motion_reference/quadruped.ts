// Quadruped reference walk: four-beat footfall from one shared step function. Forelegs reach with
// the paw and hind legs with the hock; paw and hock rotations are computed so the soles stay level.

import {
  animation,
  cyclePhase,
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
import { quadrupedRig } from "../../library/model/quadruped/rig";

export { dog } from "../../library/model/quadruped/rig";
export { review } from "./profiles";

const TAU = 2 * Math.PI;
export const DOG_DURATION = 1.1;
export const DOG_DUTY = 0.65;
export const FORE_STEP: Step = { duty: DOG_DUTY, halfStroke: 0.13, lift: 0.06 };
export const HIND_STEP: Step = { duty: DOG_DUTY, halfStroke: 0.13, lift: 0.07 };
/** Phase offsets of the walk's footfall sequence. */
export const DOG_OFFSETS = {
  left_hind: 0,
  left_fore: -0.25,
  right_hind: -0.5,
  right_fore: -0.75,
} as const;

/** Sagittal rest joints (y, z) and neutral reach targets, meters. */
export const FORE = {
  shoulder: [0.59, 0.25],
  elbow: [0.35, 0.21],
  paw: [0.06, 0.25],
  x: 0.09,
} as const;
export const HIND = {
  hip: [0.55, -0.26],
  stifle: [0.35, -0.13],
  hock: [0.16, -0.28],
  /** Paw joint relative to the hock while the hock keeps its rest orientation. */
  paw: [-0.1, 0.06],
  x: 0.1,
} as const;

const length = (a: YZ, b: YZ): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const towards = (a: YZ, b: YZ): YZ => [b[0] - a[0], b[1] - a[1]];

const sampling = {
  samples: 22,
  breakpoints: Object.values(DOG_OFFSETS).flatMap((o) =>
    stepBreakpoints(DOG_DUTY, o),
  ),
};
const keys = (value: (p: number) => readonly [number, number, number]) =>
  periodicKeys(DOG_DURATION, sampling, value);
const drop = (p: number): number => -0.03 + 0.004 * Math.cos(2 * TAU * p);

const offsetAt = (
  p: number,
  foot: keyof typeof DOG_OFFSETS,
  step: Step,
): [number, number] => stepOffset(cyclePhase(p + DOG_OFFSETS[foot]), step);

const foreleg = (side: "left" | "right") => {
  const x = side === "left" ? FORE.x : -FORE.x;
  const paw = (p: number): YZ => {
    const [dy, dz] = offsetAt(p, `${side}_fore`, FORE_STEP);
    return [FORE.paw[0] + dy, FORE.paw[1] + dz];
  };
  return [
    reach(
      `${side}_foreleg`,
      "asset",
      keys((p) => [x, paw(p)[0], paw(p)[1]]),
    ),
    rotate(
      `${side}_fore_paw`,
      keys((p) => {
        const shoulder: YZ = [FORE.shoulder[0] + drop(p), FORE.shoulder[1]];
        const elbow = twoBoneJoint(
          shoulder,
          paw(p),
          length(FORE.shoulder, FORE.elbow),
          length(FORE.elbow, FORE.paw),
          -1,
        );
        const lower = pitchBetween(
          towards(FORE.elbow, FORE.paw),
          elbow,
          paw(p),
        );
        return [-lower, 0, 0];
      }),
    ),
  ];
};

const hindleg = (side: "left" | "right") => {
  const x = side === "left" ? HIND.x : -HIND.x;
  const hock = (p: number): YZ => {
    const [dy, dz] = offsetAt(p, `${side}_hind`, HIND_STEP);
    return [HIND.hock[0] + dy, HIND.hock[1] + dz];
  };
  return [
    reach(
      `${side}_hindleg`,
      "asset",
      keys((p) => [x, hock(p)[0], hock(p)[1]]),
    ),
    rotate(
      `${side}_hind_hock`,
      keys((p) => {
        const hip: YZ = [HIND.hip[0] + drop(p), HIND.hip[1]];
        const stifle = twoBoneJoint(
          hip,
          hock(p),
          length(HIND.hip, HIND.stifle),
          length(HIND.stifle, HIND.hock),
          1,
        );
        const shin = pitchBetween(
          towards(HIND.stifle, HIND.hock),
          stifle,
          hock(p),
        );
        return [-shin, 0, 0];
      }),
    ),
  ];
};

const sway = (amplitude: number, lag: number) =>
  keys((p) => [0, amplitude * Math.sin(TAU * (p - lag)), 0]);

export const dogWalk = animation({
  key: "quadruped_walk",
  contract: quadrupedRig.contract,
  duration: DOG_DURATION,
  loop: true,
  tracks: [
    translate(
      "pelvis",
      keys((p) => [0, drop(p), 0]),
    ),
    rotate(
      "neck",
      keys((p) => [2 * Math.sin(2 * TAU * p), 0, 0]),
    ),
    rotate(
      "head",
      keys((p) => [-1.5 * Math.sin(2 * TAU * p), 0, 0]),
    ),
    rotate("tail_base", sway(6, 0)),
    rotate("tail_mid", sway(8, 0.12)),
    rotate("tail_tip", sway(10, 0.24)),
    rotate(
      "left_ear",
      keys((p) => [2 * Math.sin(2 * TAU * p - 0.6), 0, 0]),
    ),
    rotate(
      "right_ear",
      keys((p) => [2 * Math.sin(2 * TAU * p - 0.6), 0, 0]),
    ),
    ...foreleg("left"),
    ...foreleg("right"),
    ...hindleg("left"),
    ...hindleg("right"),
  ],
});
