// Small typed source seeds. Each caller gets fresh definitions.
// These are authored inputs, not generated native model snapshots.

import {
  appearance,
  asset,
  bundleOf,
  composition,
  fill,
  geometry,
  instance,
  type Layer,
  layer,
  material,
  part,
  pose,
  rig,
  rigContract,
  slices,
  sublayer,
} from "../../../src/author/index";
import type { Bundle } from "../../../src/domain";

/** Cell-level oracles: 10 cm cells, so the cell structure stays small and hand-checkable. */
export function voxelDefs() {
  const red = material("red", "#A04030");
  const same_red = material("same_red", "#A04030");
  const blue = material("blue", "#3050A0");
  const solid = geometry({
    key: "solid",
    size: [3, 3, 3],
    cellCm: 10,
    operations: [fill(red)],
  });
  const mixed = geometry({
    key: "mixed",
    size: [3, 2, 2],
    cellCm: 10,
    originCm: [25, 50, 75],
    palette: { R: red, S: same_red, B: blue },
    operations: [
      slices(
        "z",
        0,
        `
          RS.
          RR.
        `,
      ),
      slices(
        "z",
        1,
        `
          .B.
          R..
        `,
      ),
    ],
  });
  const empty = geometry({
    key: "empty",
    size: [2, 2, 2],
    cellCm: 10,
    operations: [],
  });
  return {
    red,
    same_red,
    blue,
    solid,
    mixed,
    empty,
  };
}
export const voxelSeed = (): Bundle =>
  bundleOf("geometry.ts", Object.values(voxelDefs()));

export function transformDefs() {
  const copper = material("copper", "#B87333");
  const teal = material("teal", "#287F83");
  const block = geometry({
    key: "block",
    size: [10, 5, 5],
    cellCm: 10,
    originCm: [25, 50, 75],
    operations: [fill(copper)],
  });
  const pin = geometry({
    key: "pin",
    size: [25, 25, 25],
    cellCm: 1,
    operations: [fill(teal)],
  });
  const hinge = rigContract({
    key: "hinge",
    bones: [
      { name: "root", parent: null },
      { name: "child", parent: "root" },
    ],
    anchors: [{ name: "socket", bone: "child" }],
  });
  const hinge_rig = rig({
    key: "hinge_rig",
    contract: hinge,
    bones: [
      { name: "root", position: [1, 2, 3], rotation: [0, 0, 90] },
      { name: "child", position: [2, 1, 0], rotation: [90, 0, 0] },
    ],
    anchors: [{ name: "socket", position: [1, 0, 2], rotation: [0, 90, 0] }],
  });
  const hinge_appearance = appearance({
    key: "hinge_appearance",
    rig: hinge_rig,
    layers: [
      layer("shell", 0, [
        part("plate", block, {
          attach: "child",
          position: [0, 1, 2],
          rotation: [0, 90, 0],
        }),
      ]),
      layer(
        "trim",
        10,
        [part("base_pin", pin, { attach: "root" })],
        [sublayer("default", [part("child_pin", pin, { attach: "child" })])],
      ),
    ],
  });
  const teal_variant = appearance({
    key: "teal_variant",
    rig: hinge_rig,
    layers: [
      layer("shell", 0, [
        part("plate", pin, {
          attach: "child",
          position: [0, 1, 2],
          rotation: [0, 90, 0],
        }),
      ]),
      hinge_appearance.layers[1] as Layer,
    ],
  });
  const hinge_asset = asset({
    key: "hinge_asset",
    appearance: hinge_appearance,
  });
  const teal_asset = asset({ key: "teal_asset", appearance: teal_variant });
  const shifted = pose({
    key: "shifted",
    contract: hinge,
    rotations: [{ bone: "child", value: [0, 0, 90] }],
    translations: [{ bone: "child", value: [1, 0, 0] }],
  });
  const marker = rigContract({
    key: "marker",
    bones: [{ name: "root", parent: null }],
    anchors: [{ name: "plug", bone: "root" }],
  });
  const marker_rig = rig({
    key: "marker_rig",
    contract: marker,
    bones: [{ name: "root", position: [0, 0, 0] }],
    anchors: [{ name: "plug", position: [1, 0, 0], rotation: [0, 0, 90] }],
  });
  const marker_appearance = appearance({
    key: "marker_appearance",
    rig: marker_rig,
    layers: [layer("body", 0, [part("pin", pin, { attach: "root" })])],
  });
  const marker_asset = asset({
    key: "marker_asset",
    appearance: marker_appearance,
  });
  const pair = composition({
    key: "pair",
    instances: [
      instance("a", hinge_asset, {
        position: [10, 0, -2],
        rotation: [0, 90, 0],
      }),
      instance("b", hinge_asset, { position: [-3, 1, 2] }),
    ],
  });
  const aligned = composition({
    key: "aligned",
    instances: [
      instance("a", hinge_asset, {
        position: [10, 0, -2],
        rotation: [0, 90, 0],
      }),
      instance("marker", marker_asset, {
        align: { anchor: "plug", target: { instance: "a", anchor: "socket" } },
      }),
    ],
  });
  const posed = composition({
    key: "posed",
    instances: [
      instance("a", hinge_asset, {
        position: [10, 0, -2],
        rotation: [0, 90, 0],
        pose: shifted,
      }),
      instance("b", hinge_asset, { position: [-3, 1, 2] }),
    ],
  });
  return {
    copper,
    teal,
    block,
    pin,
    hinge,
    hinge_rig,
    hinge_appearance,
    teal_variant,
    hinge_asset,
    teal_asset,
    shifted,
    marker,
    marker_rig,
    marker_appearance,
    marker_asset,
    pair,
    aligned,
    posed,
  };
}
export const transformSeed = (): Bundle =>
  bundleOf("transform.ts", Object.values(transformDefs()));

export function ikDefs() {
  const gray = material("gray", "#777777");
  const gold = material("gold", "#D9A441");
  const joint = geometry({
    key: "joint",
    size: [25, 25, 25],
    cellCm: 1,
    operations: [fill(gray)],
  });
  const tip = geometry({
    key: "tip",
    size: [1, 1, 1],
    cellCm: 10,
    operations: [fill(gold)],
  });
  const arm = rigContract({
    key: "arm",
    bones: [
      { name: "root", parent: null },
      { name: "shoulder", parent: "root" },
      { name: "elbow", parent: "shoulder" },
      { name: "hand", parent: "elbow" },
      { name: "sibling", parent: "root" },
    ],
    anchors: [{ name: "grip", bone: "hand" }],
    chains: [{ name: "reach", root: "shoulder", end: "hand" }],
  });
  const arm_rig = rig({
    key: "arm_rig",
    contract: arm,
    bones: [
      { name: "root", position: [1, 0, 2], rotation: [0, 90, 0] },
      { name: "shoulder", position: [0, 1, 0] },
      { name: "elbow", position: [1, 0, 0] },
      { name: "hand", position: [0.75, 0, 0] },
      { name: "sibling", position: [0, 0, 1] },
    ],
    anchors: [{ name: "grip", position: [0, 0, 0] }],
    chains: [{ name: "reach", pole: [3, 1, 2] }],
  });
  const arm_appearance = appearance({
    key: "arm_appearance",
    rig: arm_rig,
    layers: [
      layer("body", 0, [
        part("shoulder_joint", joint, { attach: "shoulder" }),
        part("elbow_joint", joint, { attach: "elbow" }),
        part("hand_joint", joint, { attach: "hand" }),
        part("sibling_joint", joint, { attach: "sibling" }),
      ]),
      layer("trim", 10, [part("hand_tip", tip, { attach: "hand" })]),
    ],
  });
  const arm_asset = asset({ key: "arm_asset", appearance: arm_appearance });
  const local_target = pose({
    key: "local_target",
    contract: arm,
    targets: [{ chain: "reach", space: "local", position: [1, 2, 0] }],
  });
  const asset_target = pose({
    key: "asset_target",
    contract: arm,
    targets: [{ chain: "reach", space: "asset", position: [1, 2, 1] }],
  });
  const scene_target = pose({
    key: "scene_target",
    contract: arm,
    targets: [{ chain: "reach", space: "composition", position: [2, 1, 4] }],
  });
  const unreachable = pose({
    key: "unreachable",
    contract: arm,
    targets: [{ chain: "reach", space: "local", position: [10, 1, 0] }],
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
  const local_scene = composition({
    key: "local_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        pose: local_target,
      }),
    ],
  });
  const asset_scene = composition({
    key: "asset_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        pose: asset_target,
      }),
    ],
  });
  const target_scene = composition({
    key: "target_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        pose: scene_target,
      }),
    ],
  });
  const unreachable_scene = composition({
    key: "unreachable_scene",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        pose: unreachable,
      }),
    ],
  });
  return {
    gray,
    gold,
    joint,
    tip,
    arm,
    arm_rig,
    arm_appearance,
    arm_asset,
    local_target,
    asset_target,
    scene_target,
    unreachable,
    rest_scene,
    local_scene,
    asset_scene,
    target_scene,
    unreachable_scene,
  };
}
export const ikSeed = (): Bundle => bundleOf("ik.ts", Object.values(ikDefs()));

/**
 * IK arm plus an oriented marker (plug anchor at local (1,0,0), rotated 90 about Z), composed so
 * that an anchor moved by a named IK pose takes part in alignment (A2 evaluated-anchor cases).
 */
export function alignDefs() {
  const gray = material("gray", "#777777");
  const gold = material("gold", "#D9A441");
  const joint = geometry({
    key: "joint",
    size: [25, 25, 25],
    cellCm: 1,
    operations: [fill(gray)],
  });
  const tip = geometry({
    key: "tip",
    size: [1, 1, 1],
    cellCm: 10,
    operations: [fill(gold)],
  });
  const arm = rigContract({
    key: "arm",
    bones: [
      { name: "root", parent: null },
      { name: "shoulder", parent: "root" },
      { name: "elbow", parent: "shoulder" },
      { name: "hand", parent: "elbow" },
      { name: "sibling", parent: "root" },
    ],
    anchors: [{ name: "grip", bone: "hand" }],
    chains: [{ name: "reach", root: "shoulder", end: "hand" }],
  });
  const arm_rig = rig({
    key: "arm_rig",
    contract: arm,
    bones: [
      { name: "root", position: [1, 0, 2], rotation: [0, 90, 0] },
      { name: "shoulder", position: [0, 1, 0] },
      { name: "elbow", position: [1, 0, 0] },
      { name: "hand", position: [0.75, 0, 0] },
      { name: "sibling", position: [0, 0, 1] },
    ],
    anchors: [{ name: "grip", position: [0, 0, 0] }],
    chains: [{ name: "reach", pole: [3, 1, 2] }],
  });
  const arm_appearance = appearance({
    key: "arm_appearance",
    rig: arm_rig,
    layers: [
      layer("body", 0, [
        part("shoulder_joint", joint, { attach: "shoulder" }),
        part("elbow_joint", joint, { attach: "elbow" }),
        part("hand_joint", joint, { attach: "hand" }),
        part("sibling_joint", joint, { attach: "sibling" }),
      ]),
      layer("trim", 10, [part("hand_tip", tip, { attach: "hand" })]),
    ],
  });
  const arm_asset = asset({ key: "arm_asset", appearance: arm_appearance });
  const local_target = pose({
    key: "local_target",
    contract: arm,
    targets: [{ chain: "reach", space: "local", position: [1, 2, 0] }],
  });
  const asset_target = pose({
    key: "asset_target",
    contract: arm,
    targets: [{ chain: "reach", space: "asset", position: [1, 2, 1] }],
  });
  const scene_target = pose({
    key: "scene_target",
    contract: arm,
    targets: [{ chain: "reach", space: "composition", position: [2, 1, 4] }],
  });
  const unreachable = pose({
    key: "unreachable",
    contract: arm,
    targets: [{ chain: "reach", space: "local", position: [10, 1, 0] }],
  });
  const marker = rigContract({
    key: "marker",
    bones: [{ name: "root", parent: null }],
    anchors: [{ name: "plug", bone: "root" }],
  });
  const marker_rig = rig({
    key: "marker_rig",
    contract: marker,
    bones: [{ name: "root", position: [0, 0, 0] }],
    anchors: [{ name: "plug", position: [1, 0, 0], rotation: [0, 0, 90] }],
  });
  const marker_appearance = appearance({
    key: "marker_appearance",
    rig: marker_rig,
    layers: [layer("body", 0, [part("pin", tip, { attach: "root" })])],
  });
  const marker_asset = asset({
    key: "marker_asset",
    appearance: marker_appearance,
  });
  const grip_follow = composition({
    key: "grip_follow",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        pose: asset_target,
      }),
      instance("tool", marker_asset, {
        align: {
          anchor: "plug",
          target: { instance: "actor", anchor: "grip" },
        },
      }),
      instance("bystander", marker_asset, { position: [9, 9, 9] }),
    ],
  });
  const grip_rest = composition({
    key: "grip_rest",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
      }),
      instance("tool", marker_asset, {
        align: {
          anchor: "plug",
          target: { instance: "actor", anchor: "grip" },
        },
      }),
    ],
  });
  const arm_follows_post = composition({
    key: "arm_follows_post",
    instances: [
      instance("post", marker_asset, {
        position: [6, 0, 1],
        rotation: [0, 90, 0],
      }),
      instance("actor", arm_asset, {
        pose: asset_target,
        align: { anchor: "grip", target: { instance: "post", anchor: "plug" } },
      }),
    ],
  });
  const scene_follow = composition({
    key: "scene_follow",
    instances: [
      instance("actor", arm_asset, {
        position: [4, 0, 3],
        rotation: [0, 0, 90],
        pose: scene_target,
      }),
      instance("tool", marker_asset, {
        align: {
          anchor: "plug",
          target: { instance: "actor", anchor: "grip" },
        },
      }),
    ],
  });
  const coupled = composition({
    key: "coupled",
    instances: [
      instance("post", marker_asset, {
        position: [6, 0, 1],
        rotation: [0, 90, 0],
      }),
      instance("actor", arm_asset, {
        pose: scene_target,
        align: { anchor: "grip", target: { instance: "post", anchor: "plug" } },
      }),
    ],
  });
  return {
    gray,
    gold,
    joint,
    tip,
    arm,
    arm_rig,
    arm_appearance,
    arm_asset,
    local_target,
    asset_target,
    scene_target,
    unreachable,
    marker,
    marker_rig,
    marker_appearance,
    marker_asset,
    grip_follow,
    grip_rest,
    arm_follows_post,
    scene_follow,
    coupled,
  };
}
export const alignSeed = (): Bundle =>
  bundleOf("align.ts", Object.values(alignDefs()));
