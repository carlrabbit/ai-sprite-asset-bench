// M0005 Step 1 research: authored probe inputs (DSL sources). They extend the existing M0003/M0004
// seeds and the worked example without changing them; nothing here is a generated native model.

import { exampleDocuments } from "../../../tests/fixtures/realization/example";
import {
  ikSeed,
  transformSeed,
} from "../../../tests/fixtures/realization/seeds";

/** Transform probe: the M0003 `hinge` rig (translated, rotated parent; child rest rotation X 90). */
export function hingeMotion(): Record<string, string> {
  const base = transformSeed()["transform.voxel"] as string;
  return {
    "transform.voxel": `${base}
animation sweep
    contract hinge
    duration 1
    loop false
    rotate child
        at 0.2 0 170 0
        at 0.8 0 -170 0
    translate child
        interpolation step
        at 0 0 0 0
        at 0.5 1 0 0
        at 1 1 1 0
    translate root
        at 0 0 0 0
        at 1 2 0 0
animation sweep_loop
    contract hinge
    duration 1
    loop true
    rotate child
        at 0.2 0 170 0
        at 0.8 0 -170 0
    translate root
        at 0 0 0 0
        at 1 2 0 0
composition sweep_rest
    instance a
        asset hinge_asset
        position 10 0 -2
        rotation 0 90 0
composition rest_identity
    instance a
        asset hinge_asset
composition sweep_scene
    instance a
        asset hinge_asset
        position 10 0 -2
        rotation 0 90 0
        play sweep at 0
composition sweep_loop_scene
    instance a
        asset hinge_asset
        play sweep_loop at 0
composition sweep_late_scene
    instance a
        asset hinge_asset
        play sweep at 0.25
`,
  };
}

/**
 * IK probe: the M0003 `arm` rig (rotated root bone, rotated instance). Tracks name one world path
 * three ways (asset, local, composition space); the runner computes the equivalent coordinates
 * from the existing frame math and substitutes them for the `@ASSET@`, `@LOCAL@`, `@COMP@` keys.
 */
export function ikMotion(coords: {
  asset: [number, number, number][];
  local: [number, number, number][];
  comp: [number, number, number][];
}): Record<string, string> {
  const base = (ikSeed()["ik.voxel"] as string).split("\ncomposition ")[0];
  const keys = (pts: [number, number, number][]): string =>
    pts
      .map(
        (p, i) =>
          `        at ${(i / (pts.length - 1)).toFixed(2)} ${p[0]} ${p[1]} ${p[2]}`,
      )
      .join("\n");
  const clip = (name: string, space: string, pts: typeof coords.asset) =>
    `animation ${name}
    contract arm
    duration 1
    loop false
    rotate root
        at 0 0 0 0
        at 1 0 0 30
    target reach space ${space}
${keys(pts)}
`;
  return {
    "ik.voxel": `${base}
${clip("move_asset", "asset", coords.asset)}${clip("move_local", "local", coords.local)}${clip("move_comp", "composition", coords.comp)}
animation fk_chain
    contract arm
    duration 1
    loop false
    rotate shoulder
        at 0 0 0 50
        at 1 0 0 50
    target reach space asset
        at 0 1 2 1
        at 1 1 2 1
animation reach_far
    contract arm
    duration 1
    loop false
    target reach space local
        at 0 1 2 0
        at 1 10 1 0
composition rest_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
composition asset_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        play move_asset at 0
composition local_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        play move_local at 0
composition comp_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        play move_comp at 0
composition fk_chain_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        play fk_chain at 0
composition far_scene
    instance actor
        asset arm_asset
        position 4 0 3
        rotation 0 0 90
        play reach_far at 0
`,
  };
}

/** Coordinated-motion contrast documents; they import the unchanged worked example. */
export function coordinated(): Record<string, string> {
  return {
    ...exampleDocuments(),
    "contrast.voxel": `import "scene.voxel" as s
import "worker.voxel" as w
import "motion.voxel" as m
import "humanoid.voxel" as h

// The prop's anchor moves: the root slides and turns about its own pivot, so the handle (offset
// from the pivot) sweeps a path. The fixed final target of the example cannot pass this by accident.
animation slide
    contract s.prop
    duration 0.8
    loop false
    translate root
        at 0 0 0 0
        at 0.8 0.05 0.05 0
    rotate root
        at 0 0 0 0
        at 0.8 0 90 0

// Time-zero clip that is not the rest pose: torso turned, hand already raised.
animation raised
    contract h.humanoid
    duration 1
    loop false
    rotate torso
        at 0 0 25 0
        at 1 0 25 0
    target right_arm space asset
        at 0 -0.35 0.9 0.35
        at 0.5 -0.3 0.7 0.4
        at 1 -0.2 0.8 0.3
    event at 0 start
    event at 1 done

// Hand moves during the plant interval; plant must hold the hand where it was when the interval began.
animation looping
    contract h.humanoid
    duration 0.5
    loop true
    event at 0 step
    event at 0.25 mid
    event at 0.5 wrap
    event at 0.25 mid_second

animation drifting
    contract h.humanoid
    duration 1
    loop false
    target right_arm space asset
        at 0 -0.35 0.9 0.35
        at 1 -0.15 0.6 0.45
    event at 0.5 mid
    event at 0.5 mid_second

composition moving_follow
    duration 1.2
    instance actor
        asset w.green_worker
        position 0.05 0 0
        rotation 0 20 0
        play m.reach at 0.1
    instance prop
        asset s.crate
        position -0.5375 0.525 0.1625
        play slide at 0
    follow actor.right_arm to prop.handle during 0.5..0.9

composition far_follow
    duration 1
    instance actor
        asset w.green_worker
        play m.reach at 0
    instance prop
        asset s.crate
        position 3 0 0
    follow actor.right_arm to prop.handle during 0.2..0.6

composition aligned_start
    duration 1
    instance actor
        asset w.green_worker
        position 0.1 0 -0.05
        rotation 0 40 0
        play raised at 0
    instance prop
        asset s.crate
        align handle to actor.right_grip

composition plant_scene
    duration 1.2
    instance actor
        asset w.green_worker
        play drifting at 0.2
    plant actor.right_arm during 0.5..0.9
`,
  };
}

/** The IK arm at rest in a rotated placement (no pose, no clip): the project native timelines animate. */
export function ikRest(): Record<string, string> {
  return ikMotion({
    asset: [
      [1, 2, 1],
      [1, 2, 1],
    ],
    local: [
      [1, 2, 0],
      [1, 2, 0],
    ],
    comp: [
      [2, 1, 4],
      [2, 1, 4],
    ],
  });
}

/** Intentionally invalid compositions (separate documents: compilation has no partial success). */
export function invalidCompositions(): Record<string, string> {
  const head = `import "scene.voxel" as s
import "worker.voxel" as w
import "motion.voxel" as m
`;
  return {
    ...exampleDocuments(),
    "conflict.voxel":
      head +
      "composition conflicting\n    duration 1\n    instance actor\n        asset w.green_worker\n        play m.reach at 0\n    instance prop\n        asset s.crate\n        position -0.5375 0.525 0.1625\n    follow actor.right_arm to prop.handle during 0.2..0.6\n    plant actor.right_arm during 0.6..0.9\n\n",
    "cycle.voxel":
      head +
      "composition cyclic\n    duration 1\n    instance a\n        asset w.green_worker\n        play m.reach at 0\n    instance b\n        asset w.blue_worker\n        position 1 0 0\n        play m.reach at 0\n    follow a.right_arm to b.right_grip during 0.2..0.6\n    follow b.right_arm to a.right_grip during 0.3..0.5\n\n",
  };
}
