// Moving steam valve: a small articulated pipe valve whose swivel nozzle turns while it vents, with
// steam that keeps the direction it left the nozzle in (independent) or follows it (attached).
import {
  animation,
  composition,
  configureParticle,
  instance,
  jointRig,
  model,
  type PieceInput,
  particleEffect,
  particleEmitter,
  physicalAsset,
  rotate,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { voxel } from "../../library/particle_visual/voxel/visual";

export { closeup } from "./profiles";

const box = (
  key: string,
  minCm: Vec3,
  sizeCm: Vec3,
  material: string,
): PieceInput => ({ key, minCm, sizeCm, material });

const [plate, steel, edge, brass, red, shadow] = [
  "#444B51",
  "#75828B",
  "#A5B1B8",
  "#B1965B",
  "#A44C3E",
  "#22282C",
];

/** A stepped octagon of width `w` with corners cut by `c`, between heights y0 and y1. */
const octagon = (
  key: string,
  w: number,
  c: number,
  y0: number,
  y1: number,
  color: string,
): PieceInput[] => [
  box(`${key}_mid`, [-w / 2, y0, -w / 2 + c], [w, y1 - y0, w - 2 * c], color),
  box(
    `${key}_front`,
    [-w / 2 + c, y0, w / 2 - c],
    [w - 2 * c, y1 - y0, c],
    color,
  ),
  box(`${key}_back`, [-w / 2 + c, y0, -w / 2], [w - 2 * c, y1 - y0, c], color),
];

export const valveModel = model({
  key: "valve",
  children: [
    {
      key: "stand",
      inline: {
        pieces: [
          box("foot", [-25, 0, -21], [50, 8, 42], plate),
          ...octagon("column", 16, 3, 8, 56, steel),
          ...octagon("flange", 22, 4, 56, 60, edge),
          box("brace_left", [-13, 8, -2], [5, 14, 4], plate),
          box("brace_right", [8, 8, -2], [5, 14, 4], plate),
          box("arm", [7, 42, 8], [6, 4, 24], plate),
          box("post", [7, 46, 26], [6, 47, 6], edge),
        ],
      },
    },
    {
      key: "body",
      inline: {
        pieces: [
          box("housing", [-13, 60, -11], [26, 24, 22], steel),
          box("cap", [-9, 84, -9], [18, 3, 18], edge),
          box("stem", [-2, 87, -2], [4, 6, 4], brass),
        ],
      },
    },
    {
      key: "wheel",
      inline: {
        pieces: [
          box("hub", [-3, 93, -3], [6, 4, 6], brass),
          box("spoke_x_left", [-11, 94, -1], [8, 2, 2], red),
          box("spoke_x_right", [3, 94, -1], [8, 2, 2], red),
          box("spoke_z_back", [-1, 94, -11], [2, 2, 8], red),
          box("spoke_z_front", [-1, 94, 3], [2, 2, 8], red),
          box("rim_left", [-14, 93, -7], [3, 4, 14], red),
          box("rim_right", [11, 93, -7], [3, 4, 14], red),
          box("rim_back", [-7, 93, -14], [14, 4, 3], red),
          box("rim_front", [-7, 93, 11], [14, 4, 3], red),
          box("corner_bl", [-11, 93, -11], [4, 4, 4], red),
          box("corner_br", [7, 93, -11], [4, 4, 4], red),
          box("corner_fl", [-11, 93, 7], [4, 4, 4], red),
          box("corner_fr", [7, 93, 7], [4, 4, 4], red),
        ],
      },
    },
    {
      key: "nozzle",
      inline: {
        pieces: [
          box("pipe", [-5, 67, 11], [10, 10, 11], steel),
          box("lip_left", [-7, 65, 22], [3, 14, 3], brass),
          box("lip_right", [4, 65, 22], [3, 14, 3], brass),
          box("lip_top", [-4, 76, 22], [8, 3, 3], brass),
          box("lip_bottom", [-4, 65, 22], [8, 3, 3], brass),
          box("opening", [-4, 68, 22], [8, 8, 1], shadow),
        ],
      },
    },
  ],
});

export const valveRig = jointRig({
  key: "valve",
  joints: [
    ["root", null, [0, 0, 0]],
    ["swivel", "root", [0, 72, 0]],
  ],
  // swivel-local meters: just beyond the lip, along the emission direction +Z
  anchors: [{ name: "nozzle", bone: "swivel", position: [0, 0, 0.26] }],
});

export const valveAsset = physicalAsset({
  key: "steam_valve",
  model: valveModel,
  rig: valveRig,
  bindings: { nozzle: "swivel" },
});

export const swing = animation({
  key: "swing",
  contract: valveRig.contract,
  duration: 3,
  loop: false,
  tracks: [
    rotate("swivel", [
      [0, [0, 0, 0]],
      [0.75, [0, 55, 0]],
      [1.5, [0, 0, 0]],
      [2.25, [0, -55, 0]],
      [3, [0, 0, 0]],
    ]),
  ],
});

/** Longer than the clip, so the terminal pose holds while the last steam disperses. */
export const valveScene = composition({
  key: "valve_scene",
  duration: 3.4,
  instances: [
    instance("valve", valveAsset, { play: { animation: swing, start: 0 } }),
  ],
});

const vapor = configureParticle(voxel, {
  size_cm: 6,
  color: "#C6D9DD",
  opacity: 0.65,
});

const stream = (key: string, space: "independent" | "attached") =>
  particleEmitter({
    key,
    visuals: [{ visual: vapor, weight: 1 }],
    duration: 2.2,
    rate: 15,
    activation: [
      [0, true],
      [0.8, false],
      [1.35, true],
      [2.2, false],
    ],
    spawn: {
      kind: "rect",
      origin: [-0.025, -0.025, 0],
      edgeU: [0.05, 0, 0],
      edgeV: [0, 0.05, 0],
    },
    lifetime: { min: 0.8, max: 1.2 },
    velocity: { min: [-0.1, -0.1, 0.55], max: [0.1, 0.1, 0.9] },
    acceleration: [0, 0.15, 0],
    scale: { min: 0.8, max: 1.1 },
    curves: {
      scale: [
        [0, 1],
        [1, 2.4],
      ],
      opacity: [
        [0, 0.3],
        [0.1, 1],
        [0.55, 0.65],
        [1, 0],
      ],
      color: [
        [0, "#DCE9EA"],
        [1, "#AABFC5"],
      ],
    },
    space,
  });

export const plume = stream("steam_plume", "independent");
export const held = stream("steam_held", "attached");

const atNozzle = { instance: "valve", anchor: "nozzle" };

export const steam = particleEffect({
  key: "steam_valve",
  seed: 53,
  context: valveScene,
  emitters: [{ name: "nozzle", emitter: plume, attachment: atNozzle }],
});

export const steamAttached = particleEffect({
  key: "steam_valve_attached",
  seed: 53,
  context: valveScene,
  emitters: [{ name: "nozzle", emitter: held, attachment: atNozzle }],
});
