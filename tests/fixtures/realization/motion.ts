// Authored motion fixtures for the M0005 evaluation tests. They extend the existing M0003/M0004 seeds
// and the worked example without changing them; nothing here is a generated native model.

import {
  animation,
  appearance,
  asset,
  bundleOf,
  composition,
  fill,
  follow,
  geometry,
  instance,
  layer,
  material,
  part,
  plant,
  pose,
  reach,
  rig,
  rigContract,
  rotate,
  translate,
  type Vec3,
} from "../../../src/author/index";
import type { Bundle } from "../../../src/domain";
import { eulerMatrix, type Mat3, mulMat } from "../../../src/domain/math";
import { compose, type Frame, frameOf } from "../../../src/realize/frames";
import { evaluateModules, exampleModules } from "./example";
import { ikDefs, transformDefs } from "./seeds";

/** Transform probe: the M0003 `hinge` rig (translated, rotated parent; child rest rotation X 90). */
export function hingeMotion(): Bundle {
  const base = transformDefs();
  const { hinge, hinge_asset } = base;
  const sweep = animation({
    key: "sweep",
    contract: hinge,
    duration: 1,
    loop: false,
    tracks: [
      rotate("child", [
        [0.2, [0, 170, 0]],
        [0.8, [0, -170, 0]],
      ]),
      translate(
        "child",
        [
          [0, [0, 0, 0]],
          [0.5, [1, 0, 0]],
          [1, [1, 1, 0]],
        ],
        { interpolation: "step" },
      ),
      translate("root", [
        [0, [0, 0, 0]],
        [1, [2, 0, 0]],
      ]),
    ],
  });
  const sweep_loop = animation({
    key: "sweep_loop",
    contract: hinge,
    duration: 1,
    loop: true,
    tracks: [
      rotate("child", [
        [0.2, [0, 170, 0]],
        [0.8, [0, -170, 0]],
      ]),
      translate("root", [
        [0, [0, 0, 0]],
        [1, [2, 0, 0]],
      ]),
    ],
  });
  const sweep_rest = composition({
    key: "sweep_rest",
    instances: [
      instance("a", hinge_asset, {
        position: [10, 0, -2],
        rotation: [0, 90, 0],
      }),
    ],
  });
  const rest_identity = composition({
    key: "rest_identity",
    instances: [instance("a", hinge_asset)],
  });
  const sweep_scene = composition({
    key: "sweep_scene",
    instances: [
      instance("a", hinge_asset, {
        position: [10, 0, -2],
        rotation: [0, 90, 0],
        play: { animation: sweep, start: 0 },
      }),
    ],
  });
  const sweep_loop_scene = composition({
    key: "sweep_loop_scene",
    instances: [
      instance("a", hinge_asset, { play: { animation: sweep_loop, start: 0 } }),
    ],
  });
  const sweep_late_scene = composition({
    key: "sweep_late_scene",
    instances: [
      instance("a", hinge_asset, { play: { animation: sweep, start: 0.25 } }),
    ],
  });
  return bundleOf("transform.ts", [
    ...Object.values(base),
    sweep,
    sweep_loop,
    sweep_rest,
    rest_identity,
    sweep_scene,
    sweep_loop_scene,
    sweep_late_scene,
  ]);
}

/**
 * IK probe: the M0003 `arm` rig (rotated root bone, rotated instance). Tracks name one world path
 * three ways (asset, local, composition space); the runner computes the equivalent coordinates
 * from the existing frame math and passes them in.
 */
export function ikMotion(coords: {
  asset: [number, number, number][];
  local: [number, number, number][];
  comp: [number, number, number][];
}): Bundle {
  const base = ikDefs();
  const { arm, arm_asset } = base;
  const move_asset = animation({
    key: "move_asset",
    contract: arm,
    duration: 1,
    loop: false,
    tracks: [
      rotate("root", [
        [0, [0, 0, 0]],
        [1, [0, 0, 30]],
      ]),
      reach("reach", "asset", [
        [0, coords.asset[0] as Vec3],
        [1, coords.asset[1] as Vec3],
      ]),
    ],
  });
  const move_local = animation({
    key: "move_local",
    contract: arm,
    duration: 1,
    loop: false,
    tracks: [
      rotate("root", [
        [0, [0, 0, 0]],
        [1, [0, 0, 30]],
      ]),
      reach("reach", "local", [
        [0, coords.local[0] as Vec3],
        [1, coords.local[1] as Vec3],
      ]),
    ],
  });
  const move_comp = animation({
    key: "move_comp",
    contract: arm,
    duration: 1,
    loop: false,
    tracks: [
      rotate("root", [
        [0, [0, 0, 0]],
        [1, [0, 0, 30]],
      ]),
      reach("reach", "composition", [
        [0, coords.comp[0] as Vec3],
        [1, coords.comp[1] as Vec3],
      ]),
    ],
  });
  const fk_chain = animation({
    key: "fk_chain",
    contract: arm,
    duration: 1,
    loop: false,
    tracks: [
      rotate("shoulder", [
        [0, [0, 0, 50]],
        [1, [0, 0, 50]],
      ]),
      reach("reach", "asset", [
        [0, [1, 2, 1]],
        [1, [1, 2, 1]],
      ]),
    ],
  });
  const reach_far = animation({
    key: "reach_far",
    contract: arm,
    duration: 1,
    loop: false,
    tracks: [
      reach("reach", "local", [
        [0, [1, 2, 0]],
        [1, [10, 1, 0]],
      ]),
    ],
  });
  const rest_scene = composition({
    key: "rest_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
      }),
    ],
  });
  const asset_scene = composition({
    key: "asset_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        play: { animation: move_asset, start: 0 },
      }),
    ],
  });
  const local_scene = composition({
    key: "local_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        play: { animation: move_local, start: 0 },
      }),
    ],
  });
  const comp_scene = composition({
    key: "comp_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        play: { animation: move_comp, start: 0 },
      }),
    ],
  });
  const fk_chain_scene = composition({
    key: "fk_chain_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        play: { animation: fk_chain, start: 0 },
      }),
    ],
  });
  const far_scene = composition({
    key: "far_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        play: { animation: reach_far, start: 0 },
      }),
    ],
  });
  return bundleOf("ik.ts", [
    ...Object.values(base).filter((d) => d.$def !== "composition"),
    move_asset,
    move_local,
    move_comp,
    fk_chain,
    reach_far,
    rest_scene,
    asset_scene,
    local_scene,
    comp_scene,
    fk_chain_scene,
    far_scene,
  ]);
}

/** Coordinated-motion contrast declarations beside the unchanged worked example. */
export function coordinated(): Bundle {
  return evaluateModules(
    { ...exampleModules(), "contrast.ts": CONTRAST },
    "contrast.ts",
  );
}

/** The IK arm at rest in a rotated placement (no pose, no clip): the project native timelines animate. */
export function ikRest(): Bundle {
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

/** Intentionally invalid compositions (separate bundles: compilation has no partial success). */
export function invalidComposition(name: "conflicting" | "cyclic"): Bundle {
  return evaluateModules(
    { ...exampleModules(), "invalid.ts": INVALID[name] },
    "invalid.ts",
  );
}

const CONTRAST = `import { animation, composition, follow, instance, plant, reach, rotate, translate } from "ai-sprite-asset-bench/author";
import { humanoid } from "./humanoid";
import { reachClip } from "./motion";
import { crate_asset, prop } from "./scene";
import { blue_worker, green_worker } from "./worker";

export * from "./scene";

// The prop's anchor moves: the root slides and turns about its own pivot, so the handle (offset
// from the pivot) sweeps a path. The fixed final target of the example cannot pass this by accident.
export const slide = animation({
  key: "slide",
  contract: prop,
  duration: 0.8,
  loop: false,
  tracks: [
    translate("root", [[0, [0, 0, 0]], [0.8, [0.04, 0.04, 0]]]),
    rotate("root", [[0, [0, 0, 0]], [0.8, [0, 90, 0]]]),
  ],
});

// Time-zero clip that is not the rest pose: torso turned, hand already raised.
export const raised = animation({
  key: "raised",
  contract: humanoid,
  duration: 1,
  loop: false,
  tracks: [
    rotate("torso", [[0, [0, 25, 0]], [1, [0, 25, 0]]]),
    reach("right_arm", "asset", [[0, [-0.28, 0.72, 0.28]], [0.5, [-0.24, 0.56, 0.32]], [1, [-0.16, 0.64, 0.24]]]),
  ],
  events: [{ time: 0, name: "start" }, { time: 1, name: "done" }],
});

export const looping = animation({
  key: "looping",
  contract: humanoid,
  duration: 0.5,
  loop: true,
  events: [
    { time: 0, name: "step" },
    { time: 0.25, name: "mid" },
    { time: 0.5, name: "wrap" },
    { time: 0.25, name: "mid_second" },
  ],
});

// Hand moves during the plant interval; plant must hold the hand where it was when the interval began.
export const drifting = animation({
  key: "drifting",
  contract: humanoid,
  duration: 1,
  loop: false,
  tracks: [reach("right_arm", "asset", [[0, [-0.28, 0.72, 0.28]], [1, [-0.12, 0.48, 0.36]]])],
  events: [{ time: 0.5, name: "mid" }, { time: 0.5, name: "mid_second" }],
});

export const moving_follow = composition({
  key: "moving_follow",
  duration: 1.2,
  instances: [
    instance("actor", green_worker, { position: [0.04, 0, 0], rotation: [0, 20, 0], play: { animation: reachClip, start: 0.1 } }),
    instance("prop", crate_asset, { position: [-0.43, 0.42, 0.13], play: { animation: slide, start: 0 } }),
  ],
  constraints: [follow("actor", "right_arm", { instance: "prop", anchor: "handle" }, 0.5, 0.9)],
});

export const far_follow = composition({
  key: "far_follow",
  duration: 1,
  instances: [
    instance("actor", green_worker, { play: { animation: reachClip, start: 0 } }),
    instance("prop", crate_asset, { position: [2.4, 0, 0] }),
  ],
  constraints: [follow("actor", "right_arm", { instance: "prop", anchor: "handle" }, 0.2, 0.6)],
});

export const aligned_start = composition({
  key: "aligned_start",
  duration: 1,
  instances: [
    instance("actor", green_worker, { position: [0.08, 0, -0.04], rotation: [0, 40, 0], play: { animation: raised, start: 0 } }),
    instance("prop", crate_asset, { align: { anchor: "handle", target: { instance: "actor", anchor: "right_grip" } } }),
  ],
});

export const plant_scene = composition({
  key: "plant_scene",
  duration: 1.2,
  instances: [instance("actor", green_worker, { play: { animation: drifting, start: 0.2 } })],
  constraints: [plant("actor", "right_arm", 0.5, 0.9)],
});

export { blue_worker };
`;

const INVALID = {
  conflicting: `import { composition, follow, instance, plant } from "ai-sprite-asset-bench/author";
import { reachClip } from "./motion";
import { crate_asset } from "./scene";
import { blue_worker, green_worker } from "./worker";

export const conflicting = composition({
  key: "conflicting",
  duration: 1,
  instances: [
    instance("actor", green_worker, { play: { animation: reachClip, start: 0 } }),
    instance("prop", crate_asset, { position: [-0.43, 0.42, 0.13] }),
  ],
  constraints: [
    follow("actor", "right_arm", { instance: "prop", anchor: "handle" }, 0.2, 0.6),
    plant("actor", "right_arm", 0.6, 0.9),
  ],
});
export { blue_worker };
`,
  cyclic: `import { composition, follow, instance, plant } from "ai-sprite-asset-bench/author";
import { reachClip } from "./motion";
import { crate_asset } from "./scene";
import { blue_worker, green_worker } from "./worker";

export const cyclic = composition({
  key: "cyclic",
  duration: 1,
  instances: [
    instance("a", green_worker, { play: { animation: reachClip, start: 0 } }),
    instance("b", blue_worker, { position: [0.8, 0, 0], play: { animation: reachClip, start: 0 } }),
  ],
  constraints: [
    follow("a", "right_arm", { instance: "b", anchor: "right_grip" }, 0.2, 0.6),
    follow("b", "right_arm", { instance: "a", anchor: "right_grip" }, 0.3, 0.5),
  ],
});
`,
} as const;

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
}): Bundle {
  const gray = material("gray", "#777777");
  const joint = geometry({
    key: "joint",
    size: [25, 25, 25],
    cellCm: 1,
    operations: [fill(gray)],
  });
  const chain = rigContract({
    key: "chain",
    bones: [
      { name: "root", parent: null },
      { name: "b1", parent: "root" },
      { name: "b2", parent: "b1" },
      { name: "b3", parent: "b2" },
      { name: "b4", parent: "b3" },
      { name: "b5", parent: "b4" },
      { name: "c1", parent: "root" },
      { name: "c2", parent: "c1" },
      { name: "c3", parent: "c2" },
    ],
    anchors: [
      { name: "tip", bone: "b5" },
      { name: "knee", bone: "b3" },
    ],
    chains: [
      { name: "arm_u", root: "b1", end: "b3" },
      { name: "arm_d", root: "b3", end: "b5" },
      { name: "arm_e", root: "c1", end: "c3" },
      { name: "arm_f", root: "b2", end: "b4" },
    ],
  });
  const chain_rig = rig({
    key: "chain_rig",
    contract: chain,
    bones: [
      { name: "root", position: [0, 0, 0] },
      { name: "b1", position: [0, 1, 0] },
      { name: "b2", position: [1, 0, 0] },
      { name: "b3", position: [1, 0, 0] },
      { name: "b4", position: [1, 0, 0] },
      { name: "b5", position: [0.5, 0.5, 0] },
      { name: "c1", position: [0, 0, 1] },
      { name: "c2", position: [1, 0, 0] },
      { name: "c3", position: [1, 0, 0] },
    ],
    anchors: [
      { name: "tip", position: [0, 0, 0] },
      { name: "knee", position: [0, 0, 0] },
    ],
    chains: [
      { name: "arm_u", pole: [1, 1, 3] },
      { name: "arm_d", pole: [3, 1, 3] },
      { name: "arm_e", pole: [1, 3, 1] },
      { name: "arm_f", pole: [2, 3, 0] },
    ],
  });
  const chain_appearance = appearance({
    key: "chain_appearance",
    rig: chain_rig,
    layers: [
      layer("body", 0, [
        part("p_b1", joint, { attach: "b1" }),
        part("p_b2", joint, { attach: "b2" }),
        part("p_b3", joint, { attach: "b3" }),
        part("p_b4", joint, { attach: "b4" }),
        part("p_b5", joint, { attach: "b5" }),
        part("p_c1", joint, { attach: "c1" }),
        part("p_c2", joint, { attach: "c2" }),
        part("p_c3", joint, { attach: "c3" }),
      ]),
    ],
  });
  const chain_asset = asset({
    key: "chain_asset",
    appearance: chain_appearance,
  });
  const prop_contract = rigContract({
    key: "prop_contract",
    bones: [{ name: "root", parent: null }],
    anchors: [{ name: "handle", bone: "root" }],
  });
  const prop_rig = rig({
    key: "prop_rig",
    contract: prop_contract,
    bones: [{ name: "root", position: [0, 0, 0] }],
    anchors: [{ name: "handle", position: [0.25, 0, 0] }],
  });
  const prop_appearance = appearance({
    key: "prop_appearance",
    rig: prop_rig,
    layers: [layer("body", 0, [part("p_root", joint, { attach: "root" })])],
  });
  const prop_asset = asset({ key: "prop_asset", appearance: prop_appearance });
  const dep_asset = animation({
    key: "dep_asset",
    contract: chain,
    duration: 1,
    loop: false,
    tracks: [
      reach("arm_u", "composition", [
        [0, comp.U0 as Vec3],
        [1, comp.U1 as Vec3],
      ]),
      reach("arm_d", "asset", [
        [0, [...CHAIN_POINTS.DA]],
        [1, [...CHAIN_POINTS.DA]],
      ]),
      reach("arm_e", "asset", [
        [0, [...CHAIN_POINTS.EA]],
        [1, [...CHAIN_POINTS.EA]],
      ]),
    ],
  });
  const dep_local = animation({
    key: "dep_local",
    contract: chain,
    duration: 2,
    loop: false,
    tracks: [
      reach("arm_u", "composition", [
        [0, comp.U0 as Vec3],
        [1, comp.U1 as Vec3],
      ]),
      reach("arm_d", "local", [
        [0, [...CHAIN_POINTS.DL]],
        [1, [...CHAIN_POINTS.DL]],
      ]),
    ],
  });
  const e_pose = pose({
    key: "e_pose",
    contract: chain,
    targets: [
      { chain: "arm_e", space: "asset", position: [...CHAIN_POINTS.EA] },
    ],
  });
  const u_asset = animation({
    key: "u_asset",
    contract: chain,
    duration: 1,
    loop: false,
    tracks: [
      reach("arm_u", "asset", [
        [0, [...CHAIN_POINTS.UA0]],
        [1, [...CHAIN_POINTS.UA1]],
      ]),
    ],
  });
  const overlap = animation({
    key: "overlap",
    contract: chain,
    duration: 1,
    loop: false,
    tracks: [
      reach("arm_u", "asset", [
        [0, [...CHAIN_POINTS.UA0]],
        [1, [...CHAIN_POINTS.UA0]],
      ]),
      reach("arm_f", "asset", [
        [0, [...CHAIN_POINTS.FA]],
        [1, [...CHAIN_POINTS.FA]],
      ]),
    ],
  });
  const slide = animation({
    key: "slide",
    contract: prop_contract,
    duration: 1,
    loop: false,
    tracks: [
      translate("root", [
        [0, [0, 0, 0]],
        [1, [0, 0.1, 0.05]],
      ]),
    ],
  });
  const dep_scene = composition({
    key: "dep_scene",
    duration: 1,
    instances: [
      instance("actor", chain_asset, {
        position: [...CHAIN_PLACE.position],
        rotation: [...CHAIN_PLACE.rotation],
        play: { animation: dep_asset, start: 0 },
      }),
    ],
  });
  const dep_local_scene = composition({
    key: "dep_local_scene",
    duration: 1,
    instances: [
      instance("actor", chain_asset, {
        position: [...CHAIN_PLACE.position],
        rotation: [...CHAIN_PLACE.rotation],
        play: { animation: dep_local, start: 0 },
      }),
    ],
  });
  const plant_free = composition({
    key: "plant_free",
    duration: 1,
    instances: [
      instance("actor", chain_asset),
      instance("prop", prop_asset, {
        position: [1.15, 1.3, 0.6],
        play: { animation: slide, start: 0 },
      }),
    ],
    constraints: [
      follow(
        "actor",
        "arm_u",
        { instance: "prop", anchor: "handle" },
        0.2,
        0.9,
      ),
    ],
  });
  const plant_scene = composition({
    key: "plant_scene",
    duration: 1,
    instances: [
      instance("actor", chain_asset),
      instance("prop", prop_asset, {
        position: [1.15, 1.3, 0.6],
        play: { animation: slide, start: 0 },
      }),
    ],
    constraints: [
      follow(
        "actor",
        "arm_u",
        { instance: "prop", anchor: "handle" },
        0.2,
        0.9,
      ),
      plant("actor", "arm_d", 0.4, 0.9),
    ],
  });
  const plant_scene_reversed = composition({
    key: "plant_scene_reversed",
    duration: 1,
    instances: [
      instance("actor", chain_asset),
      instance("prop", prop_asset, {
        position: [1.15, 1.3, 0.6],
        play: { animation: slide, start: 0 },
      }),
    ],
    constraints: [
      plant("actor", "arm_d", 0.4, 0.9),
      follow(
        "actor",
        "arm_u",
        { instance: "prop", anchor: "handle" },
        0.2,
        0.9,
      ),
    ],
  });
  const plant_static = composition({
    key: "plant_static",
    duration: 1,
    instances: [
      instance("actor", chain_asset),
      instance("prop", prop_asset, { position: [1.15, 1.3, 0.6] }),
    ],
    constraints: [plant("actor", "arm_d", 0.4, 0.9)],
  });
  return bundleOf("chains.ts", [
    gray,
    joint,
    chain,
    chain_rig,
    chain_appearance,
    chain_asset,
    prop_contract,
    prop_rig,
    prop_appearance,
    prop_asset,
    dep_asset,
    dep_local,
    e_pose,
    u_asset,
    overlap,
    slide,
    dep_scene,
    dep_local_scene,
    plant_free,
    plant_scene,
    plant_scene_reversed,
    plant_static,
  ]);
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
