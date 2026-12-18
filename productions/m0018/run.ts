// Planner-led cyclic run on the existing M0017 worker and unchanged humanoid rig.
import {
  animation,
  cyclePhase,
  periodicKeys,
  reach,
  rotate,
  type Step,
  stepBreakpoints,
  stepOffset,
  translate,
} from "ai-sprite-asset-bench/author";
import { humanoidRig, worker } from "../../library/model/humanoid/rig";
import { LEG, levelFoot } from "../motion_reference/humanoid";
import { review } from "../motion_reference/profiles";

export { review, worker };

const DURATION = 0.72;
export const STEP: Step = { duty: 0.38, halfStroke: 0.28, lift: 0.32 };
export const OFFSETS = { left: 0, right: 0.5 } as const;
const TAU = Math.PI * 2;
const sample = {
  samples: 48,
  breakpoints: Object.values(OFFSETS).flatMap((o) =>
    stepBreakpoints(STEP.duty, o),
  ),
};
const keys = (fn: (p: number) => readonly [number, number, number]) =>
  periodicKeys(DURATION, sample, fn);
const drop = (p: number) => -0.13 - 0.045 * Math.cos(2 * TAU * (p - 0.19));
export const pitch = (f: number) =>
  f < 0.19
    ? -8 * (1 - f / 0.19)
    : f < 0.38
      ? (15 * (f - 0.19)) / 0.19
      : 15 - (23 * (f - 0.38)) / 0.62;
const ground = (a: number) =>
  -Math.min(
    ...[-0.09, 0.03].flatMap((y) =>
      [-0.06, 0.21].map(
        (z) =>
          y * Math.cos((a * Math.PI) / 180) - z * Math.sin((a * Math.PI) / 180),
      ),
    ),
  );
const side = (s: "left" | "right") => {
  const phase = (p: number) => cyclePhase(p + OFFSETS[s]);
  const ankle = (p: number): readonly [number, number] => {
    const [dy, dz] = stepOffset(phase(p), STEP);
    return [ground(pitch(phase(p))) + dy, dz];
  };
  return [
    reach(
      `${s}_leg`,
      "asset",
      keys((p) => [s === "left" ? LEG.footX : -LEG.footX, ...ankle(p)]),
    ),
    rotate(
      `${s}_foot`,
      keys((p) => [levelFoot(drop(p), ankle(p), pitch(phase(p))), 0, 0]),
    ),
    rotate(
      `${s}_upper_arm`,
      keys((p) => [35 * Math.cos(TAU * phase(p)) - 5, 0, 0]),
    ),
    rotate(
      `${s}_forearm`,
      keys((p) => [-65 + 15 * Math.cos(TAU * phase(p)), 0, 0]),
    ),
  ];
};

export const run = animation({
  key: "humanoid_run",
  contract: humanoidRig.contract,
  duration: DURATION,
  loop: true,
  tracks: [
    translate(
      "pelvis",
      keys((p) => [0, drop(p), 0]),
    ),
    rotate(
      "lower_spine",
      keys(() => [7, 0, 0]),
    ),
    rotate(
      "chest",
      keys((p) => [5, 4 * Math.cos(TAU * p), 2 * Math.sin(TAU * p)]),
    ),
    rotate(
      "head",
      keys(() => [-10, 0, 0]),
    ),
    ...side("left"),
    ...side("right"),
  ],
});
