// Mechanical reference motions: the cupboard's hinged leaf and the pocket door's sliding leaf.

import {
  animation,
  easedKeys,
  rotate,
  type Track,
  translate,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { cupboardRig } from "../../library/model/cupboard/rig";
import { slidingDoorRig } from "../../library/model/sliding_door/rig";

export { cabinet } from "../../library/model/cupboard/rig";
export { slider } from "../../library/model/sliding_door/rig";
export { review } from "./profiles";

/** Sliding travel of the leaf, meters. */
export const SLIDE_TRAVEL = 0.88;

const move = (
  from: Vec3,
  to: Vec3,
  duration: number,
): ReturnType<typeof easedKeys> =>
  easedKeys(
    [
      [0, from],
      [duration, to],
    ],
    8,
  );

const clip = (
  key: string,
  contract: typeof cupboardRig.contract,
  duration: number,
  track: Track,
) => animation({ key, contract, duration, loop: false, tracks: [track] });

const closed: Vec3 = [0, 0, 0];
const hinge = (key: string, from: number, to: number, duration: number) =>
  clip(
    key,
    cupboardRig.contract,
    duration,
    rotate("hinge", move([0, from, 0], [0, to, 0], duration)),
  );

export const open90 = hinge("door_open90", 0, -90, 0.9);
export const close90 = hinge("door_close90", -90, 0, 0.9);
export const open35 = hinge("door_open35", 0, -35, 0.8);

const slide = (key: string, from: Vec3, to: Vec3) =>
  clip(
    key,
    slidingDoorRig.contract,
    0.9,
    translate("slide_joint", move(from, to, 0.9)),
  );

export const slideOpen = slide("slide_open", closed, [SLIDE_TRAVEL, 0, 0]);
export const slideClose = slide("slide_close", [SLIDE_TRAVEL, 0, 0], closed);
