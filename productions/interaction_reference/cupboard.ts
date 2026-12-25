// The cupboard pull as separately producible participants: an actor and interchangeable objects
// that share one authored interaction timeline and frame. Nothing here uses a composition-only
// constraint: the actor's feet and hand are explicit tracks, so it evaluates on its own.

import {
  animation,
  composition,
  easedPoseKeys,
  instance,
  jointRig,
  model,
  orientedReach,
  type Pose,
  physicalAsset,
  production,
  reach,
  rotate,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { humanoidRig, worker } from "../../library/model/humanoid/rig";
import { gripAt, openCupboardOrientedScene } from "../m0019/cupboard";
import { open35 } from "../motion_reference/doors";
import {
  ACTOR_AT,
  CABINET_AT,
  DURATION,
  openCupboard,
  PULL_START,
} from "../motion_reference/interaction";

export { cabinet } from "../../library/model/cupboard/rig";
export { openCupboardOrientedScene, worker };

export const PULL = "cupboard.pull.v1";
export const WAVE = "greeting.wave.v1";

const ACTOR = {
  set: PULL,
  role: "actor",
  position: ACTOR_AT,
} as const;
const OBJECT = {
  set: PULL,
  role: "object",
  startSeconds: PULL_START,
  position: CABINET_AT,
  rotationDegrees: [0, 180, 0] as Vec3,
} as const;

const key = (t: number, p: Pose) => [t, p.position, p.rotation] as const;
const rest = (t: number) =>
  key(t, { position: [0.22, 0.82, 0.04], rotation: [0, 0, 0] });

/** The hand meets the handle at every key the door itself has. */
const onHandle = (open35.tracks?.[0]?.keys ?? []).map((k) => {
  const swung = (k.value as Vec3)[1];
  return key(PULL_START + k.time, gripAt(-swung));
});

const planted = (side: "left" | "right") => {
  const x = side === "left" ? 0.1 : -0.1;
  return reach(`${side}_leg`, "asset", [
    [0, [x, 0.09, 0]],
    [DURATION, [x, 0.09, 0]],
  ]);
};

export const pull = animation({
  key: "pull",
  contract: humanoidRig.contract,
  duration: DURATION,
  loop: false,
  sync: [ACTOR],
  tracks: [
    ...(openCupboard.tracks ?? []).filter((t) => t.target !== "left_arm"),
    planted("left"),
    planted("right"),
    orientedReach(
      "left_arm",
      "asset",
      [
        ...easedPoseKeys([
          rest(0),
          key(0.25, { position: [0.22, 0.73, 0.04], rotation: [0, 0, 0] }),
          key(0.45, {
            position: [0.19, 0.72, 0.14],
            rotation: gripAt(0).rotation,
          }),
          key(PULL_START, gripAt(0)),
        ]),
        ...onHandle.slice(1),
        ...easedPoseKeys([
          key(PULL_START + open35.duration, gripAt(35)),
          key(1.75, { position: [0.23, 0.69, 0.08], rotation: [0, 0, 0] }),
          rest(DURATION),
        ]).slice(1),
      ],
      { anchor: "left_grip" },
    ),
  ],
});

export const cabinet_door = animation({
  key: "cabinet_door",
  contract: open35.contract,
  duration: open35.duration,
  loop: false,
  sync: [OBJECT],
  tracks: open35.tracks ?? [],
});

// ---- an alternative object: another rig, geometry, timing and sampling ---------------------

export const lockerRig = jointRig({
  key: "locker",
  joints: [
    ["root", null, [0, 0, 0]],
    ["hinge", "root", [-36, 0, 22.5]],
  ],
  anchors: [{ name: "handle", bone: "hinge", position: [0.66, 0.8, 0.035] }],
});

export const locker = physicalAsset({
  key: "locker",
  rig: lockerRig,
  model: model({
    key: "m0026_locker",
    children: [
      {
        key: "carcass",
        inline: {
          pieces: [
            {
              key: "back",
              minCm: [-36, 0, -22],
              sizeCm: [72, 130, 4],
              material: "#5A6470",
            },
          ],
        },
      },
      {
        key: "door",
        inline: {
          pieces: [
            {
              key: "panel",
              minCm: [-36, 0, 20],
              sizeCm: [72, 130, 3],
              material: "#8794A3",
            },
            {
              key: "bar",
              minCm: [28, 74, 23],
              sizeCm: [4, 12, 3],
              material: "#D8D8D8",
            },
          ],
        },
      },
    ],
  }),
  bindings: { door: "hinge" },
});

/** Waits 0.15 s, then swings at constant speed; starts earlier on the shared timeline. */
export const locker_door = animation({
  key: "locker_door",
  contract: lockerRig.contract,
  duration: 0.95,
  loop: false,
  sync: [{ ...OBJECT, startSeconds: 0.6 }],
  tracks: [
    rotate("hinge", [
      [0, [0, 0, 0]],
      [0.15, [0, 0, 0]],
      [0.95, [0, -35, 0]],
    ]),
  ],
});

/** A looping participant of the same interaction. */
export const locker_rattle = animation({
  key: "locker_rattle",
  contract: lockerRig.contract,
  duration: 0.5,
  loop: true,
  sync: [{ ...OBJECT, role: "background", startSeconds: 0.3 }],
  tracks: [
    rotate("hinge", [
      [0, [0, 0, 0]],
      [0.25, [0, -6, 0]],
      [0.5, [0, 0, 0]],
    ]),
  ],
});

/** An unrelated interaction identity. */
export const wave = animation({
  key: "wave",
  contract: humanoidRig.contract,
  duration: 1,
  loop: true,
  sync: [{ set: WAVE, role: "actor" }],
  tracks: [
    rotate("right_upper_arm", [
      [0, [0, 0, -100]],
      [0.5, [0, 0, -140]],
      [1, [0, 0, -100]],
    ]),
  ],
});

const alone = <A extends typeof worker | typeof locker>(
  key: string,
  asset: A,
  clip: typeof pull,
) =>
  composition({
    key,
    duration: clip.duration,
    instances: [instance(key, asset, { play: { animation: clip, start: 0 } })],
  });

export const locker_alone = alone("locker_alone", locker, locker_door);
export const rattle_alone = alone("rattle_alone", locker, locker_rattle);
export const wave_alone = alone("wave_alone", worker, wave);
export const pull_alone = alone("pull_alone", worker, pull);

const lattice = {
  elevation: 0,
  views: [{ name: "side", azimuth: 90 }],
  pixelsPerUnit: 50,
  depthRange: [-4, 4] as [number, number],
  lightingSpace: "world" as const,
  ambient: 0.7,
  lights: [
    { direction: [0.4, 0.8, 0.5] as [number, number, number], intensity: 0.3 },
  ],
  channels: ["color", "depth"] as ("color" | "depth")[],
  orientations: [
    { name: "authored", rotation: [0, 0, 0] as [number, number, number] },
    { name: "turned", rotation: [0, 180, 0] as [number, number, number] },
  ],
};
/** Actor and object may be sampled at different rates. */
export const actor_side = production({
  key: "actor_side",
  fps: 16,
  ...lattice,
});
export const object_side = production({
  key: "object_side",
  fps: 10,
  ...lattice,
});
