// Authored motion fixtures for the M0005 evaluation tests. They extend the existing M0003/M0004 seeds
// and the worked example without changing them; nothing here is a generated native model.

import {
  eulerMatrix,
  type Mat3,
  mulMat,
  type Vec3,
} from "../../../src/dsl/math";
import { compose, type Frame, frameOf } from "../../../src/realize/frames";
import { exampleDocuments } from "./example";
import { ikSeed, transformSeed } from "./seeds";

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

// ---- A2 F6: dependent native chains and interacting plants ----------------------------------------
// One compact rig: U (b1..b3) upstream of D (b3..b5): D's root b3 is U's end, so U's solve rotates
// D's controller parent. E (c1..c3) is an independent chain on the same instance; F (b2..b4)
// overlaps both U and D (ambiguous writes). D is rest-bent so a held end has slack for small
// upstream motion. Coordinates are asset space unless stated.

/** Instance placement used by the placed scenes. */
export const CHAIN_PLACE = {
  position: [4, 0, 3],
  rotation: [0, 90, 0],
} as const;
/** Asset-space targets: U moves between UA0 and UA1, D holds DA, E holds EA, D local target DL. */
export const CHAIN_POINTS = {
  UA0: [1.5, 1.2, 0.5],
  UA1: [1.2, 1.8, 0.3],
  DA: [2.7, 1.6, 0.8],
  EA: [1.0, 0.5, 1.8],
  DL: [1.0, 0.8, 0.2],
  FA: [1.0, 2.0, 0.5],
} as const;

export function chainSeed(comp: {
  U0: readonly number[];
  U1: readonly number[];
}): Record<string, string> {
  const v = (p: readonly number[]) => p.join(" ");
  return {
    "chains.voxel": `material gray
    color #777777
geometry joint
    size 1 1 1
    density 4
    fill gray all
rig_contract chain
    bone root parent none
    bone b1 parent root
    bone b2 parent b1
    bone b3 parent b2
    bone b4 parent b3
    bone b5 parent b4
    bone c1 parent root
    bone c2 parent c1
    bone c3 parent c2
    anchor tip on b5
    anchor knee on b3
    ik arm_u root b1 end b3
    ik arm_d root b3 end b5
    ik arm_e root c1 end c3
    ik arm_f root b2 end b4
rig chain_rig
    contract chain
    bone root
        position 0 0 0
    bone b1
        position 0 1 0
    bone b2
        position 1 0 0
    bone b3
        position 1 0 0
    bone b4
        position 1 0 0
    bone b5
        position 0.5 0.5 0
    bone c1
        position 0 0 1
    bone c2
        position 1 0 0
    bone c3
        position 1 0 0
    anchor tip
        position 0 0 0
    anchor knee
        position 0 0 0
    ik arm_u
        pole 1 1 3
    ik arm_d
        pole 3 1 3
    ik arm_e
        pole 1 3 1
    ik arm_f
        pole 2 3 0
appearance chain_appearance
    rig chain_rig
    layer body
        priority 0
        part p_b1
            geometry joint
            attach b1
        part p_b2
            geometry joint
            attach b2
        part p_b3
            geometry joint
            attach b3
        part p_b4
            geometry joint
            attach b4
        part p_b5
            geometry joint
            attach b5
        part p_c1
            geometry joint
            attach c1
        part p_c2
            geometry joint
            attach c2
        part p_c3
            geometry joint
            attach c3
asset chain_asset
    appearance chain_appearance
rig_contract prop_contract
    bone root parent none
    anchor handle on root
rig prop_rig
    contract prop_contract
    bone root
        position 0 0 0
    anchor handle
        position 0.25 0 0
appearance prop_appearance
    rig prop_rig
    layer body
        priority 0
        part p_root
            geometry joint
            attach root
asset prop_asset
    appearance prop_appearance
animation dep_asset
    contract chain
    duration 1
    loop false
    target arm_u space composition
        at 0 ${v(comp.U0)}
        at 1 ${v(comp.U1)}
    target arm_d space asset
        at 0 ${v(CHAIN_POINTS.DA)}
        at 1 ${v(CHAIN_POINTS.DA)}
    target arm_e space asset
        at 0 ${v(CHAIN_POINTS.EA)}
        at 1 ${v(CHAIN_POINTS.EA)}
animation dep_local
    contract chain
    duration 2
    loop false
    target arm_u space composition
        at 0 ${v(comp.U0)}
        at 1 ${v(comp.U1)}
    target arm_d space local
        at 0 ${v(CHAIN_POINTS.DL)}
        at 1 ${v(CHAIN_POINTS.DL)}
pose e_pose
    contract chain
    target arm_e space asset position ${v(CHAIN_POINTS.EA)}
animation u_asset
    contract chain
    duration 1
    loop false
    target arm_u space asset
        at 0 ${v(CHAIN_POINTS.UA0)}
        at 1 ${v(CHAIN_POINTS.UA1)}
animation overlap
    contract chain
    duration 1
    loop false
    target arm_u space asset
        at 0 ${v(CHAIN_POINTS.UA0)}
        at 1 ${v(CHAIN_POINTS.UA0)}
    target arm_f space asset
        at 0 ${v(CHAIN_POINTS.FA)}
        at 1 ${v(CHAIN_POINTS.FA)}
animation slide
    contract prop_contract
    duration 1
    loop false
    translate root
        at 0 0 0 0
        at 1 0 0.1 0.05
composition dep_scene
    duration 1
    instance actor
        asset chain_asset
        position ${v(CHAIN_PLACE.position)}
        rotation ${v(CHAIN_PLACE.rotation)}
        play dep_asset at 0
composition dep_local_scene
    duration 1
    instance actor
        asset chain_asset
        position ${v(CHAIN_PLACE.position)}
        rotation ${v(CHAIN_PLACE.rotation)}
        play dep_local at 0
composition plant_free
    duration 1
    instance actor
        asset chain_asset
    instance prop
        asset prop_asset
        position 1.15 1.3 0.6
        play slide at 0
    follow actor.arm_u to prop.handle during 0.2..0.9
composition plant_scene
    duration 1
    instance actor
        asset chain_asset
    instance prop
        asset prop_asset
        position 1.15 1.3 0.6
        play slide at 0
    follow actor.arm_u to prop.handle during 0.2..0.9
    plant actor.arm_d during 0.4..0.9
composition plant_scene_reversed
    duration 1
    instance actor
        asset chain_asset
    instance prop
        asset prop_asset
        position 1.15 1.3 0.6
        play slide at 0
    plant actor.arm_d during 0.4..0.9
    follow actor.arm_u to prop.handle during 0.2..0.9
composition plant_static
    duration 1
    instance actor
        asset chain_asset
    instance prop
        asset prop_asset
        position 1.15 1.3 0.6
    plant actor.arm_d during 0.4..0.9
`,
  };
}

/** A world frame as plain JSON (translation and the three basis vectors), as the host probe reports it. */
export interface OracleFrame {
  t: Vec3;
  x: Vec3;
  y: Vec3;
  z: Vec3;
}
const toJson = (f: Frame): OracleFrame => ({
  t: f.t,
  x: [f.r[0], f.r[3], f.r[6]],
  y: [f.r[1], f.r[4], f.r[7]],
  z: [f.r[2], f.r[5], f.r[8]],
});

// ---- independent closed-form (adapted from the Step 1 research probes, which remain unchanged)
// ----  oracle for the hinge/sweep fixture --------------------------------
// Rig (tests/fixtures/realization/seeds.ts transformSeed): root pos (1,2,3) rot (0,0,90);
// child pos (2,1,0) rot (90,0,0); socket on child pos (1,0,2) rot (0,90,0). Instance placement is
// supplied by the caller. Offsets: child rotate Y 170 -> -170 over [0.2, 0.8] (shortest path: the
// angle increases through 180), child translate step, root translate linear.

const rotY = (deg: number): Mat3 => eulerMatrix([0, deg, 0]);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function hingeOracle(
  tau: number,
  placement: Frame,
  opts: { childStep: boolean; active: boolean } = {
    childStep: true,
    active: true,
  },
): { socket: OracleFrame; child: OracleFrame; childPivot: Vec3 } {
  if (!opts.active) tau = Number.NaN; // before clip start: rest
  const u = Number.isNaN(tau) ? Number.NaN : clamp01((tau - 0.2) / 0.6);
  const yAngle = Number.isNaN(u) ? 0 : 170 + 20 * u; // 170 -> 190 (== -170): the short way, through 180
  const childT: Vec3 =
    !opts.childStep || Number.isNaN(tau)
      ? [0, 0, 0]
      : tau >= 1
        ? [1, 1, 0]
        : tau >= 0.5
          ? [1, 0, 0]
          : [0, 0, 0];
  const rootT: Vec3 = [Number.isNaN(tau) ? 0 : 2 * clamp01(tau), 0, 0];
  const rootLocal: Frame = frameOf([1 + rootT[0], 2, 3], [0, 0, 90]);
  const childRest = eulerMatrix([90, 0, 0]);
  // Rrest * Roffset, translation offset in the parent's local frame added to the rest position.
  const childLocal: Frame = {
    r: mulMat(childRest, rotY(yAngle)),
    t: [2 + childT[0], 1 + childT[1], 0 + childT[2]],
  };
  const socketLocal = frameOf([1, 0, 2], [0, 90, 0]);
  const rootW = compose(placement, rootLocal);
  const childW = compose(rootW, childLocal);
  const socketW = compose(childW, socketLocal);
  return {
    socket: toJson(socketW),
    child: toJson(childW),
    childPivot: childW.t,
  };
}
