// The cupboard pull again, with the whole hand frame following the handle: the left grip lies flat
// on the front of the bar, fingers toward the free edge, and turns with the leaf.
import {
  animation,
  composePose,
  composition,
  easedPoseKeys,
  follow,
  instance,
  orientedReach,
  type Pose,
  plant,
} from "ai-sprite-asset-bench/author";
import { cabinet } from "../../library/model/cupboard/rig";
import { humanoidRig, worker } from "../../library/model/humanoid/rig";
import { open35 } from "../motion_reference/doors";
import {
  ACTOR_AT,
  CABINET_AT,
  DURATION,
  FOLLOW,
  openCupboard,
  PULL_START,
} from "../motion_reference/interaction";

export { review } from "../motion_reference/profiles";
export { cabinet, open35, worker };

/**
 * The hand's grip frame relative to the handle anchor (at the leaf face, X toward the free edge,
 * Z out of the leaf): 4 cm out so that the hand lies on the 2 cm bar, hand Y back toward the
 * hinge (fingers hang toward the free edge) and hand Z into the door.
 */
export const HANDLE_OFFSET: Pose = {
  position: [0, 0, 0.04],
  rotation: [180, 0, -90],
};

/** The grip frame on the handle with the leaf opened by `degrees`, in the actor's asset space. */
export function gripAt(degrees: number): Pose {
  const world = composePose(
    composePose(
      composePose(
        { position: CABINET_AT, rotation: [0, 180, 0] },
        { position: [-0.36, 0, 0.225], rotation: [0, -degrees, 0] },
      ),
      { position: [0.66, 0.8, 0.035], rotation: [0, 0, 0] },
    ),
    HANDLE_OFFSET,
  );
  const [x, y, z] = world.position;
  return {
    position: [x - ACTOR_AT[0], y - ACTOR_AT[1], z - ACTOR_AT[2]],
    rotation: world.rotation,
  };
}

const key = (t: number, p: Pose) => [t, p.position, p.rotation] as const;
const rest = (t: number) =>
  key(t, { position: [0.22, 0.82, 0.04], rotation: [0, 0, 0] });

export const openCupboardOriented = animation({
  key: "open_cupboard_oriented",
  contract: humanoidRig.contract,
  duration: DURATION,
  loop: false,
  tracks: [
    // the crouch, the feet, the head and the free arm are the positional clip's own
    ...(openCupboard.tracks ?? []).filter((t) => t.target !== "left_arm"),
    orientedReach(
      "left_arm",
      "asset",
      easedPoseKeys([
        rest(0),
        key(0.25, { position: [0.22, 0.73, 0.04], rotation: [0, 0, 0] }),
        key(0.45, {
          position: [0.19, 0.72, 0.14],
          rotation: gripAt(0).rotation,
        }),
        key(PULL_START, gripAt(0)),
        key(1.15, gripAt(17.5)),
        key(FOLLOW[1], gripAt(35)),
        key(1.75, { position: [0.23, 0.69, 0.08], rotation: [0, 0, 0] }),
        rest(DURATION),
      ]),
      { anchor: "left_grip" },
    ),
  ],
  events: openCupboard.events ?? [],
});

export const openCupboardOrientedScene = composition({
  key: "cupboard_interaction_oriented",
  duration: DURATION,
  instances: [
    instance("actor", worker, {
      position: ACTOR_AT,
      play: { animation: openCupboardOriented, start: 0 },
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
      { instance: "cabinet", anchor: "handle" },
      FOLLOW[0],
      FOLLOW[1],
      { anchor: "left_grip", offset: HANDLE_OFFSET },
    ),
    plant("actor", "left_leg", 0, DURATION),
    plant("actor", "right_leg", 0, DURATION),
  ],
});
