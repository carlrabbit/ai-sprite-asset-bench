// The M0021 rotation reference: a door and a two-board sign, once authored at their final
// placements and once rotated there by an animation, so static lowering and evaluated motion can be
// compared number by number. All coordinates are centimeters unless a comment says otherwise.
import {
  animation,
  composition,
  instance,
  jointRig,
  model,
  physicalAsset,
  production,
  rotate,
  translate,
} from "ai-sprite-asset-bench/author";

const DOOR = model({
  key: "door",
  pieces: [{ key: "slab", sizeCm: [60, 100, 4], material: "#B68E59" }],
  regions: [
    {
      id: "face",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 0, 4],
      sizeCm: [60, 100],
      stepCm: 10,
    },
    {
      id: "mark",
      kind: "frame",
      role: "attachment_frame",
      positionCm: [60, 50, 4],
    },
  ],
  effects: [
    {
      region: "face",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "u",
        width_cm: 10,
        period_cm: 30,
        phase_cm: 10,
        color: "#364B6A",
      },
    },
    {
      region: "face",
      use: "detailing.pattern",
      parameters: { kind: "fill", rect_cm: [0, 70, 20, 90], color: "#E1C65B" },
    },
  ],
});

const BOARD = model({
  key: "board",
  pieces: [{ key: "slab", sizeCm: [30, 30, 4], material: "#7C9B87" }],
});

/** Two boards side by side; the right one is authored turned half way round in its own plane. */
const SIGN = model({
  key: "sign",
  children: [
    { key: "left", use: BOARD },
    {
      key: "right",
      use: BOARD,
      positionCm: [60, 30, 0],
      rotation: [0, 0, 180],
    },
  ],
  regions: [
    {
      id: "face",
      kind: "planar_region",
      role: "exterior_surface",
      positionCm: [0, 0, 4],
      sizeCm: [60, 30],
      stepCm: 10,
      targets: ["left", "right"],
    },
    {
      id: "mark",
      kind: "frame",
      role: "attachment_frame",
      positionCm: [30, 15, 4],
    },
  ],
  effects: [
    {
      region: "face",
      use: "detailing.pattern",
      parameters: {
        kind: "stripes",
        axis: "v",
        width_cm: 10,
        period_cm: 30,
        phase_cm: 10,
        color: "#E5D9B8",
      },
    },
    {
      region: "face",
      use: "detailing.pattern",
      parameters: { kind: "fill", rect_cm: [40, 20, 50, 30], color: "#B64938" },
    },
  ],
});

const PARTITIONS = [
  { name: "door", priority: 0 },
  { name: "sign", priority: 1 },
];

const PLACED = model({
  key: "pair",
  partitions: PARTITIONS,
  children: [
    {
      key: "door",
      use: DOOR,
      partition: "door",
      positionCm: [-80, 0, 0],
      rotation: [0, 35, 0],
    },
    {
      key: "sign",
      use: SIGN,
      partition: "sign",
      positionCm: [50, 70, 20],
      rotation: [-30, 0, 20],
    },
  ],
});

const AT_REST = model({
  key: "pair",
  partitions: PARTITIONS,
  children: [
    { key: "door", use: DOOR, partition: "door", positionCm: [-80, 0, 0] },
    { key: "sign", use: SIGN, partition: "sign", positionCm: [50, 60, 20] },
  ],
});

const fixedRig = jointRig({
  key: "fixed",
  joints: [["root", null, [0, 0, 0]]],
  anchors: [
    { name: "door_mark", bone: "root" },
    { name: "sign_mark", bone: "root" },
  ],
});

const movingRig = jointRig({
  key: "moving",
  joints: [
    ["root", null, [0, 0, 0]],
    ["bone_a", "root", [-80, 0, 0]],
    ["bone_b", "root", [50, 60, 20]],
  ],
  anchors: [
    { name: "door_mark", bone: "bone_a" },
    { name: "sign_mark", bone: "bone_b" },
  ],
});

const anchors = { door_mark: "door:mark", sign_mark: "sign:mark" };

export const still = physicalAsset({
  key: "still",
  model: PLACED,
  rig: fixedRig,
  anchors,
});

export const moving = physicalAsset({
  key: "moving",
  model: AT_REST,
  rig: movingRig,
  bindings: { door: "bone_a", sign: "bone_b" },
  anchors,
});

export const doorOnly = physicalAsset({ key: "door_only", model: DOOR });

export const move = animation({
  key: "move",
  contract: movingRig.contract,
  duration: 1,
  loop: false,
  tracks: [
    rotate("bone_a", [
      [0, [0, 0, 0]],
      [1, [0, 35, 0]],
    ]),
    rotate("bone_b", [
      [0, [0, 0, 0]],
      [1, [-30, 0, 20]],
    ]),
    // meters, relative to the rest pivot
    translate("bone_b", [
      [0, [0, 0, 0]],
      [1, [0, 0.1, 0]],
    ]),
  ],
});

/** The still pair again, translated as a composition instance. */
export const shifted = composition({
  key: "shifted",
  instances: [instance("pair", still, { position: [1, 0, 0] })],
});

const base = {
  elevation: 20,
  pixelsPerUnit: 100,
  fps: 2,
  depthRange: [-4, 4] as [number, number],
  views: [
    { name: "front", azimuth: 0 },
    { name: "oblique", azimuth: 45 },
  ],
  channels: ["color", "depth"] as ("color" | "depth")[],
};

export const flat = production({ key: "flat", ...base });

export const lit = production({
  key: "lit",
  ...base,
  lightingSpace: "world",
  ambient: 0.25,
  lights: [{ direction: [1, 0, 1], intensity: 0.5 }],
});

const orientations = [
  { name: "identity", rotation: [0, 0, 0] as [number, number, number] },
  { name: "turned", rotation: [20, 35, -15] as [number, number, number] },
];

export const turns = production({ key: "turns", ...base, orientations });

/** The second orientation puts the pair's width along the camera axis, beyond this range. */
export const shallow = production({
  key: "shallow",
  ...base,
  depthRange: [-0.65, 1.3],
  orientations: [
    { name: "identity", rotation: [0, 0, 0] },
    { name: "edge_on", rotation: [0, 90, 0] },
  ],
});
